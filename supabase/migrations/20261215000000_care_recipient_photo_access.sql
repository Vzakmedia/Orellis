-- Allow assigned care professionals to view, but never edit, a recipient photo.
begin;
create or replace function public.orellis_can_access_client_photo(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.clients c where c.avatar_path=object_path and (
  public.orellis_client_profile_editor(c.id)
  or exists(select 1 from public.shifts s where s.client_id=c.id
   and s.assigned_staff_id=public.orellis_v2_me()
   and s.status in ('CONFIRMED','COMPLETED','APPROVED'))
 ))
$$;
revoke all on function public.orellis_can_access_client_photo(text) from public,anon;
grant execute on function public.orellis_can_access_client_photo(text) to authenticated;
notify pgrst,'reload schema';
commit;
