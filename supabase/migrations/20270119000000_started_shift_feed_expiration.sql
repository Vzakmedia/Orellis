begin;

create or replace function public.orellis_expire_started_shift_feed()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_count integer;
begin
  if auth.uid() is null or not exists(
    select 1
    from public.profiles
    where auth_user_id = auth.uid()
      and access_status = 'ACTIVE'
  ) then
    raise exception 'Active authenticated account required';
  end if;

  update public.shifts
  set is_posted_to_live_feed = false
  where status = 'OPEN'
    and assigned_staff_id is null
    and is_posted_to_live_feed
    and not is_demo
    and ((shift_date + start_time::time) at time zone 'America/New_York') <= now();

  get diagnostics expired_count = row_count;
  return expired_count;
end
$$;

revoke all on function public.orellis_expire_started_shift_feed() from public, anon, authenticated;
grant execute on function public.orellis_expire_started_shift_feed() to authenticated;

notify pgrst, 'reload schema';
commit;
