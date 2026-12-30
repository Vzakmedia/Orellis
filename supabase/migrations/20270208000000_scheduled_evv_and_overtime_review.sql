-- Supabase Cron (pg_cron) must be enabled. Test on staging before applying:
-- enabling this job will close eligible overdue open visits on its next run.
begin;

create table if not exists public.orellis_shift_overtime(
 shift_id uuid primary key references public.shifts(id),
 staff_id uuid not null references public.profiles(id),
 posted_end timestamptz not null,
 minutes integer not null check(minutes between 1 and 240),
 reason text not null check(length(reason) between 5 and 300),
 status text not null default 'PENDING' check(status in ('PENDING','APPROVED','DENIED')),
 requested_at timestamptz not null default now(),
 reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz
);
alter table public.orellis_shift_overtime enable row level security;
revoke all on table public.orellis_shift_overtime from public,anon,authenticated;

alter table public.evv_logs
 add column if not exists auto_payable_seconds numeric check(auto_payable_seconds between 0 and 86400),
 add column if not exists auto_meal_minutes integer check(auto_meal_minutes between 0 and 1440);

-- Move the overnight date in local calendar time before converting to UTC.
create or replace function public.orellis_posted_evv_end(s public.shifts)
returns timestamptz language sql stable set search_path='' as $$
 select ((s.shift_date+case when s.end_time::time<=s.start_time::time then 1 else 0 end)
  +s.end_time::time) at time zone 'America/New_York'
$$;

create or replace function public.orellis_can_review_shift_overtime(s public.shifts)
returns boolean language sql stable security definer set search_path='' as $$
 select public.orellis_mfa_satisfied() is true and (
  public.orellis_has_admin_permission('operations.manage') is true or
  (s.facility_id is not null and public.orellis_v2_role()='facility_don'
   and public.orellis_v2_facility(s.facility_id) is true))
$$;

create or replace function public.orellis_request_shift_overtime(target uuid, extra_minutes integer, explanation text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts; actor uuid:=public.orellis_v2_me();
begin
 select * into s from public.shifts where id=target for update;
 if actor is null or public.orellis_mfa_satisfied() is not true or
    coalesce(public.orellis_v2_role(),'') not in ('caregiver_cna','clinician_rn') or
    s.id is null or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
    or now()>=public.orellis_posted_evv_end(s)
    or not exists(select 1 from public.evv_logs e where e.shift_id=target and e.clock_in_at is not null and e.clock_out_at is null) then
  raise exception 'Only the active assigned staff member can request overtime before the posted end' using errcode='42501';
 end if;
 if extra_minutes is null or extra_minutes not between 1 and 240 or length(trim(coalesce(explanation,''))) not between 5 and 300 then
  raise exception 'Enter 1 to 240 minutes and a short reason' using errcode='22023';
 end if;
 insert into public.orellis_shift_overtime(shift_id,staff_id,posted_end,minutes,reason)
 values(target,actor,public.orellis_posted_evv_end(s),extra_minutes,trim(explanation))
 on conflict(shift_id) do nothing;
 if not found then raise exception 'An overtime request already exists for this shift'; end if;
end $$;

create or replace function public.orellis_review_shift_overtime(target uuid, approve boolean)
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts; actor uuid:=public.orellis_v2_me();
begin
 select * into s from public.shifts where id=target for update;
 if actor is null or s.id is null or s.is_demo or public.orellis_can_review_shift_overtime(s) is not true or approve is null then
  raise exception 'Authorized supervisor verification required' using errcode='42501';
 end if;
 if approve and (s.status<>'CONFIRMED' or now()>=public.orellis_posted_evv_end(s) or
    not exists(select 1 from public.evv_logs e where e.shift_id=target and e.clock_in_at is not null and e.clock_out_at is null)) then
  raise exception 'This shift has closed or passed its posted end. Refer any actual extra time for manual review.';
 end if;
 update public.orellis_shift_overtime set status=case when approve then 'APPROVED' else 'DENIED' end,
  reviewed_at=now(),reviewed_by=actor where shift_id=target and status='PENDING'
  and staff_id=s.assigned_staff_id and posted_end=public.orellis_posted_evv_end(s);
 if not found then raise exception 'No current pending overtime request for this assignment'; end if;
end $$;

create or replace function public.orellis_shift_overtime_workspace(target uuid default null, facility uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by requested_at desc),'[]'::jsonb) from (
  select o.shift_id,o.minutes,o.reason,o.status,o.posted_end,o.requested_at,s.shift_date,
   s.unit_or_care_type as unit,p.full_name as staff_name
  from public.orellis_shift_overtime o join public.shifts s on s.id=o.shift_id
  join public.profiles p on p.id=o.staff_id
  where auth.uid() is not null and public.orellis_mfa_satisfied() is true and not s.is_demo
   and (target is null or target=s.id) and (facility is null or facility=s.facility_id)
   and (target is not null and o.staff_id=public.orellis_v2_me() or public.orellis_can_review_shift_overtime(s) is true)
  order by o.requested_at desc limit 50
 ) q
$$;

-- Preserve clock-in evidence. For a system clock-out, use only the overlap with
-- the posted/approved window, minus a documented unpaid meal inside that window.
create or replace function public.orellis_auto_evv_seconds(s public.shifts,e public.evv_logs,stop_at timestamptz)
returns numeric language sql stable set search_path='' as $$
 select greatest(0,least(86400,extract(epoch from(stop_at-window_start))-
  case when e.meal_started_at is null then greatest(0,coalesce(e.meal_break_minutes,0))*60
   when e.meal_ended_at is not null then greatest(0,extract(epoch from(
    least(stop_at,e.meal_ended_at)-greatest(window_start,e.meal_started_at))))
   else 0 end))
 from (select greatest(e.clock_in_at,(s.shift_date+s.start_time::time) at time zone 'America/New_York') as window_start) bounds
$$;

create or replace function public.orellis_timecard_seconds(s public.shifts,e public.evv_logs)
returns numeric language sql stable set search_path='' as $$
 select case when e.auto_clocked_out then coalesce(e.auto_payable_seconds,
   public.orellis_auto_evv_seconds(s,e,least(e.clock_out_at,public.orellis_posted_evv_end(s))))
  else extract(epoch from(e.clock_out_at-e.clock_in_at))-coalesce(e.meal_break_minutes,0)*60 end
$$;

-- Owner-only worker. It locks shifts first, the same order as manual EVV,
-- overtime review, and financial approval. Never fabricate a sign-off or GPS.
create or replace function public.orellis_run_scheduled_evv_clockout() returns integer
language plpgsql security definer set search_path='' as $$
declare r record; closed_count integer:=0;
begin
 for r in
  select s.id as shift_id,e.id as log_id,
   greatest(e.clock_in_at,bounds.cutoff) as close_at,
   public.orellis_auto_evv_seconds(s,e,bounds.cutoff) as payable,
   greatest(0,least(86400,extract(epoch from(bounds.cutoff-
    greatest(e.clock_in_at,(s.shift_date+s.start_time::time) at time zone 'America/New_York'))))) as window_seconds,
   coalesce(o.minutes,0) as overtime,
   e.meal_started_at is not null and e.meal_ended_at is null as open_meal
  from public.shifts s join public.evv_logs e on e.shift_id=s.id
  left join public.orellis_shift_overtime o on o.shift_id=s.id and o.status='APPROVED'
   and o.staff_id=s.assigned_staff_id and o.posted_end=public.orellis_posted_evv_end(s) and o.reviewed_at<o.posted_end
  cross join lateral (select public.orellis_posted_evv_end(s)+make_interval(mins=>coalesce(o.minutes,0)) cutoff) bounds
  where s.status='CONFIRMED' and not s.is_demo and (s.facility_id is not null or s.client_id is not null)
   and e.clock_in_at is not null and e.clock_out_at is null and bounds.cutoff<=now()
  order by bounds.cutoff,s.id limit 100 for update of s skip locked
 loop
  update public.evv_logs set clock_out_at=r.close_at,auto_clocked_out=true,auto_payable_seconds=r.payable,
   auto_meal_minutes=floor(greatest(0,r.window_seconds-r.payable)/60)::integer,
   revision=coalesce(revision,0)+1,
   progress_note=concat_ws(E'\n',nullif(progress_note,''),
    'System clock-out — unsigned; departure location not verified; supervisor review required.',
    case when r.open_meal then 'An open meal break was not deducted automatically. Review before approval.' end)
  where id=r.log_id and clock_out_at is null;
  if found then
   update public.shifts set status='COMPLETED',
    approval_note=case when r.overtime>0 then 'System clock-out at the approved extended end; review required.'
     else 'System clock-out at posted end; review required.' end
   where id=r.shift_id;
   closed_count:=closed_count+1;
  end if;
 end loop;
 return closed_count;
end $$;

create or replace function public.orellis_auto_clockout_overdue_visits() returns integer
language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Service role required' using errcode='42501'; end if;
 return public.orellis_run_scheduled_evv_clockout();
end $$;

create or replace function public.orellis_payroll_sources(first_day date,last_day date) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select payload||jsonb_build_object('version',md5(payload::text)) from (
  select jsonb_build_object(
   'shift_id',s.id,'staff_id',p.id,'staff_name',p.full_name,'service_date',s.shift_date,'role',s.role_required,
   'clock_in_utc',to_char((case when e.auto_clocked_out then
     greatest(e.clock_in_at,(s.shift_date+s.start_time::time) at time zone 'America/New_York') else e.clock_in_at end)
    at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'clock_out_utc',to_char((case when e.auto_clocked_out and e.auto_payable_seconds is null then
     least(e.clock_out_at,public.orellis_posted_evv_end(s)) else e.clock_out_at end)
    at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'unpaid_meal_minutes',coalesce(e.auto_meal_minutes,e.meal_break_minutes,0),
   'paid_seconds',round(hours.seconds,6),'payable_hours',round(hours.seconds/3600,6),
   'reference_hourly_pay_rate_usd',round(s.pay_rate::numeric,2),'approved_at',s.approved_at,'approved_by',s.approved_by
  ) as payload
  from public.shifts s join public.evv_logs e on e.shift_id=s.id
  join public.profiles p on p.id=s.assigned_staff_id
  cross join lateral (select public.orellis_timecard_seconds(s,e) as seconds) hours
  where s.shift_date between first_day and last_day and not s.is_demo
   and s.status='APPROVED' and s.approved_at is not null and s.approved_by is not null
   and (e.auto_clocked_out or (e.signed_at is not null and length(trim(coalesce(e.signer_name,'')))>0))
   and length(trim(coalesce(p.full_name,'')))>0 and e.clock_out_at>e.clock_in_at
   and hours.seconds>0 and hours.seconds<=86400 and coalesce(e.meal_break_minutes,0)>=0
   and (e.auto_clocked_out or e.clock_out_at-e.clock_in_at<=interval '24 hours')
   and s.pay_rate>0 and s.pay_rate<=9999
   and not exists(select 1 from public.payroll_export_shifts x where x.shift_id=s.id)
 ) q
$$;

create or replace function public.orellis_billing_sources()
returns table(id uuid,target_kind text,target_id uuid,target_name text,payer_name text,payer_email text,
 service_date date,shift_status text,billable_seconds numeric,rate_cents bigint,amount_cents bigint)
language sql stable security definer set search_path='' as $$
 select s.id,case when s.client_id is not null then 'client' else 'facility' end,
 coalesce(s.client_id,s.facility_id),coalesce(c.client_name,f.facility_name),p.full_name,p.email,s.shift_date,s.status,
 round(hours.seconds,3),round(s.bill_rate*100)::bigint,
 round(round(hours.seconds,3)/3600*round(s.bill_rate*100))::bigint
 from public.shifts s join public.evv_logs e on e.shift_id=s.id
 left join public.clients c on c.id=s.client_id left join public.facilities f on f.id=s.facility_id
 left join public.profiles p on p.id=coalesce(c.guardian_id,f.don_user_id)
 cross join lateral (select public.orellis_timecard_seconds(s,e) as seconds) hours
 where s.status in ('COMPLETED','APPROVED') and not s.is_demo
 and (e.auto_clocked_out or (e.signed_at is not null and length(trim(coalesce(e.signer_name,'')))>0))
 and (s.status='COMPLETED' or (s.approved_at is not null and s.approved_by is not null))
 and e.clock_out_at>e.clock_in_at and (e.auto_clocked_out or e.clock_out_at-e.clock_in_at<=interval '24 hours')
 and coalesce(e.meal_break_minutes,0)>=0 and hours.seconds>0 and hours.seconds<=86400
 and s.bill_rate>0 and s.bill_rate<=9999 and ((s.client_id is null)<>(s.facility_id is null))
 and not exists(select 1 from public.service_invoice_lines l where l.shift_id=s.id and l.released_at is null)
$$;

create or replace function public.orellis_v2_approve_shift(target uuid,review_note text default '')
returns void language plpgsql security definer set search_path='' as $$
declare s public.shifts; e public.evv_logs;
begin
 select * into s from public.shifts where id=target for update;
 if s.id is null or s.is_demo or public.orellis_v2_role() is distinct from 'facility_don'
    or public.orellis_v2_facility(s.facility_id) is not true or public.orellis_mfa_satisfied() is not true
    or s.status<>'COMPLETED' then
  raise exception 'A completed facility timecard and verified facility supervisor are required' using errcode='42501';
 end if;
 select * into e from public.evv_logs where shift_id=target and clock_out_at is not null for update;
 if e.id is null or not(e.auto_clocked_out or e.signed_at is not null)
    or (e.auto_clocked_out and public.orellis_timecard_seconds(s,e)<=0) then
  raise exception 'No eligible reviewed hours. Refer disputed or missing time to the agency.';
 end if;
 if length(coalesce(review_note,''))>500 then raise exception 'Note too long'; end if;
 update public.shifts set status='APPROVED',approved_at=now(),approved_by=public.orellis_v2_me(),
  approval_note=concat_ws(E'\n',case when e.auto_clocked_out then
   'Supervisor approved the eligible system-closed time. No clinician signature or departure location was added.' end,
   nullif(trim(coalesce(review_note,'')),'')) where id=target;
end $$;

create or replace function public.orellis_billing_approve_shift(target uuid)
returns void language plpgsql security definer set search_path='' as $$
declare system_closed boolean;
begin
 if public.orellis_billing_writer() is not true then raise exception 'Administrator MFA verification required'; end if;
 perform 1 from public.shifts where id=target for update;
 select auto_clocked_out into system_closed from public.evv_logs where shift_id=target for update;
 if not exists(select 1 from public.orellis_billing_sources() where id=target and shift_status='COMPLETED') then
  raise exception 'A completed, unreserved timecard with valid hours and rate is required';
 end if;
 update public.shifts set status='APPROVED',approved_at=now(),approved_by=public.orellis_v2_me(),
  approval_note=case when system_closed then 'Administrator reviewed eligible system-closed time for billing. No clinician signature or departure location was added.'
   else 'Administrator reviewed timecard for billing' end where id=target;
 insert into public.service_billing_audit(actor,shift_id,action) values(auth.uid(),target,'timecard_approved_for_billing');
end $$;

revoke all on function public.orellis_posted_evv_end(public.shifts),public.orellis_can_review_shift_overtime(public.shifts),
 public.orellis_auto_evv_seconds(public.shifts,public.evv_logs,timestamptz),
 public.orellis_timecard_seconds(public.shifts,public.evv_logs),
 public.orellis_run_scheduled_evv_clockout(),public.orellis_auto_clockout_overdue_visits(),
 public.orellis_payroll_sources(date,date),public.orellis_billing_sources(),
 public.orellis_request_shift_overtime(uuid,integer,text),public.orellis_review_shift_overtime(uuid,boolean),
 public.orellis_shift_overtime_workspace(uuid,uuid) from public,anon,authenticated;
revoke all on function public.orellis_run_scheduled_evv_clockout() from service_role;
grant execute on function public.orellis_auto_clockout_overdue_visits() to service_role;
grant execute on function public.orellis_request_shift_overtime(uuid,integer,text),public.orellis_review_shift_overtime(uuid,boolean),
 public.orellis_shift_overtime_workspace(uuid,uuid) to authenticated;

create extension if not exists pg_cron;
select cron.schedule('orellis-scheduled-evv-clockout','* * * * *','select public.orellis_run_scheduled_evv_clockout()');
notify pgrst,'reload schema';
commit;
