-- Require the same precise service geofence used at clock-in before a staff
-- member can sign and clock out. Service-role automatic closure remains the
-- separate unsigned supervisor-review path.
begin;

alter table public.evv_logs add column if not exists clock_out_latitude numeric;
alter table public.evv_logs add column if not exists clock_out_longitude numeric;
alter table public.evv_logs add column if not exists clock_out_accuracy_m numeric;
alter table public.evv_logs add column if not exists clock_out_distance_m numeric;

create or replace function public.orellis_v2_write_evv(
 target uuid,payload jsonb,expected_revision integer,allow_finish boolean
) returns public.evv_logs language plpgsql security definer set search_path='' as $$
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
  required_tasks:=public.orellis_effective_shift_care_tasks(target);
  if jsonb_typeof(required_tasks) is distinct from 'array' or jsonb_array_length(required_tasks)=0
  then raise exception 'The assigned shift needs an active care plan before visit documentation';end if;
  if exists(select 1 from jsonb_array_elements_text(payload->'tasks') submitted where not(required_tasks?submitted))
  then raise exception 'Visit contains a task outside this shift care plan';end if;
 end if;
 if payload?'vitals' and jsonb_typeof(payload->'vitals')<>'object' then raise exception 'Vitals must be an object';end if;
 if coalesce(payload->>'signatureImage','')<>'' and left(payload->>'signatureImage',22)<>'data:image/png;base64,'
 then raise exception 'Signature must be a PNG data image';end if;
 finishing:=coalesce((payload->>'end')::numeric,0)>0;
 if finishing and not allow_finish
 then raise exception 'Clock-out requires a fresh verified location through the secure clock-out action';end if;
 meal_start:=e.meal_started_at;meal_end:=e.meal_ended_at;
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
   loop if not(payload->'tasks'?required_task) then raise exception 'Complete every task in this shift care plan';end if;end loop;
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

create or replace function public.orellis_v2_save_evv(target uuid,payload jsonb,expected_revision integer)
returns public.evv_logs language plpgsql security definer set search_path='' as $$
begin
 return public.orellis_v2_write_evv(target,payload,expected_revision,false);
end $$;

create or replace function public.orellis_v2_finish_evv(
 target uuid,payload jsonb,expected_revision integer,
 device_latitude numeric,device_longitude numeric,device_accuracy numeric
) returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;
 destination_lat numeric;destination_lng numeric;radius integer;distance numeric;
begin
 if actor is null or public.orellis_v2_role() not in('caregiver_cna','clinician_rn') or not public.orellis_mfa_satisfied()
 then raise exception 'Active clinician with MFA required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found then raise exception 'Active clinician required';end if;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
 then raise exception 'Your live confirmed assignment is required';end if;
 select * into e from public.evv_logs where shift_id=target for update;
 if e.id is null or e.clock_in_at is null then raise exception 'Clock in through verified shift start first';end if;
 if e.clock_out_at is not null then raise exception 'This visit is already complete';end if;
 if coalesce((payload->>'end')::numeric,0)<=0 then raise exception 'Signed clock-out payload required';end if;
 if device_latitude not between -90 and 90 or device_longitude not between -180 and 180
  or device_accuracy<=0 or device_accuracy>100
 then raise exception 'A precise location fix within 100 meters is required to clock out';end if;
 if s.client_id is not null then
  select c.service_latitude,c.service_longitude,c.geofence_radius_m
  into destination_lat,destination_lng,radius from public.clients c where c.id=s.client_id;
 else
  select f.service_latitude,f.service_longitude,f.geofence_radius_m
  into destination_lat,destination_lng,radius from public.facilities f where f.id=s.facility_id;
 end if;
 if destination_lat is null or destination_lng is null or radius not between 50 and 1000
 then raise exception 'Service location coordinates and clock-out radius must be configured before clock-out';end if;
 distance:=6371000*2*asin(sqrt(power(sin(radians((device_latitude-destination_lat)::double precision)/2),2)+
  cos(radians(destination_lat::double precision))*cos(radians(device_latitude::double precision))*
  power(sin(radians((device_longitude-destination_lng)::double precision)/2),2)));
 if distance>radius then raise exception 'You are outside the authorized service geofence and cannot clock out';end if;

 e:=public.orellis_v2_write_evv(target,payload,expected_revision,true);
 update public.evv_logs set
  clock_out_latitude=device_latitude,
  clock_out_longitude=device_longitude,
  clock_out_accuracy_m=device_accuracy,
  clock_out_distance_m=distance
 where id=e.id returning * into e;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'EVV_CLOCK_OUT_VERIFIED','{}'::jsonb,
  jsonb_build_object('shift_id',target,'geofence','VALID','accuracy_m',device_accuracy,'distance_m',distance));
 return e;
end $$;

revoke all on function public.orellis_v2_write_evv(uuid,jsonb,integer,boolean),
 public.orellis_v2_save_evv(uuid,jsonb,integer),
 public.orellis_v2_finish_evv(uuid,jsonb,integer,numeric,numeric,numeric)
 from public,anon,authenticated;
grant execute on function public.orellis_v2_save_evv(uuid,jsonb,integer),
 public.orellis_v2_finish_evv(uuid,jsonb,integer,numeric,numeric,numeric) to authenticated;

notify pgrst,'reload schema';
commit;
