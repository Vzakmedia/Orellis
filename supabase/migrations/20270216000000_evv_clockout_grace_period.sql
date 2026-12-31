-- Apply after scheduled EVV and the financial cutoff migration. Both existing
-- scheduler entry points call this worker; do not change their schedules.
begin;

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
   and e.clock_in_at is not null and e.clock_out_at is null
   -- Delay system processing only; never add the grace period to recorded or payable time.
   and bounds.cutoff + interval '5 minutes' <= now()
  order by bounds.cutoff,s.id limit 100 for update of s skip locked
 loop
  update public.evv_logs set clock_out_at=r.close_at,auto_clocked_out=true,auto_payable_seconds=r.payable,
   auto_meal_minutes=floor(greatest(0,r.window_seconds-r.payable)/60)::integer,
   revision=coalesce(revision,0)+1,
   progress_note=concat_ws(E'\n',nullif(progress_note,''),
    'System clock-out after the manual clock-out grace period — unsigned; departure location not verified; supervisor review required.',
    case when r.open_meal then 'An open meal break was not deducted automatically. Review before approval.' end)
  where id=r.log_id and clock_out_at is null;
  if found then
   update public.shifts set status='COMPLETED',
    approval_note=case when r.overtime>0 then 'System clock-out recorded at the approved extended end; review required.'
     else 'System clock-out recorded at the posted end; review required.' end
   where id=r.shift_id;
   closed_count:=closed_count+1;
  end if;
 end loop;
 return closed_count;
end $$;

revoke all on function public.orellis_run_scheduled_evv_clockout() from public,anon,authenticated,service_role;
commit;
