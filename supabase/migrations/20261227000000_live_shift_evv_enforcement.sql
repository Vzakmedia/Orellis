-- Live shift isolation, dated recurrence occurrences, and server-enforced EVV.
-- Requires the Orellis operations, MFA, recurrence, and intake migrations.
begin;

alter table public.shifts add column if not exists is_demo boolean not null default false;
alter table public.shifts add column if not exists recurrence_pattern text;
alter table public.shifts add column if not exists recurrence_group_id uuid;
alter table public.clients add column if not exists service_latitude numeric;
alter table public.clients add column if not exists service_longitude numeric;
alter table public.clients add column if not exists geofence_radius_m integer not null default 150;
alter table public.facilities add column if not exists service_latitude numeric;
alter table public.facilities add column if not exists service_longitude numeric;
alter table public.facilities add column if not exists geofence_radius_m integer not null default 150;
alter table public.evv_logs add column if not exists clock_in_latitude numeric;
alter table public.evv_logs add column if not exists clock_in_longitude numeric;
alter table public.evv_logs add column if not exists clock_in_accuracy_m numeric;
alter table public.evv_logs add column if not exists clock_in_distance_m numeric;
alter table public.evv_logs add column if not exists auto_clocked_out boolean not null default false;

update public.shifts set recurrence_pattern='WEEKLY'
where shift_type='RECURRING' and recurrence_pattern is null;
alter table public.shifts drop constraint if exists shifts_recurrence_pattern_check;
alter table public.shifts add constraint shifts_recurrence_pattern_check check(
 (shift_type='ONE_TIME' and recurrence_pattern is null)
 or (shift_type='RECURRING' and recurrence_pattern in('DAILY','WEEKLY')));
alter table public.clients drop constraint if exists clients_service_coordinates_check;
alter table public.clients add constraint clients_service_coordinates_check check(
 (service_latitude is null and service_longitude is null)
 or (service_latitude between -90 and 90 and service_longitude between -180 and 180));
alter table public.clients drop constraint if exists clients_geofence_radius_check;
alter table public.clients add constraint clients_geofence_radius_check check(geofence_radius_m between 50 and 1000);
alter table public.facilities drop constraint if exists facilities_service_coordinates_check;
alter table public.facilities add constraint facilities_service_coordinates_check check(
 (service_latitude is null and service_longitude is null)
 or (service_latitude between -90 and 90 and service_longitude between -180 and 180));
alter table public.facilities drop constraint if exists facilities_geofence_radius_check;
alter table public.facilities add constraint facilities_geofence_radius_check check(geofence_radius_m between 50 and 1000);

update public.shifts set is_demo=true where
 client_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
 or facility_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid
 or assigned_staff_id in(
  '22222222-2222-2222-2222-222222222222'::uuid,
  '33333333-3333-3333-3333-333333333333'::uuid,
  '44444444-4444-4444-4444-444444444444'::uuid,
  '55555555-5555-5555-5555-555555555555'::uuid);

create or replace function public.orellis_v2_shift(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.shifts s where s.id=target and not s.is_demo and (
 s.assigned_staff_id=public.orellis_v2_me()
 or public.orellis_v2_facility(s.facility_id)
 or exists(select 1 from public.clients c where c.id=s.client_id and c.guardian_id=public.orellis_v2_me())
 or (s.status='OPEN' and (
  (public.orellis_v2_role()='clinician_rn' and upper(s.role_required)='RN')
  or (public.orellis_v2_role()='caregiver_cna' and upper(s.role_required) in('CNA','GNA'))))
)) $$;

create or replace function public.orellis_v2_claim_shift(target uuid,cancel_claim boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();r text:=public.orellis_v2_role();s public.shifts;
begin
 if actor is null or r not in('caregiver_cna','clinician_rn') then raise exception 'Clinician authentication required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied() then raise exception 'Active clinician with MFA required';end if;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo then raise exception 'Live shift not found';end if;
 if cancel_claim then
  if s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
   or exists(select 1 from public.evv_logs where shift_id=target)
   or ((s.shift_date+s.start_time::time) at time zone 'America/New_York')<now()+interval '2 hours'
  then raise exception 'Only your unstarted confirmed shift, more than two hours away, can be cancelled';end if;
  update public.shifts set assigned_staff_id=null,status='OPEN' where id=target;
 else
  if s.status<>'OPEN' or s.assigned_staff_id is not null then raise exception 'Shift is no longer open';end if;
  if not((r='clinician_rn' and upper(s.role_required)='RN') or (r='caregiver_cna' and upper(s.role_required) in('CNA','GNA')))
  then raise exception 'Role does not match this shift';end if;
  if ((s.shift_date+s.start_time::time) at time zone 'America/New_York')<=now() then raise exception 'This shift has already started';end if;
  if exists(select 1 from public.shifts other where other.assigned_staff_id=actor and other.status='CONFIRMED' and
   tsrange(other.shift_date+other.start_time::time,other.shift_date+other.end_time::time+
    case when other.end_time::time<=other.start_time::time then interval '1 day' else interval '0' end,'[)')
   && tsrange(s.shift_date+s.start_time::time,s.shift_date+s.end_time::time+
    case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end,'[)'))
  then raise exception 'This shift overlaps your confirmed schedule';end if;
  update public.shifts set assigned_staff_id=actor,status='CONFIRMED' where id=target;
 end if;
end $$;

-- Wrap the existing guarded operation RPC so its original validation remains authoritative.
alter function public.orellis_admin_save_operation(text,uuid,jsonb,text) rename to orellis_admin_save_operation_pre_evv;
revoke all on function public.orellis_admin_save_operation_pre_evv(text,uuid,jsonb,text) from public,anon,authenticated;
create function public.orellis_admin_save_operation(entity text,target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare record_id uuid;core jsonb;lat numeric;lng numeric;radius integer;
begin
 if entity not in('clients','facilities') then
  return public.orellis_admin_save_operation_pre_evv(entity,target,payload,expected_version);
 end if;
 if exists(select 1 from jsonb_object_keys(payload) k where k in('service_latitude','service_longitude','geofence_radius_m'))
 then
  lat:=nullif(payload->>'service_latitude','')::numeric;
  lng:=nullif(payload->>'service_longitude','')::numeric;
  radius:=coalesce(nullif(payload->>'geofence_radius_m','')::integer,150);
  if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180 or radius not between 50 and 1000
  then raise exception 'Valid service coordinates and a 50–1000 meter radius are required';end if;
 end if;
 core:=payload-array['service_latitude','service_longitude','geofence_radius_m'];
 record_id:=public.orellis_admin_save_operation_pre_evv(entity,target,core,expected_version);
 if payload ? 'service_latitude' then
  if entity='clients' then update public.clients set service_latitude=lat,service_longitude=lng,geofence_radius_m=radius where id=record_id;
  else update public.facilities set service_latitude=lat,service_longitude=lng,geofence_radius_m=radius where id=record_id;end if;
 end if;
 return record_id;
end $$;

create or replace function public.orellis_admin_save_client(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare client_id uuid;recipient_profile uuid;rn_id uuid;rn public.profiles;base_payload jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_name','guardian_id','address','city','service_tier','payer_type','hourly_bill_rate','supervising_rn_id',
   'next_rn_supervisory_visit','home_safety_passed','archived','care_recipient_profile_id',
   'service_latitude','service_longitude','geofence_radius_m'))
 then raise exception 'Unsupported client field';end if;
 if not exists(select 1 from public.orellis_service_tiers where code=payload->>'service_tier' and active)
  or not exists(select 1 from public.orellis_payer_types where code=payload->>'payer_type' and active)
 then raise exception 'Choose an active service tier and payer type';end if;
 recipient_profile:=nullif(payload->>'care_recipient_profile_id','')::uuid;
 if recipient_profile is not null and not exists(select 1 from public.profiles where id=recipient_profile and role='family' and access_status='ACTIVE')
 then raise exception 'Care-recipient login must be an active client and family account';end if;
 rn_id:=nullif(payload->>'supervising_rn_id','')::uuid;
 select * into rn from public.profiles where id=rn_id and role='clinician_rn' and access_status='ACTIVE';
 if rn.id is null then raise exception 'Choose an active supervising RN';end if;
 base_payload:=(payload-array['care_recipient_profile_id','supervising_rn_id'])||jsonb_build_object('supervising_rn_name',rn.full_name);
 client_id:=public.orellis_admin_save_operation('clients',target,base_payload,expected_version);
 update public.clients set care_recipient_profile_id=recipient_profile,supervising_rn_id=rn.id where id=client_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),client_id,'CLIENT_INTAKE_OPTIONS_SAVED','{}'::jsonb,
  jsonb_build_object('care_recipient_profile_id',recipient_profile,'supervising_rn_id',rn.id,'service_tier',payload->>'service_tier','payer_type',payload->>'payer_type'));
 return client_id;
end $$;

create or replace function public.orellis_admin_save_shift(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare shift_id uuid;first_id uuid;kind text;callout boolean;pattern text;period_end date;period_start date;
 occurrence date;step_days integer;group_id uuid;base_payload jsonb;before_classification jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_id','facility_id','assigned_staff_id','role_required','unit_or_care_type','shift_date','start_time','end_time',
   'pay_rate','bill_rate','urgent_bonus','status','shift_type','urgent_callout','recurrence_end_date','recurrence_pattern'))
  or jsonb_typeof(payload->'shift_type') is distinct from 'string'
  or jsonb_typeof(payload->'urgent_callout') is distinct from 'boolean'
 then raise exception 'Shift classification is required';end if;
 kind:=payload->>'shift_type';callout:=(payload->>'urgent_callout')::boolean;pattern:=nullif(payload->>'recurrence_pattern','');
 if kind not in('ONE_TIME','RECURRING') then raise exception 'Choose one-time or recurring shift';end if;
 if not callout and coalesce((payload->>'urgent_bonus')::numeric,0)<>0 then raise exception 'Urgent bonus requires an urgent call-out shift';end if;
 period_start:=(payload->>'shift_date')::date;period_end:=nullif(payload->>'recurrence_end_date','')::date;
 if kind='ONE_TIME' and (period_end is not null or pattern is not null) then raise exception 'One-time shifts cannot have recurrence settings';end if;
 if kind='RECURRING' and (pattern not in('DAILY','WEEKLY') or period_end is null or period_end<period_start or period_end>period_start+366)
 then raise exception 'Recurring shifts require daily or weekly repeat and an end date through one year later';end if;
 base_payload:=payload-array['shift_type','urgent_callout','recurrence_end_date','recurrence_pattern'];
 if target is not null or kind='ONE_TIME' then
  if target is not null then select jsonb_build_object('shift_type',shift_type,'urgent_callout',urgent_callout,'recurrence_end_date',recurrence_end_date,'recurrence_pattern',recurrence_pattern)
   into before_classification from public.shifts where id=target;end if;
  shift_id:=public.orellis_admin_save_operation('shifts',target,base_payload,expected_version);
  update public.shifts set shift_type=kind,urgent_callout=callout,recurrence_end_date=period_end,
   recurrence_pattern=pattern where id=shift_id;
  first_id:=shift_id;
 else
  group_id:=gen_random_uuid();step_days:=case pattern when 'DAILY' then 1 else 7 end;occurrence:=period_start;
  while occurrence<=period_end loop
   shift_id:=public.orellis_admin_save_operation('shifts',null,base_payload||jsonb_build_object('shift_date',occurrence),null);
   update public.shifts set shift_type='RECURRING',urgent_callout=callout,recurrence_end_date=period_end,
    recurrence_pattern=pattern,recurrence_group_id=group_id where id=shift_id;
   first_id:=coalesce(first_id,shift_id);occurrence:=occurrence+step_days;
  end loop;
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),first_id,'SHIFT_RECURRENCE_SAVED',coalesce(before_classification,'{}'::jsonb),
  jsonb_build_object('shift_type',kind,'urgent_callout',callout,'recurrence_end_date',period_end,'recurrence_pattern',pattern,'recurrence_group_id',group_id));
 return first_id;
end $$;

create or replace function public.orellis_v2_start_evv(
 target uuid,device_latitude numeric,device_longitude numeric,device_accuracy numeric)
returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;destination_lat numeric;
 destination_lng numeric;radius integer;starts timestamptz;ends timestamptz;distance numeric;
begin
 if actor is null or public.orellis_v2_role() not in('caregiver_cna','clinician_rn') or not public.orellis_mfa_satisfied()
 then raise exception 'Active clinician with MFA required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found then raise exception 'Active clinician required';end if;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
 then raise exception 'Your live confirmed assignment is required';end if;
 starts:=((s.shift_date+s.start_time::time) at time zone 'America/New_York');
 ends:=((s.shift_date+s.end_time::time) at time zone 'America/New_York');
 if ends<=starts then ends:=ends+interval '1 day';end if;
 if now()<starts-interval '15 minutes' or now()>ends then raise exception 'Clock-in is allowed from 15 minutes before start through scheduled end';end if;
 if device_latitude not between -90 and 90 or device_longitude not between -180 and 180
  or device_accuracy<=0 or device_accuracy>100 then raise exception 'A precise location fix within 100 meters is required';end if;
 if s.client_id is not null then select service_latitude,service_longitude,geofence_radius_m into destination_lat,destination_lng,radius from public.clients where id=s.client_id;
 else select service_latitude,service_longitude,geofence_radius_m into destination_lat,destination_lng,radius from public.facilities where id=s.facility_id;end if;
 if destination_lat is null or destination_lng is null then raise exception 'Service location coordinates must be configured before clock-in';end if;
 distance:=6371000*2*asin(sqrt(power(sin(radians((device_latitude-destination_lat)::double precision)/2),2)+
  cos(radians(destination_lat::double precision))*cos(radians(device_latitude::double precision))*
  power(sin(radians((device_longitude-destination_lng)::double precision)/2),2)));
 if distance>radius then raise exception 'You are outside the authorized service geofence';end if;
 if exists(select 1 from public.evv_logs other join public.shifts os on os.id=other.shift_id
  where os.assigned_staff_id=actor and other.clock_in_at is not null and other.clock_out_at is null and other.shift_id<>target)
 then raise exception 'Another visit is already active';end if;
 insert into public.evv_logs(shift_id,clock_in_at,revision,clock_in_latitude,clock_in_longitude,clock_in_accuracy_m,clock_in_distance_m)
 values(target,now(),0,device_latitude,device_longitude,device_accuracy,distance)
 on conflict(shift_id) do nothing returning * into e;
 if e.id is null then
  select * into e from public.evv_logs where shift_id=target;
  if e.clock_out_at is not null then raise exception 'This visit is already complete';end if;
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'EVV_CLOCK_IN_VERIFIED','{}'::jsonb,jsonb_build_object('shift_id',target,'time_window','VALID','geofence','VALID'));
 return e;
end $$;

create or replace function public.orellis_v2_save_evv(target uuid,payload jsonb,expected_revision integer)
returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;finishing boolean;
 meal_start timestamptz;meal_end timestamptz;meal integer;required_task text;
begin
 if actor is null or public.orellis_v2_role() not in('caregiver_cna','clinician_rn') or not public.orellis_mfa_satisfied()
 then raise exception 'Active clinician with MFA required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
 then raise exception 'Your confirmed assignment is required; completed visits are immutable';end if;
 select * into e from public.evv_logs where shift_id=target for update;
 if e.id is null then raise exception 'Clock in through verified shift start first';end if;
 if coalesce(e.revision,0)<>expected_revision then raise exception 'Visit changed on another device. Reload before editing';end if;
 if pg_column_size(payload)>600000 or coalesce(jsonb_typeof(payload->'tasks'),'null')<>'array'
  or length(coalesce(payload->>'note',''))>10000 or length(coalesce(payload->>'signatureImage',''))>500000
 then raise exception 'Invalid visit payload';end if;
 if exists(select 1 from jsonb_array_elements(payload->'tasks') t where jsonb_typeof(t)<>'string') then raise exception 'Task names must be text';end if;
 if payload?'vitals' and jsonb_typeof(payload->'vitals')<>'object' then raise exception 'Vitals must be an object';end if;
 if coalesce(payload->>'signatureImage','')<>'' and left(payload->>'signatureImage',22)<>'data:image/png;base64,' then raise exception 'Signature must be a PNG data image';end if;
 finishing:=coalesce((payload->>'end')::numeric,0)>0;meal_start:=e.meal_started_at;meal_end:=e.meal_ended_at;
 if coalesce((payload->>'mealStartedAt')::numeric,0)>0 and meal_start is null then meal_start:=now();end if;
 if coalesce((payload->>'mealEndedAt')::numeric,0)>0 and meal_start is not null and meal_end is null then meal_end:=now();end if;
 if finishing and meal_start is not null and meal_end is null then raise exception 'End the active meal break first';end if;
 meal:=case when meal_start is not null then floor(extract(epoch from(coalesce(meal_end,now())-meal_start))/60)::integer
  when coalesce((payload->>'meal')::boolean,false) then 30 else 0 end;
 if finishing then
  if length(trim(coalesce(payload->>'signature','')))=0 then raise exception 'Signer name required';end if;
  if public.orellis_v2_role()='caregiver_cna' then
   if length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Care note required';end if;
   foreach required_task in array array['Bathing / Shower Assistance','Gait-Belt Ambulation','Meal Prep & Hydration','Vital Signs Log','Medication Reminder','Home Safety Check']
   loop if not(payload->'tasks'?required_task) then raise exception 'Complete all six ADL tasks';end if;end loop;
  end if;
 end if;
 if finishing and now()-e.clock_in_at<make_interval(mins=>meal) then raise exception 'Meal deduction exceeds elapsed shift time';end if;
 update public.evv_logs set tasks_completed=payload->'tasks',vitals=coalesce(payload->'vitals','{}'::jsonb),
  progress_note=payload->>'note',signer_name=case when finishing then payload->>'signature' else null end,
  signature_image=case when finishing then payload->>'signatureImage' else null end,
  signed_at=case when finishing then now() else null end,clock_out_at=case when finishing then now() else null end,
  meal_break_minutes=meal,meal_started_at=meal_start,meal_ended_at=meal_end,revision=e.revision+1
 where id=e.id returning * into e;
 if finishing then update public.shifts set status='COMPLETED' where id=target;end if;
 return e;
end $$;

create or replace function public.orellis_auto_clockout_overdue_visits() returns integer
language plpgsql security definer set search_path='' as $$
declare closed_count integer;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 with overdue as(
  select e.id,e.shift_id,greatest(e.clock_in_at,
   ((s.shift_date+s.end_time::time) at time zone 'America/New_York')+
   case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end) scheduled_end
  from public.evv_logs e join public.shifts s on s.id=e.shift_id
  where e.clock_in_at is not null and e.clock_out_at is null and not s.is_demo
   and now()>((s.shift_date+s.end_time::time) at time zone 'America/New_York')+
    case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end
 ),closed as(
  update public.evv_logs e set clock_out_at=o.scheduled_end,auto_clocked_out=true,revision=e.revision+1,
   progress_note=concat_ws(E'\n',nullif(e.progress_note,''),'AUTO-CLOSED AT SCHEDULED END — SUPERVISOR REVIEW REQUIRED')
  from overdue o where e.id=o.id returning o.shift_id
 )
 update public.shifts s set status='COMPLETED',approval_note='Auto-closed at scheduled end; unsigned time requires supervisor review.'
 where s.id in(select shift_id from closed);
 get diagnostics closed_count=row_count;
 return closed_count;
end $$;

revoke all on function public.orellis_admin_save_operation(text,uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text),public.orellis_admin_save_shift(uuid,jsonb,text),
 public.orellis_v2_claim_shift(uuid,boolean),public.orellis_v2_start_evv(uuid,numeric,numeric,numeric),
 public.orellis_v2_save_evv(uuid,jsonb,integer),public.orellis_auto_clockout_overdue_visits()
 from public,anon,authenticated;
grant execute on function public.orellis_admin_save_operation(text,uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text),public.orellis_admin_save_shift(uuid,jsonb,text),
 public.orellis_v2_claim_shift(uuid,boolean),public.orellis_v2_start_evv(uuid,numeric,numeric,numeric),
 public.orellis_v2_save_evv(uuid,jsonb,integer) to authenticated;
grant execute on function public.orellis_auto_clockout_overdue_visits() to service_role;
notify pgrst,'reload schema';
commit;
