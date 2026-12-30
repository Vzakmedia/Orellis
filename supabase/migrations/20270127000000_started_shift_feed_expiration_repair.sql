-- Self-verifying repair for projects where PostgREST cannot resolve the
-- no-argument started-shift cleanup RPC.
begin;

drop function if exists public.orellis_expire_started_shift_feed();

create function public.orellis_expire_started_shift_feed()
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
    raise exception 'Active authenticated account required' using errcode = '42501';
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

do $$
begin
  if to_regprocedure('public.orellis_expire_started_shift_feed()') is null then
    raise exception 'Started-shift feed expiration RPC was not installed; transaction rolled back';
  end if;
end
$$;

notify pgrst, 'reload schema';
commit;

-- Supabase SQL Editor must return a non-null installed_function value.
select to_regprocedure('public.orellis_expire_started_shift_feed()') as installed_function;
