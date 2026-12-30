-- Orellis six-table integration. Run ONLY against the schema supplied in chat.
-- Administrator review required: replaces policies on these six tables to prevent
-- permissive legacy/demo policies from bypassing the access rules below.
-- Does not create accounts, invent passwords, link users, or change seeded roles.
begin;
create unique index if not exists orellis_auth_link_unique on public.profiles(auth_user_id) where auth_user_id is not null;
-- Fails safely if existing duplicate logs need administrator reconciliation.
create unique index if not exists orellis_one_evv_per_shift on public.evv_logs(shift_id);
alter table public.evv_logs add column if not exists revision integer not null default 0;
alter table public.evv_logs add column if not exists signature_image text;
alter table public.evv_logs add column if not exists meal_started_at timestamptz;
alter table public.evv_logs add column if not exists meal_ended_at timestamptz;
alter table public.evv_logs add column if not exists family_ack jsonb;
alter table public.shifts add column if not exists approved_at timestamptz;
alter table public.shifts add column if not exists approved_by uuid references public.profiles(id);
alter table public.shifts add column if not exists approval_note text;

create or replace function public.orellis_v2_me() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.profiles where auth_user_id = auth.uid() $$;
create or replace function public.orellis_v2_role() returns text
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where auth_user_id = auth.uid() $$;
create or replace function public.orellis_v2_client(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.clients c where c.id = target and c.guardian_id = public.orellis_v2_me())
  or exists(select 1 from public.shifts s where s.client_id = target and s.assigned_staff_id = public.orellis_v2_me()) $$;
create or replace function public.orellis_v2_facility(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.facilities f where f.id = target and f.don_user_id = public.orellis_v2_me()) $$;
create or replace function public.orellis_v2_shift(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.shifts s where s.id = target and (
  s.assigned_staff_id = public.orellis_v2_me()
  or public.orellis_v2_facility(s.facility_id)
  or exists(select 1 from public.clients c where c.id = s.client_id and c.guardian_id = public.orellis_v2_me())
  or (s.status = 'OPEN' and (
    (public.orellis_v2_role() = 'clinician_rn' and upper(s.role_required) = 'RN')
    or (public.orellis_v2_role() = 'caregiver_cna' and upper(s.role_required) in ('CNA','GNA'))))
  )) $$;
create or replace function public.orellis_v2_staff(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select target = public.orellis_v2_me() or exists(
  select 1 from public.shifts s where s.assigned_staff_id = target and (
    public.orellis_v2_facility(s.facility_id)
    or exists(select 1 from public.clients c where c.id = s.client_id and c.guardian_id = public.orellis_v2_me())
  )) $$;
create or replace function public.orellis_v2_staff_docs(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select target = public.orellis_v2_me() or exists(
  select 1 from public.shifts s where s.assigned_staff_id = target and public.orellis_v2_facility(s.facility_id)
  ) $$;

do $$ declare t text; p record; begin
  foreach t in array array['profiles','clients','facilities','shifts','evv_logs','credentials'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end $$;
create policy orellis_profiles_read on public.profiles for select to authenticated using(public.orellis_v2_staff(id));
create policy orellis_clients_read on public.clients for select to authenticated using(public.orellis_v2_client(id));
create policy orellis_facilities_read on public.facilities for select to authenticated using(
  public.orellis_v2_facility(id) or exists(select 1 from public.shifts s where s.facility_id = facilities.id and public.orellis_v2_shift(s.id)));
create policy orellis_shifts_read on public.shifts for select to authenticated using(public.orellis_v2_shift(id));
-- Open-shift visibility must never expose another clinician's visit record.
create policy orellis_evv_read on public.evv_logs for select to authenticated using(exists(
  select 1 from public.shifts s where s.id = evv_logs.shift_id and (
    s.assigned_staff_id = public.orellis_v2_me() or public.orellis_v2_facility(s.facility_id)
    or exists(select 1 from public.clients c where c.id = s.client_id and c.guardian_id = public.orellis_v2_me())
  )));
create policy orellis_credentials_read on public.credentials for select to authenticated using(public.orellis_v2_staff_docs(staff_id));
grant insert on public.credentials to authenticated;
create policy orellis_credentials_insert on public.credentials for insert to authenticated with check (
  staff_id = public.orellis_v2_me() and public.orellis_v2_role() in ('clinician_rn','caregiver_cna')
  and status = 'PENDING_REVIEW' and verified_by is null and expires_at > current_date
  and split_part(file_url,'/',1) = auth.uid()::text
);

create or replace function public.orellis_v2_claim_shift(target uuid, cancel_claim boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.orellis_v2_me(); r text := public.orellis_v2_role(); s public.shifts; begin
  if actor is null or r not in ('caregiver_cna','clinician_rn') then raise exception 'Clinician authentication required'; end if;
  perform 1 from public.profiles where id = actor for update;
  select * into s from public.shifts where id = target for update;
  if not found then raise exception 'Shift not found'; end if;
  if cancel_claim then
    if s.assigned_staff_id is distinct from actor or s.status <> 'CONFIRMED'
      or exists(select 1 from public.evv_logs where shift_id = target)
      or ((s.shift_date + s.start_time::time) at time zone 'America/New_York') < now() + interval '2 hours'
    then raise exception 'Only your unstarted confirmed shift, more than two hours away, can be cancelled'; end if;
    update public.shifts set assigned_staff_id = null, status = 'OPEN' where id = target;
  else
    if s.status <> 'OPEN' or s.assigned_staff_id is not null then raise exception 'Shift is no longer open'; end if;
    if not ((r = 'clinician_rn' and upper(s.role_required) = 'RN') or (r = 'caregiver_cna' and upper(s.role_required) in ('CNA','GNA')))
    then raise exception 'Role does not match this shift'; end if;
    if ((s.shift_date + s.start_time::time) at time zone 'America/New_York') <= now() then raise exception 'This shift has already started'; end if;
    if exists(select 1 from public.shifts other where other.assigned_staff_id = actor and other.status = 'CONFIRMED' and
      tsrange(other.shift_date + other.start_time::time,
        other.shift_date + other.end_time::time + case when other.end_time::time <= other.start_time::time then interval '1 day' else interval '0' end,'[)')
      && tsrange(s.shift_date + s.start_time::time,
        s.shift_date + s.end_time::time + case when s.end_time::time <= s.start_time::time then interval '1 day' else interval '0' end,'[)'))
    then raise exception 'This shift overlaps your confirmed schedule'; end if;
    update public.shifts set assigned_staff_id = actor, status = 'CONFIRMED' where id = target;
  end if;
end $$;

create or replace function public.orellis_v2_post_shifts(facility uuid, request jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.facilities; d text; base numeric; bonus numeric; wage numeric; billing numeric; begin
  if public.orellis_v2_role() <> 'facility_don' or not public.orellis_v2_facility(facility) then raise exception 'Authorized facility DON required'; end if;
  select * into f from public.facilities where id = facility for update;
  if jsonb_typeof(request->'dates') <> 'array' or jsonb_array_length(request->'dates') not between 1 and 7
    or length(trim(request->>'unit')) not between 1 and 100 or request->>'role' not in ('RN','LPN','CNA','GNA','Med Tech')
  then raise exception 'Invalid shift request'; end if;
  perform (request->>'start')::time, (request->>'end')::time;
  bonus := case when (request->>'urgent')::boolean then 4 else 0 end;
  base := case request->>'role' when 'RN' then f.rn_bill_rate when 'LPN' then f.lpn_bill_rate when 'CNA' then f.cna_bill_rate else (request->>'bill')::numeric - bonus end;
  billing := base + bonus; wage := (request->>'pay')::numeric + bonus;
  if base is null or base <= 0 or wage is null or wage <= 0 or wage > billing or billing > 999
    or abs(billing - (request->>'bill')::numeric) > 0.005 then raise exception 'Rates must match the facility contract and pay must not exceed bill rate'; end if;
  for d in select jsonb_array_elements_text(request->'dates') loop
    if d::date < (now() at time zone 'America/New_York')::date then raise exception 'Cannot post a past date'; end if;
    insert into public.shifts(division, facility_id, role_required, unit_or_care_type, shift_date, start_time, end_time, pay_rate, bill_rate, urgent_bonus, status)
    values ('FACILITY', facility, request->>'role', trim(request->>'unit'), d::date, request->>'start', request->>'end', wage, billing, bonus, 'OPEN');
  end loop;
end $$;

create or replace function public.orellis_v2_save_evv(target uuid, payload jsonb, expected_revision integer)
returns public.evv_logs language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.orellis_v2_me(); s public.shifts; e public.evv_logs; finishing boolean;
  meal_start timestamptz; meal_end timestamptz; meal integer; required_task text;
begin
  if actor is null or public.orellis_v2_role() not in ('caregiver_cna','clinician_rn') then raise exception 'Clinician authentication required'; end if;
  perform 1 from public.profiles where id = actor for update;
  select * into s from public.shifts where id = target for update;
  if not found or s.assigned_staff_id is distinct from actor or s.status <> 'CONFIRMED' then raise exception 'Your confirmed assignment is required; completed visits are immutable'; end if;
  select * into e from public.evv_logs where shift_id = target for update;
  if coalesce(e.revision,0) <> expected_revision then raise exception 'Visit changed on another device. Reload before editing'; end if;
  if exists(select 1 from public.evv_logs other join public.shifts os on os.id = other.shift_id
    where os.assigned_staff_id = actor and other.clock_in_at is not null and other.clock_out_at is null and other.shift_id <> target)
  then raise exception 'Another visit is already active'; end if;
  if pg_column_size(payload) > 600000 or coalesce(jsonb_typeof(payload->'tasks'),'null') <> 'array'
    or length(coalesce(payload->>'note','')) > 10000 or length(coalesce(payload->>'signatureImage','')) > 500000
  then raise exception 'Invalid visit payload'; end if;
  if exists(select 1 from jsonb_array_elements(payload->'tasks') t where jsonb_typeof(t) <> 'string') then raise exception 'Task names must be text'; end if;
  if payload ? 'vitals' and jsonb_typeof(payload->'vitals') <> 'object' then raise exception 'Vitals must be an object'; end if;
  if coalesce(payload->>'signatureImage','') <> '' and left(payload->>'signatureImage',22) <> 'data:image/png;base64,' then raise exception 'Signature must be a PNG data image'; end if;
  finishing := coalesce((payload->>'end')::numeric,0) > 0;
  if finishing and e.id is null then raise exception 'Clock in before completing a visit'; end if;
  meal_start := e.meal_started_at; meal_end := e.meal_ended_at;
  if coalesce((payload->>'mealStartedAt')::numeric,0) > 0 and meal_start is null then meal_start := now(); end if;
  if coalesce((payload->>'mealEndedAt')::numeric,0) > 0 and meal_start is not null and meal_end is null then meal_end := now(); end if;
  if finishing and meal_start is not null and meal_end is null then raise exception 'End the active meal break first'; end if;
  meal := case when meal_start is not null then floor(extract(epoch from (coalesce(meal_end,now()) - meal_start))/60)::integer
    when coalesce((payload->>'meal')::boolean,false) then 30 else 0 end;
  if finishing then
    if length(trim(coalesce(payload->>'signature',''))) = 0 then raise exception 'Signer name required'; end if;
    if public.orellis_v2_role() = 'caregiver_cna' then
      if length(trim(coalesce(payload->>'note',''))) = 0 then raise exception 'Care note required'; end if;
      foreach required_task in array array['Bathing / Shower Assistance','Gait-Belt Ambulation','Meal Prep & Hydration','Vital Signs Log','Medication Reminder','Home Safety Check'] loop
        if not (payload->'tasks' ? required_task) then raise exception 'Complete all six ADL tasks'; end if;
      end loop;
    end if;
  end if;
  if e.id is null then
    insert into public.evv_logs(shift_id,clock_in_at,revision) values(target,now(),0) returning * into e;
  end if;
  if finishing and now() - e.clock_in_at < make_interval(mins => meal) then raise exception 'Meal deduction exceeds elapsed shift time'; end if;
  update public.evv_logs set tasks_completed = payload->'tasks', vitals = coalesce(payload->'vitals','{}'::jsonb),
    progress_note = payload->>'note', signer_name = case when finishing then payload->>'signature' else null end,
    signature_image = case when finishing then payload->>'signatureImage' else null end,
    signed_at = case when finishing then now() else null end, clock_out_at = case when finishing then now() else null end,
    meal_break_minutes = meal, meal_started_at = meal_start, meal_ended_at = meal_end, revision = e.revision + 1
    where id = e.id returning * into e;
  -- Simulated GPS checks are deliberately NOT stored as verified coordinates.
  if finishing then update public.shifts set status = 'COMPLETED' where id = target; end if;
  return e;
end $$;

create or replace function public.orellis_v2_approve_shift(target uuid, review_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare s public.shifts; begin
  select * into s from public.shifts where id = target for update;
  if not found or public.orellis_v2_role() <> 'facility_don' or not public.orellis_v2_facility(s.facility_id)
    or s.status <> 'COMPLETED' or not exists(select 1 from public.evv_logs where shift_id = target and clock_out_at is not null and signed_at is not null)
  then raise exception 'An authorized DON can approve only a completed signed facility timecard'; end if;
  if length(review_note) > 500 then raise exception 'Note too long'; end if;
  update public.shifts set status = 'APPROVED', approved_at = now(), approved_by = public.orellis_v2_me(), approval_note = review_note where id = target;
end $$;
create or replace function public.orellis_v2_acknowledge(target uuid, signer text, image text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.orellis_v2_role() <> 'family' or length(trim(signer)) = 0 or length(image) > 500000 then raise exception 'Family authentication and signature required'; end if;
  update public.evv_logs e set family_ack = jsonb_build_object('name',signer,'image',image,'at',now(),'profile_id',public.orellis_v2_me())
    where e.id = target and e.clock_out_at is not null and e.family_ack is null and exists(
      select 1 from public.shifts s join public.clients c on c.id = s.client_id
      where s.id = e.shift_id and c.guardian_id = public.orellis_v2_me());
  if not found then raise exception 'Completed assigned visit required, or acknowledgment already recorded'; end if;
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on p.pronamespace = n.oid
    where n.nspname = 'public' and p.proname like 'orellis_v2_%'
  loop
    execute format('revoke all on function %s from public, anon', f.signature);
    execute format('grant execute on function %s to authenticated', f.signature);
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('staff-credentials','staff-credentials',false,10485760,array['application/pdf','image/jpeg','image/png'])
on conflict(id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Review/remove any other permissive policies for this bucket before production.
drop policy if exists orellis_v2_docs_read on storage.objects;
create policy orellis_v2_docs_read on storage.objects for select to authenticated using(
  bucket_id = 'staff-credentials' and (
    (storage.foldername(name))[1] = auth.uid()::text or exists(
      select 1 from public.credentials c where c.file_url = name and public.orellis_v2_staff_docs(c.staff_id))));
drop policy if exists orellis_v2_docs_insert on storage.objects;
create policy orellis_v2_docs_insert on storage.objects for insert to authenticated with check(
  bucket_id = 'staff-credentials' and (storage.foldername(name))[1] = auth.uid()::text and public.orellis_v2_role() in ('caregiver_cna','clinician_rn'));
drop policy if exists orellis_v2_docs_cleanup on storage.objects;
create policy orellis_v2_docs_cleanup on storage.objects for delete to authenticated using(
  bucket_id = 'staff-credentials' and (storage.foldername(name))[1] = auth.uid()::text
  and not exists(select 1 from public.credentials c where c.file_url = name));
do $$ declare t text; begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['profiles','credentials','clients','facilities','shifts','evv_logs'] loop
      if not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I',t);
      end if;
    end loop;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
