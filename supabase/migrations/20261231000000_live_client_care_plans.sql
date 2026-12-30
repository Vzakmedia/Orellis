-- Versioned client intake and live care plans for assigned home-care visits.
begin;

alter table public.clients add column if not exists state text not null default 'MD';
alter table public.clients add column if not exists postal_code text not null default '';
alter table public.clients add column if not exists service_latitude numeric;
alter table public.clients add column if not exists service_longitude numeric;
alter table public.clients add column if not exists geofence_radius_m integer not null default 91;
alter table public.clients add column if not exists care_plan_summary text not null default '';
alter table public.clients add column if not exists care_plan_tasks jsonb not null default '[]'::jsonb;

alter table public.clients drop constraint if exists clients_service_coordinates_check;
alter table public.clients add constraint clients_service_coordinates_check check(
 (service_latitude is null and service_longitude is null)
 or (service_latitude between -90 and 90 and service_longitude between -180 and 180)
);
alter table public.clients drop constraint if exists clients_geofence_radius_check;
alter table public.clients add constraint clients_geofence_radius_check check(geofence_radius_m between 50 and 1000);
alter table public.clients drop constraint if exists clients_care_plan_tasks_check;
alter table public.clients add constraint clients_care_plan_tasks_check check(
 jsonb_typeof(care_plan_tasks)='array' and jsonb_array_length(care_plan_tasks)<=30
);

create or replace function public.orellis_admin_save_client_v2(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_client_id uuid:=coalesce(target,gen_random_uuid());old_data jsonb:='{}'::jsonb;new_data jsonb;
 recipient_profile uuid;guardian uuid;rn_id uuid;rn public.profiles;tasks jsonb;task_count integer;unique_count integer;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 -- Older deployed service-location functions included this Google display label.
 -- It is never stored and must not make an otherwise current client payload fail.
 payload:=payload-'formattedAddress';
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_name','guardian_id','address','city','state','postal_code','service_tier','payer_type','hourly_bill_rate',
   'supervising_rn_id','next_rn_supervisory_visit','home_safety_passed','archived','care_recipient_profile_id',
   'service_latitude','service_longitude','geofence_radius_m','care_plan_summary','care_plan_tasks'))
 then raise exception 'Unsupported client field';end if;
 if target is not null then
  select to_jsonb(c) into old_data from public.clients c where c.id=target for update;
  if old_data is null then raise exception 'Client record not found';end if;
  if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.';end if;
 end if;
 if length(trim(coalesce(payload->>'client_name',''))) not between 2 and 100
  or length(trim(coalesce(payload->>'address',''))) not between 5 and 300
  or length(trim(coalesce(payload->>'city',''))) not between 2 and 100
  or upper(trim(coalesce(payload->>'state','')))<>'MD'
  or trim(coalesce(payload->>'postal_code',''))!~'^[0-9]{5}(-[0-9]{4})?$'
  or coalesce((payload->>'hourly_bill_rate')::numeric,-1)<0
 then raise exception 'Complete client name, verified Maryland address, and valid rate are required';end if;
 if not exists(select 1 from public.orellis_service_tiers where code=payload->>'service_tier' and active)
  or not exists(select 1 from public.orellis_payer_types where code=payload->>'payer_type' and active)
 then raise exception 'Choose an active service tier and payer type';end if;
 recipient_profile:=nullif(payload->>'care_recipient_profile_id','')::uuid;
 guardian:=nullif(payload->>'guardian_id','')::uuid;
 if recipient_profile is not null and not exists(select 1 from public.profiles where id=recipient_profile and role='family' and access_status='ACTIVE')
 then raise exception 'Care-recipient login must be an active client and family account';end if;
 if guardian is not null and not exists(select 1 from public.profiles where id=guardian and role='family' and access_status='ACTIVE')
 then raise exception 'Responsible family member must have an active family account';end if;
 rn_id:=nullif(payload->>'supervising_rn_id','')::uuid;
 select * into rn from public.profiles where id=rn_id and role='clinician_rn' and access_status='ACTIVE';
 if rn.id is null then raise exception 'Choose an active supervising RN';end if;
 tasks:=payload->'care_plan_tasks';
 if jsonb_typeof(tasks) is distinct from 'array' then raise exception 'Care plan tasks must be a list';end if;
 if exists(select 1 from jsonb_array_elements(tasks) item where jsonb_typeof(item)<>'string')
 then raise exception 'Every care plan task must be text';end if;
 select count(*),count(distinct lower(trim(value))) into task_count,unique_count from jsonb_array_elements_text(tasks);
 if not coalesce((payload->>'archived')::boolean,false) and (task_count<1 or task_count>30)
 then raise exception 'Active clients require 1 to 30 care plan tasks';end if;
 if task_count<>unique_count or exists(select 1 from jsonb_array_elements_text(tasks) value where length(trim(value)) not between 2 and 200)
 then raise exception 'Care plan tasks must be unique and between 2 and 200 characters';end if;
 if length(coalesce(payload->>'care_plan_summary',''))>5000 then raise exception 'Care plan summary is too long';end if;
 if nullif(payload->>'service_latitude','')::numeric not between -90 and 90
  or nullif(payload->>'service_longitude','')::numeric not between -180 and 180
 then raise exception 'Verified service coordinates are required';end if;
 if target is null then
  insert into public.clients(id,client_name,guardian_id,address,city,state,postal_code,service_tier,payer_type,
   hourly_bill_rate,supervising_rn_name,supervising_rn_id,next_rn_supervisory_visit,home_safety_passed,archived,
   care_recipient_profile_id,service_latitude,service_longitude,geofence_radius_m,care_plan_summary,care_plan_tasks)
  values(saved_client_id,trim(payload->>'client_name'),guardian,trim(payload->>'address'),trim(payload->>'city'),'MD',
   trim(payload->>'postal_code'),payload->>'service_tier',payload->>'payer_type',(payload->>'hourly_bill_rate')::numeric,
   rn.full_name,rn.id,nullif(payload->>'next_rn_supervisory_visit','')::date,
   coalesce((payload->>'home_safety_passed')::boolean,false),coalesce((payload->>'archived')::boolean,false),
   recipient_profile,(payload->>'service_latitude')::numeric,(payload->>'service_longitude')::numeric,91,
   trim(coalesce(payload->>'care_plan_summary','')),tasks);
 else
  if coalesce((payload->>'archived')::boolean,false) and exists(
   select 1 from public.shifts s where s.client_id=target and s.status in('OPEN','CONFIRMED')
  ) then raise exception 'Cancel or complete open/confirmed shifts before archiving';end if;
  update public.clients set client_name=trim(payload->>'client_name'),guardian_id=guardian,address=trim(payload->>'address'),
   city=trim(payload->>'city'),state='MD',postal_code=trim(payload->>'postal_code'),service_tier=payload->>'service_tier',
   payer_type=payload->>'payer_type',hourly_bill_rate=(payload->>'hourly_bill_rate')::numeric,
   supervising_rn_name=rn.full_name,supervising_rn_id=rn.id,
   next_rn_supervisory_visit=nullif(payload->>'next_rn_supervisory_visit','')::date,
   home_safety_passed=coalesce((payload->>'home_safety_passed')::boolean,false),
   archived=coalesce((payload->>'archived')::boolean,false),care_recipient_profile_id=recipient_profile,
   service_latitude=(payload->>'service_latitude')::numeric,service_longitude=(payload->>'service_longitude')::numeric,
   geofence_radius_m=91,care_plan_summary=trim(coalesce(payload->>'care_plan_summary','')),care_plan_tasks=tasks
  where id=target;
 end if;
 select to_jsonb(c) into new_data from public.clients c where c.id=saved_client_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),saved_client_id,case when target is null then 'CLIENT_CREATED_V2' else 'CLIENT_UPDATED_V2' end,old_data,new_data);
 return saved_client_id;
end $$;

create or replace function public.orellis_v2_save_evv(target uuid,payload jsonb,expected_revision integer)
returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;finishing boolean;
 meal_start timestamptz;meal_end timestamptz;meal integer;required_tasks jsonb:='[]'::jsonb;required_task text;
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
 if exists(select 1 from jsonb_array_elements(payload->'tasks') t where jsonb_typeof(t)<>'string')
 then raise exception 'Task names must be text';end if;
 if public.orellis_v2_role()='caregiver_cna' then
  select c.care_plan_tasks into required_tasks from public.clients c where c.id=s.client_id;
  if jsonb_typeof(required_tasks) is distinct from 'array' or jsonb_array_length(required_tasks)=0
  then raise exception 'The assigned client needs an active care plan before visit documentation';end if;
  if exists(select 1 from jsonb_array_elements_text(payload->'tasks') submitted where not(required_tasks?submitted))
  then raise exception 'Visit contains a task outside the assigned care plan';end if;
 end if;
 if payload?'vitals' and jsonb_typeof(payload->'vitals')<>'object' then raise exception 'Vitals must be an object';end if;
 if coalesce(payload->>'signatureImage','')<>'' and left(payload->>'signatureImage',22)<>'data:image/png;base64,'
 then raise exception 'Signature must be a PNG data image';end if;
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
   for required_task in select value from jsonb_array_elements_text(required_tasks)
   loop if not(payload->'tasks'?required_task) then raise exception 'Complete every task in the assigned care plan';end if;end loop;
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

-- Compatibility entry point for an older deployed service-location function.
-- Keep authorization and validation centralized in the current versioned RPC.
create or replace function public.orellis_admin_save_client(target uuid,payload jsonb,expected_version text)
returns uuid language sql security definer set search_path='' as $$
 select public.orellis_admin_save_client_v2(target,payload-'formattedAddress',expected_version)
$$;

revoke all on function public.orellis_admin_save_client_v2(uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text),
 public.orellis_v2_save_evv(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_client_v2(uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text),
 public.orellis_v2_save_evv(uuid,jsonb,integer) to authenticated;
notify pgrst,'reload schema';
commit;
