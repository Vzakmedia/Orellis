-- Let assigned clinicians read only the responsible-party profile linked to
-- their current confirmed, non-demo home-care shift.
begin;

drop policy if exists orellis_assigned_responsible_party_read on public.profiles;
create policy orellis_assigned_responsible_party_read
on public.profiles for select to authenticated
using(
 access_status='ACTIVE'
 and exists(
  select 1
  from public.clients c
  join public.shifts s on s.client_id=c.id
  where s.assigned_staff_id=public.orellis_v2_me()
   and s.status='CONFIRMED'
   and not s.is_demo
   and profiles.id in(c.guardian_id,c.care_recipient_profile_id)
 )
);

notify pgrst,'reload schema';
commit;
