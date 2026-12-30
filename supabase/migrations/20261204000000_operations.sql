-- Run as postgres AFTER 20261202000000_orellis.sql and 20261203000000_admin.sql.
-- Additive agency operations. No clinical history is deleted.
begin;
alter table public.clients add column if not exists archived boolean not null default false;
alter table public.facilities add column if not exists archived boolean not null default false;
create table if not exists public.agency_content (
  id uuid primary key default gen_random_uuid(),
  channel text not null unique check(channel in ('website','mobile')),
  title text not null,
  body text not null,
  phone text not null default '',
  email text not null default '',
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.agency_content enable row level security;
revoke all on public.agency_content from anon, authenticated;
insert into public.agency_content(channel,title,body) values
 ('website','Care rooted in community.','Orellis Care Partners connects Maryland families and facilities with compassionate care.'),
 ('mobile','Welcome to Orellis','Your calling. Connected.')
on conflict(channel) do nothing;

create or replace function public.orellis_admin_operations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 return jsonb_build_object(
  'profiles',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.profiles t),'[]'::jsonb),
  'clients',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.clients t),'[]'::jsonb),
  'facilities',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.facilities t),'[]'::jsonb),
  'shifts',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.shifts t),'[]'::jsonb),
  'credentials',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.credentials t),'[]'::jsonb),
  'agency_content',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.agency_content t),'[]'::jsonb)
 );
end $$;

create or replace function public.orellis_admin_save_operation(entity text,target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
 cols text[]; col text; assignments text; names text; selections text;
 old_data jsonb; next_data jsonb; new_data jsonb; new_id uuid := coalesce(target,gen_random_uuid());
 required_role text; starts timestamptz; ends timestamptz; person public.profiles;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 -- Serialize operations, assignments, and staff status changes made here.
 perform pg_advisory_xact_lock(hashtext('orellis_agency_operations'));
 case entity
 when 'profiles' then cols := array['full_name','city','phone','title_badge','is_w2_verified'];
 when 'clients' then cols := array['client_name','guardian_id','address','city','service_tier','payer_type','hourly_bill_rate','supervising_rn_name','next_rn_supervisory_visit','home_safety_passed','archived'];
 when 'facilities' then cols := array['facility_name','don_user_id','facility_type','city','net_terms','rn_bill_rate','lpn_bill_rate','cna_bill_rate','archived'];
 when 'shifts' then cols := array['division','client_id','facility_id','assigned_staff_id','role_required','unit_or_care_type','shift_date','start_time','end_time','pay_rate','bill_rate','urgent_bonus','status'];
 when 'credentials' then cols := array['status','verified_by','updated_at'];
 when 'agency_content' then cols := array['title','body','phone','email','published','updated_at'];
 else raise exception 'Unsupported entity';
 end case;
 if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Object required'; end if;
 if exists(select 1 from jsonb_object_keys(payload) k where not(k = any(cols))) then raise exception 'Unsupported field'; end if;
 if target is not null then
  execute format('select to_jsonb(t) from public.%I t where id=$1 for update',entity) into old_data using target;
  if old_data is null then raise exception 'Record not found'; end if;
  if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.'; end if;
 else
  if entity in ('profiles','credentials','agency_content') then raise exception 'Create accounts through Accounts; documents through staff upload'; end if;
  old_data := '{}'::jsonb;
 end if;
 next_data := old_data || payload || jsonb_build_object('id',new_id);
 if entity = 'profiles' then
  if old_data->>'role' = 'admin' then raise exception 'Administrator profile is protected'; end if;
  if length(trim(coalesce(next_data->>'full_name',''))) not between 2 and 100 then raise exception 'Name required'; end if;
 elsif entity = 'clients' then
  if length(trim(coalesce(next_data->>'client_name',''))) < 2 or coalesce(next_data->>'address','')='' or coalesce(next_data->>'city','')='' or coalesce(next_data->>'service_tier','')='' or coalesce(next_data->>'payer_type','')='' or coalesce((next_data->>'hourly_bill_rate')::numeric,-1) < 0 then raise exception 'Client name, address, city, service, payer and valid rate required'; end if;
  if nullif(next_data->>'guardian_id','') is not null and not exists(select 1 from public.profiles where id=(next_data->>'guardian_id')::uuid and role='family') then raise exception 'Guardian must have the family role'; end if;
 elsif entity = 'facilities' then
  if length(trim(coalesce(next_data->>'facility_name',''))) < 2 or coalesce(next_data->>'city','')='' or least(coalesce((next_data->>'rn_bill_rate')::numeric,-1),coalesce((next_data->>'lpn_bill_rate')::numeric,-1),coalesce((next_data->>'cna_bill_rate')::numeric,-1)) < 0 then raise exception 'Facility name, city and nonnegative rates required'; end if;
  if nullif(next_data->>'don_user_id','') is not null and not exists(select 1 from public.profiles where id=(next_data->>'don_user_id')::uuid and role='facility_don') then raise exception 'Facility manager must have the facility partner role'; end if;
 elsif entity = 'shifts' then
  if target is not null and (old_data->>'status' not in ('OPEN','CONFIRMED','CANCELLED') or exists(select 1 from public.evv_logs where shift_id=target and clock_in_at is not null)) then raise exception 'Started or completed visits are immutable here'; end if;
  if next_data->>'status' is null or next_data->>'status' not in ('OPEN','CONFIRMED','CANCELLED') or next_data->>'role_required' is null or next_data->>'role_required' not in ('RN','CNA','GNA') then raise exception 'Invalid shift role or status'; end if;
  if (next_data->>'client_id' is null) = (next_data->>'facility_id' is null) then raise exception 'Choose exactly one client or facility'; end if;
  if next_data->>'client_id' is not null and not exists(select 1 from public.clients where id=(next_data->>'client_id')::uuid and not archived) then raise exception 'Active client required'; end if;
  if next_data->>'facility_id' is not null and not exists(select 1 from public.facilities where id=(next_data->>'facility_id')::uuid and not archived) then raise exception 'Active facility required'; end if;
  next_data := next_data || jsonb_build_object('division',case when next_data->>'facility_id' is null then 'HOME_CARE' else 'FACILITY' end);
  if coalesce(next_data->>'unit_or_care_type','')='' or coalesce((next_data->>'pay_rate')::numeric,-1) < 0 or coalesce((next_data->>'bill_rate')::numeric,-1) < (next_data->>'pay_rate')::numeric or coalesce((next_data->>'urgent_bonus')::numeric,-1) < 0 then raise exception 'Unit and valid pay/bill rates required'; end if;
  starts := ((next_data->>'shift_date')::date + (next_data->>'start_time')::time) at time zone 'America/New_York';
  ends := ((next_data->>'shift_date')::date + (next_data->>'end_time')::time) at time zone 'America/New_York';
  if ends <= starts then ends := ends + interval '1 day'; end if;
  if starts < now() then raise exception 'Shift must start in the future'; end if;
  if next_data->>'status' = 'CONFIRMED' and next_data->>'assigned_staff_id' is null then raise exception 'Confirmed shift requires staff'; end if;
  if next_data->>'status' in ('OPEN','CANCELLED') then next_data := next_data || '{"assigned_staff_id":null}'::jsonb; end if;
  if next_data->>'assigned_staff_id' is not null then
   -- Conflicts with clinical claim RPCs also serialize on this profile row.
   select * into person from public.profiles where id=(next_data->>'assigned_staff_id')::uuid for update;
   required_role := case when next_data->>'role_required'='RN' then 'clinician_rn' else 'caregiver_cna' end;
   if person.id is null or person.role <> required_role or person.access_status <> 'ACTIVE' then raise exception 'An active clinician with the matching role is required'; end if;
   if exists(select 1 from public.shifts s where s.assigned_staff_id=person.id and s.id<>new_id and s.status in ('CONFIRMED','COMPLETED','APPROVED')
    and tstzrange((s.shift_date+s.start_time::time) at time zone 'America/New_York',
     ((s.shift_date+s.end_time::time) at time zone 'America/New_York') + case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end,'[)') && tstzrange(starts,ends,'[)')) then raise exception 'Staff already has an overlapping shift'; end if;
  end if;
 elsif entity = 'credentials' then
  if next_data->>'status' is null or next_data->>'status' not in ('PENDING_REVIEW','VERIFIED','REJECTED') then raise exception 'Invalid review status'; end if;
  if next_data->>'status'='VERIFIED' and (next_data->>'expires_at' is null or (next_data->>'expires_at')::date<=current_date) then raise exception 'A current expiry date is required to verify'; end if;
  next_data := next_data || jsonb_build_object('verified_by',case when next_data->>'status'='VERIFIED' then (select full_name from public.profiles where auth_user_id=auth.uid()) else null end,'updated_at',now());
 elsif entity = 'agency_content' then
  if length(trim(coalesce(next_data->>'title',''))) not between 2 and 150 or length(coalesce(next_data->>'body','')) > 5000 or length(coalesce(next_data->>'phone','')) > 60 or length(coalesce(next_data->>'email','')) > 254 then raise exception 'Content exceeds allowed length or title missing'; end if;
  next_data := next_data || jsonb_build_object('updated_at',now());
 end if;
 if entity in ('clients','facilities') and (next_data->>'archived')::boolean then
  if exists(select 1 from public.shifts where (client_id=new_id or facility_id=new_id) and status in ('OPEN','CONFIRMED')) then raise exception 'Cancel or complete open/confirmed shifts before archiving'; end if;
 end if;
 -- Identifiers are selected above, never supplied by the browser.
 foreach col in array cols loop
  names := concat_ws(',',names,format('%I',col));
  selections := concat_ws(',',selections,format('r.%I',col));
  assignments := concat_ws(',',assignments,format('%I=r.%I',col,col));
 end loop;
 if target is null then
  execute format('insert into public.%I(id,%s) select $2,%s from jsonb_populate_record(null::public.%I,$1) r',entity,names,selections,entity) using next_data,new_id;
 else
  execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I,$1) r where t.id=$2',entity,assignments,entity) using next_data,new_id;
 end if;
 execute format('select to_jsonb(t) from public.%I t where id=$1',entity) into new_data using new_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),new_id,upper(entity)||case when target is null then '_CREATED' else '_UPDATED' end,old_data,new_data);
 return new_id;
end $$;

-- Role edits must not orphan assignments. Emergency access suspension stays available.
create or replace function public.orellis_guard_profile_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if new.role is distinct from old.role then
  if exists(select 1 from public.shifts s join public.evv_logs e on e.shift_id=s.id
    where s.assigned_staff_id=old.id and e.clock_in_at is not null and e.clock_out_at is null)
  then raise exception 'Finish the active visit before changing role'; end if;
 end if;
 if new.role is distinct from old.role then
  if exists(select 1 from public.shifts where assigned_staff_id=old.id and status in ('OPEN','CONFIRMED'))
   or exists(select 1 from public.clients where guardian_id=old.id)
   or exists(select 1 from public.facilities where don_user_id=old.id)
  then raise exception 'Reassign client, facility and future shift relationships before changing this role'; end if;
 end if;
 return new;
end $$;
drop trigger if exists orellis_guard_profile_change on public.profiles;
create trigger orellis_guard_profile_change before update on public.profiles
 for each row execute function public.orellis_guard_profile_change();
revoke all on function public.orellis_guard_profile_change() from public,anon,authenticated;

create or replace function public.orellis_public_content() returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('channel',channel,'title',title,'body',body,'phone',phone,'email',email)),'[]'::jsonb)
 from public.agency_content where published
$$;
revoke all on function public.orellis_admin_operations(),public.orellis_admin_save_operation(text,uuid,jsonb,text),public.orellis_public_content() from public,anon,authenticated;
grant execute on function public.orellis_admin_operations(),public.orellis_admin_save_operation(text,uuid,jsonb,text) to authenticated;
grant execute on function public.orellis_public_content() to anon,authenticated;
-- Only the allowlisted administrator may download private documents for review.
drop policy if exists orellis_admin_docs_read on storage.objects;
create policy orellis_admin_docs_read on storage.objects for select to authenticated
 using(bucket_id='staff-credentials' and public.orellis_is_admin());
notify pgrst,'reload schema';
commit;
