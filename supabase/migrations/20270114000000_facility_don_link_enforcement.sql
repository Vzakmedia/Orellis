-- New and edited facilities must be linked to one active facility DON so the
-- facility workspace can pass its existing protected posting authorization.
begin;

create or replace function public.orellis_require_active_facility_don()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.don_user_id is null or not exists(
  select 1 from public.profiles
  where id=new.don_user_id and role='facility_don' and access_status='ACTIVE'
 ) then raise exception 'Assign an active facility DON / manager before saving';end if;
 return new;
end $$;

drop trigger if exists orellis_require_active_facility_don on public.facilities;
create trigger orellis_require_active_facility_don
before insert or update of don_user_id on public.facilities
for each row execute function public.orellis_require_active_facility_don();

revoke all on function public.orellis_require_active_facility_don() from public,anon,authenticated;
commit;
