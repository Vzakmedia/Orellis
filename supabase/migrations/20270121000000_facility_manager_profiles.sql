-- Multi-facility manager assignments and scoped facility profile maintenance.
-- The legacy facilities.don_user_id remains the primary manager for compatibility.
begin;

alter table public.facilities
 add column if not exists contact_phone text not null default '',
 add column if not exists website text not null default '',
 add column if not exists logo_path text,
 add column if not exists profile_revision integer not null default 0;

create table if not exists public.facility_managers(
 facility_id uuid not null references public.facilities(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 manager_title text not null default 'Facility manager',
 active boolean not null default true,
 is_primary boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(facility_id,profile_id),
 constraint facility_manager_title_check check(length(trim(manager_title)) between 2 and 100)
);
create unique index if not exists facility_managers_one_primary
 on public.facility_managers(facility_id) where active and is_primary;
create index if not exists facility_managers_profile_active
 on public.facility_managers(profile_id,facility_id) where active;

update public.facility_managers set is_primary=false where is_primary;
insert into public.facility_managers(facility_id,profile_id,manager_title,active,is_primary)
select f.id,f.don_user_id,coalesce(nullif(trim(p.title_badge),''),'Director of Nursing'),true,true
from public.facilities f join public.profiles p on p.id=f.don_user_id
where f.don_user_id is not null
on conflict(facility_id,profile_id) do update
set active=true,is_primary=true,updated_at=now();

create or replace function public.orellis_v2_facility(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from public.facilities f
  where f.id=target and (
   f.don_user_id=public.orellis_v2_me()
   or exists(
    select 1 from public.facility_managers fm
    where fm.facility_id=f.id and fm.profile_id=public.orellis_v2_me() and fm.active
   )
  )
 )
$$;

alter table public.facility_managers enable row level security;
revoke all on public.facility_managers from anon,authenticated;
grant select on public.facility_managers to authenticated;
drop policy if exists orellis_facility_managers_read on public.facility_managers;
create policy orellis_facility_managers_read on public.facility_managers for select to authenticated using(
 public.orellis_is_admin() or profile_id=public.orellis_v2_me()
 or public.orellis_v2_facility(facility_id)
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('facility-logos','facility-logos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists orellis_facility_logo_read on storage.objects;
create policy orellis_facility_logo_read on storage.objects for select to authenticated using(
 bucket_id='facility-logos' and (
  public.orellis_is_admin()
  or public.orellis_v2_facility(nullif((storage.foldername(name))[1],'')::uuid)
 )
);
drop policy if exists orellis_facility_logo_insert on storage.objects;
create policy orellis_facility_logo_insert on storage.objects for insert to authenticated with check(
 bucket_id='facility-logos'
 and public.orellis_v2_role()='facility_don'
 and public.orellis_v2_facility(nullif((storage.foldername(name))[1],'')::uuid)
);
drop policy if exists orellis_facility_logo_delete on storage.objects;
create policy orellis_facility_logo_delete on storage.objects for delete to authenticated using(
 bucket_id='facility-logos' and (
  public.orellis_is_admin()
  or (
   public.orellis_v2_role()='facility_don'
   and public.orellis_v2_facility(nullif((storage.foldername(name))[1],'')::uuid)
  )
 )
);

create or replace function public.orellis_save_facility_profile(
 target uuid,details jsonb,expected_revision integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();row_data public.facilities;new_logo text;
begin
 if public.orellis_v2_role()<>'facility_don' or not public.orellis_v2_facility(target)
 then raise exception 'Authorized facility manager required' using errcode='42501';end if;
 if jsonb_typeof(details) is distinct from 'object' or exists(
  select 1 from jsonb_object_keys(details) key
  where key not in('facility_name','facility_type','contact_phone','website','logo_path')
 ) then raise exception 'Only basic facility profile fields may be updated';end if;
 select * into row_data from public.facilities where id=target and not archived for update;
 if not found then raise exception 'Active facility not found';end if;
 if row_data.profile_revision<>expected_revision then raise exception 'Facility profile changed. Reload before saving again.';end if;
 new_logo:=nullif(trim(details->>'logo_path'),'');
 if new_logo is not null and (
  split_part(new_logo,'/',1)<>target::text
  or not exists(select 1 from storage.objects where bucket_id='facility-logos' and name=new_logo)
 ) then raise exception 'Facility logo upload is missing or outside this facility';end if;
 if length(trim(coalesce(details->>'facility_name',''))) not between 2 and 150
  or length(trim(coalesce(details->>'facility_type',''))) not between 2 and 100
  or length(coalesce(details->>'contact_phone',''))>40
  or length(coalesce(details->>'website',''))>300
  or (coalesce(details->>'website','')<>'' and details->>'website' !~ '^https://[^[:space:]]+$')
 then raise exception 'Review the facility name, type, phone, and HTTPS website';end if;
 update public.facilities set
  facility_name=trim(details->>'facility_name'),
  facility_type=trim(details->>'facility_type'),
  contact_phone=trim(coalesce(details->>'contact_phone','')),
  website=trim(coalesce(details->>'website','')),
  logo_path=new_logo,
  profile_revision=profile_revision+1
 where id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'FACILITY_PROFILE_UPDATED',
  jsonb_build_object('facility_name',row_data.facility_name,'facility_type',row_data.facility_type,'contact_phone',row_data.contact_phone,'website',row_data.website,'logo_path',row_data.logo_path),
  (select jsonb_build_object('facility_name',f.facility_name,'facility_type',f.facility_type,'contact_phone',f.contact_phone,'website',f.website,'logo_path',f.logo_path) from public.facilities f where f.id=target));
 return (select to_jsonb(f) from public.facilities f where f.id=target);
end $$;

create or replace function public.orellis_admin_set_facility_managers(
 target uuid,assignments jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare primary_manager uuid;item jsonb;manager_id uuid;title text;before_data jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 select don_user_id into primary_manager from public.facilities where id=target for update;
 if not found then raise exception 'Facility not found';end if;
 if jsonb_typeof(assignments) is distinct from 'array' or jsonb_array_length(assignments) not between 1 and 100
 then raise exception 'Choose at least one facility manager';end if;
 select coalesce(jsonb_agg(to_jsonb(fm)),'[]'::jsonb) into before_data
 from public.facility_managers fm where fm.facility_id=target;
 update public.facility_managers set active=false,is_primary=false,updated_at=now() where facility_id=target;
 for item in select value from jsonb_array_elements(assignments) loop
  if jsonb_typeof(item) is distinct from 'object'
   or exists(select 1 from jsonb_object_keys(item) key where key not in('profile_id','manager_title'))
  then raise exception 'Invalid facility manager assignment';end if;
  manager_id:=nullif(item->>'profile_id','')::uuid;
  title:=trim(coalesce(item->>'manager_title','Facility manager'));
  if length(title) not between 2 and 100 or not exists(
   select 1 from public.profiles where id=manager_id and role='facility_don' and access_status='ACTIVE'
  ) then raise exception 'Every assignment requires an active facility manager account and title';end if;
  insert into public.facility_managers(facility_id,profile_id,manager_title,active,is_primary,updated_at)
  values(target,manager_id,title,true,manager_id=primary_manager,now())
  on conflict(facility_id,profile_id) do update set
   manager_title=excluded.manager_title,active=true,is_primary=excluded.is_primary,updated_at=now();
 end loop;
 if not exists(select 1 from public.facility_managers where facility_id=target and profile_id=primary_manager and active)
 then raise exception 'The legacy primary manager must remain in the active assignment list';end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'FACILITY_MANAGERS_UPDATED',jsonb_build_object('assignments',before_data),
  jsonb_build_object('assignments',(select jsonb_agg(to_jsonb(fm)) from public.facility_managers fm where fm.facility_id=target and fm.active)));
end $$;

create or replace function public.orellis_admin_operations() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 return jsonb_build_object(
  'profiles',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.profiles t),'[]'::jsonb),
  'clients',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.clients t),'[]'::jsonb),
  'facilities',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.facilities t),'[]'::jsonb),
  'facility_managers',coalesce((select jsonb_agg(to_jsonb(t)) from public.facility_managers t where t.active),'[]'::jsonb),
  'shifts',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text),'operational_status',case
   when exists(select 1 from public.evv_logs e where e.shift_id=t.id and e.clock_in_at is not null and e.clock_out_at is null) then 'IN_PROGRESS'
   when exists(select 1 from public.evv_logs e where e.shift_id=t.id and e.clock_out_at is not null) or t.status in('COMPLETED','APPROVED') then 'COMPLETED'
   else t.status end)) from public.shifts t where not t.is_demo),'[]'::jsonb),
  'credentials',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.credentials t),'[]'::jsonb),
  'agency_content',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.agency_content t),'[]'::jsonb)
 );
end $$;

create or replace function public.orellis_v2_post_shifts(facility uuid,request jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();facility_row public.facilities;service_date text;setting text;bonus numeric;
begin
 perform 1 from public.profiles where id=actor and role='facility_don' and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied() then raise exception 'Active facility manager with account security verification required';end if;
 select * into facility_row from public.facilities where id=facility and public.orellis_v2_facility(id) and not archived for update;
 if not found then raise exception 'Authorized active facility manager required';end if;
 if jsonb_typeof(request) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(request) key where key not in('role','unit','dates','start','end','urgent'))
  or jsonb_typeof(request->'dates') is distinct from 'array' or jsonb_array_length(request->'dates') not between 1 and 7
  or (select count(*) from jsonb_array_elements_text(request->'dates')) is distinct from (select count(distinct value) from jsonb_array_elements_text(request->'dates'))
  or length(trim(request->>'unit')) not between 1 and 100 or request->>'role' not in('RN','LPN','CNA','GNA')
  or jsonb_typeof(request->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, dates, and urgency';end if;
 perform (request->>'start')::time,(request->>'end')::time;
 bonus:=case when (request->>'urgent')::boolean then 4 else 0 end;
 setting:=case when lower(facility_row.facility_type) like '%hospital%' then 'HOSPITAL'
  when lower(facility_row.facility_type) like '%group%home%' then 'GROUP_HOME' else 'FACILITY' end;
 for service_date in select jsonb_array_elements_text(request->'dates') loop
  if service_date::date<(now() at time zone 'America/New_York')::date then raise exception 'Cannot post a past date';end if;
  insert into public.shifts(division,facility_id,care_setting,role_required,unit_or_care_type,shift_date,start_time,end_time,
   pay_rate,bill_rate,urgent_bonus,status,assigned_staff_id,floating_staff_id,is_posted_to_live_feed,is_demo,shift_type,urgent_callout)
  values('FACILITY',facility,setting,request->>'role',trim(request->>'unit'),service_date::date,request->>'start',request->>'end',
   0,0,bonus,'OPEN',null,null,true,false,'ONE_TIME',(request->>'urgent')::boolean);
 end loop;
end $$;

create or replace function public.orellis_facility_manage_posted_shift(
 target uuid,payload jsonb,cancel_request boolean default false
) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();shift_row public.shifts;service_date date;bonus numeric;
begin
 perform 1 from public.profiles where id=actor and role='facility_don' and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied() then raise exception 'Active facility manager with account security verification required';end if;
 select s.* into shift_row from public.shifts s join public.facilities f on f.id=s.facility_id
 where s.id=target and public.orellis_v2_facility(f.id) and not f.archived for update of s;
 if not found then raise exception 'Authorized facility shift required';end if;
 if shift_row.is_demo or shift_row.status<>'OPEN' or shift_row.assigned_staff_id is not null
  or not shift_row.is_posted_to_live_feed or exists(select 1 from public.evv_logs where shift_id=target)
 then raise exception 'Only your unassigned open live-feed shift can be changed';end if;
 if ((shift_row.shift_date+shift_row.start_time::time) at time zone 'America/New_York')<=now()
 then raise exception 'A started or past shift cannot be changed';end if;
 if cancel_request then update public.shifts set status='CANCELLED',is_posted_to_live_feed=false where id=target;return;end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) key where key not in('role','unit','dates','start','end','urgent'))
  or jsonb_typeof(payload->'dates') is distinct from 'array' or jsonb_array_length(payload->'dates')<>1
  or length(trim(payload->>'unit')) not between 1 and 100 or payload->>'role' not in('RN','LPN','CNA','GNA')
  or jsonb_typeof(payload->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, date, and urgency';end if;
 service_date:=(payload->'dates'->>0)::date;perform (payload->>'start')::time,(payload->>'end')::time;
 if ((service_date+(payload->>'start')::time) at time zone 'America/New_York')<=now() then raise exception 'Choose a future shift start';end if;
 bonus:=case when (payload->>'urgent')::boolean then 4 else 0 end;
 update public.shifts set role_required=payload->>'role',unit_or_care_type=trim(payload->>'unit'),
  shift_date=service_date,start_time=payload->>'start',end_time=payload->>'end',
  urgent_bonus=bonus,urgent_callout=(payload->>'urgent')::boolean where id=target;
end $$;

create or replace function public.orellis_notify_shift_accounts(
 shift_row public.shifts,notification_rule text,notification_title text,
 include_staff boolean default true,include_admin boolean default true
) returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select recipient.profile_id,notification_rule,shift_row.id,notification_title,
  case when p.role='admin' then '/admin' else '/workspace' end,now()
 from (
  select shift_row.assigned_staff_id profile_id where include_staff
  union select shift_row.previous_staff_id where include_staff
  union select c.guardian_id from public.clients c where c.id=shift_row.client_id
  union select c.care_recipient_profile_id from public.clients c where c.id=shift_row.client_id
  union select f.don_user_id from public.facilities f where f.id=shift_row.facility_id
  union select fm.profile_id from public.facility_managers fm where fm.facility_id=shift_row.facility_id and fm.active
  union select a.id from public.profiles a where include_admin and a.role='admin'
 ) recipient join public.profiles p on p.id=recipient.profile_id and p.access_status='ACTIVE'
 where recipient.profile_id is not null on conflict(profile_id,rule_key,source_id) do nothing;
end $$;

create or replace function public.orellis_generate_shift_start_notifications()
returns integer language plpgsql security definer set search_path='' as $$
declare generated integer;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 with candidates as(
  select s.* from public.shifts s
  where not s.is_demo and s.status='CONFIRMED' and s.assigned_staff_id is not null
   and ((s.shift_date+s.start_time::time) at time zone 'America/New_York')
    between now()-interval '6 hours' and now()+interval '31 days'
 ),recipients as(
  select s.id source_id,s.assigned_staff_id profile_id from candidates s
  union select s.id,c.guardian_id from candidates s join public.clients c on c.id=s.client_id
  union select s.id,c.care_recipient_profile_id from candidates s join public.clients c on c.id=s.client_id
  union select s.id,f.don_user_id from candidates s join public.facilities f on f.id=s.facility_id
  union select s.id,fm.profile_id from candidates s join public.facility_managers fm on fm.facility_id=s.facility_id and fm.active
  union select s.id,p.id from candidates s cross join public.profiles p where p.role='admin'
 ),inserted as(
  insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
  select r.profile_id,'SHIFT_START',s.id,
   'A scheduled shift is starting. Open the secure workspace for current status.',
   case when p.role='admin' then '/admin' else '/workspace' end,
   ((s.shift_date+s.start_time::time) at time zone 'America/New_York')
  from recipients r join candidates s on s.id=r.source_id
  join public.profiles p on p.id=r.profile_id and p.access_status='ACTIVE'
  where r.profile_id is not null
  on conflict(profile_id,rule_key,source_id) do nothing returning 1
 ) select count(*) into generated from inserted;
 return generated;
end $$;

revoke all on function public.orellis_save_facility_profile(uuid,jsonb,integer),
 public.orellis_admin_set_facility_managers(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.orellis_save_facility_profile(uuid,jsonb,integer),
 public.orellis_admin_set_facility_managers(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
