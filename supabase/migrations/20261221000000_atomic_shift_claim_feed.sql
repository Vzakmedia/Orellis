begin;

create index if not exists shifts_available_feed_idx
  on public.shifts (shift_date, start_time, id)
  where status = 'OPEN' and assigned_staff_id is null;

create or replace function public.orellis_v2_claim_shift(target uuid, cancel_claim boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.orellis_v2_me();
  actor_role text := public.orellis_v2_role();
  shift_row public.shifts;
begin
  if actor is null or actor_role not in ('caregiver_cna', 'clinician_rn') then
    raise exception 'Clinician authentication required';
  end if;

  perform 1 from public.profiles where id = actor for update;
  select * into shift_row from public.shifts where id = target for update;
  if not found then raise exception 'Shift not found'; end if;

  if cancel_claim then
    if shift_row.assigned_staff_id is distinct from actor
      or shift_row.status <> 'CONFIRMED'
      or exists(select 1 from public.evv_logs where shift_id = target)
      or ((shift_row.shift_date + shift_row.start_time::time) at time zone 'America/New_York') < now() + interval '2 hours'
    then
      raise exception 'Only your unstarted confirmed shift, more than two hours away, can be cancelled';
    end if;

    update public.shifts
      set assigned_staff_id = null, status = 'OPEN'
      where id = target and assigned_staff_id = actor and status = 'CONFIRMED';
    if not found then raise exception 'Shift assignment changed; reload and try again'; end if;
    return;
  end if;

  if shift_row.status <> 'OPEN' or shift_row.assigned_staff_id is not null then
    raise exception 'Shift is no longer open';
  end if;
  if not (
    (actor_role = 'clinician_rn' and upper(shift_row.role_required) = 'RN')
    or (actor_role = 'caregiver_cna' and upper(shift_row.role_required) in ('CNA', 'GNA'))
  ) then
    raise exception 'Role does not match this shift';
  end if;
  if ((shift_row.shift_date + shift_row.start_time::time) at time zone 'America/New_York') <= now() then
    raise exception 'This shift has already started';
  end if;
  if exists(
    select 1
    from public.shifts other
    where other.assigned_staff_id = actor
      and other.status = 'CONFIRMED'
      and tsrange(
        other.shift_date + other.start_time::time,
        other.shift_date + other.end_time::time
          + case when other.end_time::time <= other.start_time::time then interval '1 day' else interval '0' end,
        '[)'
      ) && tsrange(
        shift_row.shift_date + shift_row.start_time::time,
        shift_row.shift_date + shift_row.end_time::time
          + case when shift_row.end_time::time <= shift_row.start_time::time then interval '1 day' else interval '0' end,
        '[)'
      )
  ) then
    raise exception 'This shift overlaps your confirmed schedule';
  end if;

  update public.shifts
    set assigned_staff_id = actor, status = 'CONFIRMED'
    where id = target and status = 'OPEN' and assigned_staff_id is null;
  if not found then raise exception 'Shift is no longer open'; end if;
end
$$;

revoke all on function public.orellis_v2_claim_shift(uuid, boolean) from public, anon;
grant execute on function public.orellis_v2_claim_shift(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
