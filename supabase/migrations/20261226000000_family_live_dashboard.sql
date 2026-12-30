-- Permit a linked family/care-recipient account to see its assigned supervising RN profile.
-- Apply after 20261224000000_client_intake_options.sql.
begin;
create or replace function public.orellis_v2_staff(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select target=public.orellis_v2_me() or exists(
  select 1 from public.shifts s where s.assigned_staff_id=target and (
   public.orellis_v2_facility(s.facility_id)
   or exists(select 1 from public.clients c where c.id=s.client_id and public.orellis_v2_me() in(c.guardian_id,c.care_recipient_profile_id))
  )
 ) or exists(
  select 1 from public.clients c where c.supervising_rn_id=target
   and public.orellis_v2_me() in(c.guardian_id,c.care_recipient_profile_id)
 )
$$;
revoke all on function public.orellis_v2_staff(uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
