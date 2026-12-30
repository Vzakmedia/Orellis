-- Let assigned staff see the private logo and active manager contact for the
-- facility on their current confirmed, non-demo shift.
begin;

create or replace function public.orellis_staff_assigned_facility(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from public.shifts s
  where s.facility_id=target
   and public.orellis_v2_me() in(s.assigned_staff_id,s.floating_staff_id)
   and s.status in('CONFIRMED','ACTIVE')
   and not coalesce(s.is_demo,false)
 )
$$;
revoke all on function public.orellis_staff_assigned_facility(uuid) from public,anon;
grant execute on function public.orellis_staff_assigned_facility(uuid) to authenticated;

drop policy if exists orellis_facility_managers_read on public.facility_managers;
create policy orellis_facility_managers_read on public.facility_managers for select to authenticated using(
 public.orellis_is_admin()
 or profile_id=public.orellis_v2_me()
 or public.orellis_v2_facility(facility_id)
 or public.orellis_staff_assigned_facility(facility_id)
);

drop policy if exists orellis_assigned_facility_manager_read on public.profiles;
create policy orellis_assigned_facility_manager_read on public.profiles for select to authenticated using(
 access_status='ACTIVE'
 and exists(
  select 1 from public.facility_managers fm
  where fm.profile_id=profiles.id
   and fm.active
   and public.orellis_staff_assigned_facility(fm.facility_id)
 )
);

drop policy if exists orellis_facility_logo_read on storage.objects;
create policy orellis_facility_logo_read on storage.objects for select to authenticated using(
 bucket_id='facility-logos' and (
  public.orellis_is_admin()
  or public.orellis_v2_facility(nullif((storage.foldername(name))[1],'')::uuid)
  or public.orellis_staff_assigned_facility(nullif((storage.foldername(name))[1],'')::uuid)
 )
);

notify pgrst,'reload schema';
commit;
