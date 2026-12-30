-- Narrow repair for verified EVV clock-in. Safe after later care-plan migrations.
begin;

alter table public.shifts add column if not exists is_demo boolean not null default false;
alter table public.clients add column if not exists service_latitude numeric;
alter table public.clients add column if not exists service_longitude numeric;
alter table public.clients add column if not exists geofence_radius_m integer not null default 91;
alter table public.facilities add column if not exists service_latitude numeric;
alter table public.facilities add column if not exists service_longitude numeric;
alter table public.facilities add column if not exists geofence_radius_m integer not null default 91;
alter table public.evv_logs add column if not exists revision integer not null default 0;
alter table public.evv_logs add column if not exists clock_in_latitude numeric;
alter table public.evv_logs add column if not exists clock_in_longitude numeric;
alter table public.evv_logs add column if not exists clock_in_accuracy_m numeric;
alter table public.evv_logs add column if not exists clock_in_distance_m numeric;
create unique index if not exists orellis_one_evv_per_shift on public.evv_logs(shift_id);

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
 if now()<starts-interval '15 minutes' or now()>ends
 then raise exception 'Clock-in is allowed from 15 minutes before start through scheduled end';end if;
 if device_latitude not between -90 and 90 or device_longitude not between -180 and 180
  or device_accuracy<=0 or device_accuracy>100
 then raise exception 'A precise location fix within 100 meters is required';end if;
 if s.client_id is not null then
  select c.service_latitude,c.service_longitude,c.geofence_radius_m
  into destination_lat,destination_lng,radius from public.clients c where c.id=s.client_id;
 else
  select f.service_latitude,f.service_longitude,f.geofence_radius_m
  into destination_lat,destination_lng,radius from public.facilities f where f.id=s.facility_id;
 end if;
 if destination_lat is null or destination_lng is null or radius not between 50 and 1000
 then raise exception 'Service location coordinates and clock-in radius must be configured before clock-in';end if;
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

revoke all on function public.orellis_v2_start_evv(uuid,numeric,numeric,numeric)
 from public,anon,authenticated;
grant execute on function public.orellis_v2_start_evv(uuid,numeric,numeric,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
