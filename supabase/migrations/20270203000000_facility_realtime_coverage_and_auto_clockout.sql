-- Explicit end-of-shift enforcement for both facility and private-home assignments.
-- Location is required for staff clock-in/out actions, but the service scheduler
-- closes any still-open EVV log at scheduled end regardless of current device location.
begin;

create or replace function public.orellis_auto_clockout_overdue_visits() returns integer
language plpgsql security definer set search_path='' as $$
declare closed_count integer;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 with overdue as(
  select e.id,e.shift_id,greatest(e.clock_in_at,
   ((s.shift_date+s.end_time::time) at time zone 'America/New_York')+
   case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end) scheduled_end,
   s.facility_id is not null as facility_assignment
  from public.evv_logs e
  join public.shifts s on s.id=e.shift_id
  where e.clock_in_at is not null and e.clock_out_at is null and not s.is_demo
   and (s.facility_id is not null or s.client_id is not null)
   and now()>((s.shift_date+s.end_time::time) at time zone 'America/New_York')+
    case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end
 ),closed as(
  update public.evv_logs e
  set clock_out_at=o.scheduled_end,auto_clocked_out=true,revision=e.revision+1,
   progress_note=concat_ws(E'\n',nullif(e.progress_note,''),
    case when o.facility_assignment
     then 'AUTO-CLOSED FACILITY SHIFT AT SCHEDULED END — SUPERVISOR REVIEW REQUIRED'
     else 'AUTO-CLOSED HOME-CARE SHIFT AT SCHEDULED END — SUPERVISOR REVIEW REQUIRED' end)
  from overdue o where e.id=o.id
  returning o.shift_id,o.facility_assignment
 )
 update public.shifts s
 set status='COMPLETED',
  approval_note=case when c.facility_assignment
   then 'Facility shift auto-closed at scheduled end; unsigned time requires supervisor review.'
   else 'Home-care shift auto-closed at scheduled end; unsigned time requires supervisor review.' end
 from closed c where s.id=c.shift_id;
 get diagnostics closed_count=row_count;
 return closed_count;
end $$;

revoke all on function public.orellis_auto_clockout_overdue_visits()
from public,anon,authenticated;
grant execute on function public.orellis_auto_clockout_overdue_visits() to service_role;

do $$
begin
 if pg_get_functiondef('public.orellis_auto_clockout_overdue_visits()'::regprocedure)
  not like '%s.facility_id is not null or s.client_id is not null%'
 then raise exception 'Facility and home-care auto-clockout verification failed';end if;
end $$;

notify pgrst,'reload schema';
commit;
