-- Apply after 20270208000000 in isolated staging first. No backfill, cron
-- changes, export rewrites, or provider activity.
begin;

create table public.orellis_evv_time_reports (
 shift_id uuid primary key references public.shifts(id),
 staff_id uuid not null references public.profiles(id),
 explanation text not null check(length(explanation) between 5 and 500),
 reported_at timestamptz not null default now()
);
alter table public.orellis_evv_time_reports enable row level security;
revoke all on table public.orellis_evv_time_reports from public,anon,authenticated;

-- Measure the approval deadline after acquiring the shift lock. A transaction
-- that waited across the deadline must not authorize overtime.
create or replace function public.orellis_review_shift_overtime(target uuid, approve boolean)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts; actor uuid:=public.orellis_v2_me(); decision_time timestamptz; cutoff timestamptz;
begin
 select * into s from public.shifts where id=target for update;
 if actor is null or s.id is null or s.is_demo or public.orellis_can_review_shift_overtime(s) is not true or approve is null then
  raise exception 'Authorized supervisor verification required' using errcode='42501';
 end if;
 cutoff:=public.orellis_posted_evv_end(s);
 decision_time:=clock_timestamp();
 if approve and (s.status<>'CONFIRMED' or cutoff is null or decision_time>=cutoff or
    not exists(select 1 from public.evv_logs e where e.shift_id=target and e.clock_in_at is not null and e.clock_out_at is null)) then
  raise exception 'This shift has closed or passed its posted end. Refer any actual extra time for manual review.';
 end if;
 update public.orellis_shift_overtime set status=case when approve then 'APPROVED' else 'DENIED' end,
  reviewed_at=decision_time,reviewed_by=actor where shift_id=target and status='PENDING'
  and staff_id=s.assigned_staff_id and posted_end=cutoff
  and (not approve or requested_at<=decision_time);
 if not found then raise exception 'No current pending overtime request for this assignment'; end if;
end $$;

create or replace function public.orellis_timecard_financial_window(s public.shifts,e public.evv_logs)
returns table(eligible_start timestamptz,eligible_end timestamptz,meal_minutes integer,paid_seconds numeric)
language sql stable set search_path='' as $$
 with posted as (
  select public.orellis_posted_evv_end(s) as cutoff
 ), bounds as (
  select case when e.auto_clocked_out
    then greatest(e.clock_in_at,(s.shift_date+s.start_time::time) at time zone 'America/New_York')
    else e.clock_in_at end as start_at,
   case when e.auto_clocked_out and e.auto_payable_seconds is not null then e.clock_out_at
    when e.auto_clocked_out then least(e.clock_out_at,posted.cutoff)
    else least(e.clock_out_at,posted.cutoff+make_interval(mins=>coalesce((
     select o.minutes from public.orellis_shift_overtime o
     where o.shift_id=s.id and o.staff_id=s.assigned_staff_id
      and o.posted_end=posted.cutoff and o.status='APPROVED' and o.reviewed_by is not null
      and o.requested_at<=o.reviewed_at and o.reviewed_at<posted.cutoff
    ),0))) end as stop_at
  from posted
  where posted.cutoff is not null and e.clock_in_at is not null and e.clock_out_at is not null
 ), measured as (
  select start_at,stop_at,
   case when e.meal_started_at is not null and e.meal_ended_at is not null then
    floor(greatest(0,extract(epoch from(least(stop_at,e.meal_ended_at)-greatest(start_at,e.meal_started_at))))/60)::integer
    when e.meal_started_at is null then greatest(0,coalesce(e.meal_break_minutes,0))
    else 0 end as in_window_meal
  from bounds
 )
 select start_at,stop_at,
  case when e.auto_clocked_out and e.auto_payable_seconds is not null
    then coalesce(e.auto_meal_minutes,e.meal_break_minutes,0) else in_window_meal end,
  case when e.auto_clocked_out then coalesce(e.auto_payable_seconds,public.orellis_auto_evv_seconds(s,e,stop_at))
   else greatest(0,extract(epoch from(stop_at-start_at))-in_window_meal*60.0) end
 from measured
$$;

-- Existing billing candidates already call this helper. Keep their interface and
-- keep approval, duplicate reservation, and eligibility checks in the callers.
create or replace function public.orellis_timecard_seconds(s public.shifts,e public.evv_logs)
returns numeric language sql stable set search_path='' as $$
 select w.paid_seconds from public.orellis_timecard_financial_window(s,e) w
$$;

-- Keep the existing snapshot shape and version checks. The CSV now exports
-- financial interval endpoints; the original clinical clock events stay intact.
create or replace function public.orellis_payroll_sources(first_day date,last_day date) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select payload||jsonb_build_object('version',md5(payload::text)) from (
  select jsonb_build_object(
   'shift_id',s.id,'staff_id',p.id,'staff_name',p.full_name,'service_date',s.shift_date,'role',s.role_required,
   'clock_in_utc',to_char(w.eligible_start at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'clock_out_utc',to_char(w.eligible_end at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'unpaid_meal_minutes',w.meal_minutes,
   'paid_seconds',round(w.paid_seconds,6),'payable_hours',round(w.paid_seconds/3600,6),
   'reference_hourly_pay_rate_usd',round(s.pay_rate::numeric,2),'approved_at',s.approved_at,'approved_by',s.approved_by
  ) as payload
  from public.shifts s join public.evv_logs e on e.shift_id=s.id
  join public.profiles p on p.id=s.assigned_staff_id
  cross join lateral public.orellis_timecard_financial_window(s,e) w
  where s.shift_date between first_day and last_day and not s.is_demo
   and s.status='APPROVED' and s.approved_at is not null and s.approved_by is not null
   and (e.auto_clocked_out or (e.signed_at is not null and length(trim(coalesce(e.signer_name,'')))>0))
   and length(trim(coalesce(p.full_name,'')))>0 and e.clock_out_at>e.clock_in_at
   and w.eligible_end>w.eligible_start and w.paid_seconds>0 and w.paid_seconds<=86400
   and coalesce(e.meal_break_minutes,0)>=0
   and (e.auto_clocked_out or e.clock_out_at-e.clock_in_at<=interval '24 hours')
   and s.pay_rate>0 and s.pay_rate<=9999
   and not exists(select 1 from public.payroll_export_shifts x where x.shift_id=s.id)
 ) q
$$;

create or replace function public.orellis_v2_finish_evv(
 target uuid,payload jsonb,expected_revision integer,
 device_latitude numeric,device_longitude numeric,device_accuracy numeric
) returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;
 destination_lat numeric;destination_lng numeric;radius integer;distance numeric;arc double precision;
begin
 if actor is null or coalesce(public.orellis_v2_role(),'') not in('caregiver_cna','clinician_rn')
    or public.orellis_mfa_satisfied() is not true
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
 if (device_latitude between -90 and 90) is not true
    or (device_longitude between -180 and 180) is not true
    or (device_accuracy>0 and device_accuracy<=100) is not true
 then raise exception 'A precise location fix within 100 meters is required to clock out';end if;

 if s.client_id is not null then
  select c.service_latitude,c.service_longitude,c.geofence_radius_m
   into destination_lat,destination_lng,radius from public.clients c where c.id=s.client_id;
 else
  select f.service_latitude,f.service_longitude,f.geofence_radius_m
   into destination_lat,destination_lng,radius from public.facilities f where f.id=s.facility_id;
 end if;
 if (destination_lat between -90 and 90) is not true
    or (destination_lng between -180 and 180) is not true
    or (radius between 50 and 1000) is not true
 then raise exception 'Service location coordinates and clock-out radius must be configured before clock-out';end if;
 arc:=power(sin(radians((device_latitude-destination_lat)::double precision)/2),2)+
  cos(radians(destination_lat::double precision))*cos(radians(device_latitude::double precision))*
  power(sin(radians((device_longitude-destination_lng)::double precision)/2),2);
 distance:=6371000*2*asin(sqrt(least(1.0,greatest(0.0,arc))));
 if (distance<=radius) is not true then raise exception 'You are outside the authorized service geofence and cannot clock out';end if;

 e:=public.orellis_v2_write_evv(target,payload,expected_revision,true);
 update public.evv_logs set
  clock_out_latitude=device_latitude,clock_out_longitude=device_longitude,
  clock_out_accuracy_m=device_accuracy,clock_out_distance_m=distance
 where id=e.id returning * into e;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'EVV_CLOCK_OUT_VERIFIED','{}'::jsonb,
  jsonb_build_object('shift_id',target,'geofence','VALID','accuracy_m',device_accuracy,'distance_m',distance));
 return e;
end $$;

create function public.orellis_report_evv_time(target uuid, explanation text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); s public.shifts;
begin
 if actor is null or coalesce(public.orellis_v2_role(),'') not in ('caregiver_cna','clinician_rn')
    or public.orellis_mfa_satisfied() is not true then
  raise exception 'Active clinician with MFA required' using errcode='42501';
 end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found then raise exception 'Active clinician required' using errcode='42501'; end if;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor
    or s.status not in ('COMPLETED','APPROVED')
    or not exists(select 1 from public.evv_logs e where e.shift_id=target and e.clock_out_at is not null) then
  raise exception 'Your completed live assignment is required' using errcode='42501';
 end if;
 if length(trim(coalesce(explanation,''))) not between 5 and 500 then
  raise exception 'Enter 5 to 500 characters about the time or break discrepancy' using errcode='22023';
 end if;
 insert into public.orellis_evv_time_reports(shift_id,staff_id,explanation)
 values(target,actor,trim(explanation)) on conflict(shift_id) do nothing;
 if not found then raise exception 'A report is already on file for this shift; contact the agency to add details'; end if;
end $$;

create function public.orellis_evv_time_review(first_day date,last_day date)
returns table(shift_id uuid,service_date date,shift_status text,recorded_end timestamptz,
 eligible_end timestamptz,recorded_meal integer,eligible_meal integer,
 system_closed boolean,time_outside_window boolean,break_discrepancy boolean,staff_report text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.orellis_billing_writer() is not true then
  raise exception 'Administrator MFA verification required' using errcode='42501';
 end if;
 if first_day is null or last_day is null or last_day-first_day not between 0 and 30 then
  raise exception 'Choose a review period of up to 31 days' using errcode='22023';
 end if;
 return query
 select s.id,s.shift_date,s.status::text,e.clock_out_at,w.eligible_end,
  coalesce(e.meal_break_minutes,0),w.meal_minutes,e.auto_clocked_out,
  flags.extra,flags.meal,r.explanation
 from public.shifts s join public.evv_logs e on e.shift_id=s.id
 left join public.orellis_evv_time_reports r on r.shift_id=s.id
 left join lateral public.orellis_timecard_financial_window(s,e) w on true
 cross join lateral (select
  (e.auto_clocked_out is not true and (w.eligible_end is null or e.clock_out_at>w.eligible_end)) as extra,
  ((e.auto_clocked_out is not true and coalesce(e.meal_break_minutes,0) is distinct from w.meal_minutes)
   or (e.meal_started_at is null)<>(e.meal_ended_at is null)
   or (e.meal_ended_at<e.meal_started_at) is true) as meal) flags
 where not s.is_demo and s.status in ('COMPLETED','APPROVED')
  and s.shift_date between first_day and last_day and e.clock_out_at is not null
  and (flags.extra or flags.meal or r.shift_id is not null)
 order by s.shift_date desc,s.id limit 251;
end $$;

revoke all on function public.orellis_timecard_financial_window(public.shifts,public.evv_logs),
 public.orellis_timecard_seconds(public.shifts,public.evv_logs),public.orellis_payroll_sources(date,date)
 from public,anon,authenticated;
-- Only the save and verified finish wrappers should call the writer.
revoke all on function public.orellis_v2_write_evv(uuid,jsonb,integer,boolean),
 public.orellis_v2_finish_evv(uuid,jsonb,integer,numeric,numeric,numeric),
 public.orellis_report_evv_time(uuid,text),public.orellis_evv_time_review(date,date) from public,anon,authenticated;
grant execute on function public.orellis_v2_finish_evv(uuid,jsonb,integer,numeric,numeric,numeric),
 public.orellis_report_evv_time(uuid,text),public.orellis_evv_time_review(date,date) to authenticated;
notify pgrst,'reload schema';
commit;
