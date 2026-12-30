-- Restore the guarded pending-profile step used by family/responsible-party
-- and facility-manager onboarding, plus a non-mutating readiness probe.
begin;

create or replace function public.orellis_admin_onboard_profile(
 person_name text,person_email text,requested_role text,person_phone text,person_city text
) returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if not public.orellis_is_admin() then
  raise exception 'Administrator required' using errcode='42501';
 end if;
 if requested_role not in('family','facility_don','caregiver_cna','clinician_rn') then
  raise exception 'Choose a supported account role';
 end if;
 if person_phone is null
  or length(trim(person_phone)) not between 7 and 40
  or person_phone !~ '^[+0-9 ()-]+$'
  or length(regexp_replace(person_phone,'[^0-9]','','g')) not between 7 and 15
  or person_city is null
  or length(trim(person_city)) not between 2 and 100
 then raise exception 'Valid phone and city required';end if;
 target:=public.orellis_admin_create_profile(person_name,person_email,requested_role);
 update public.profiles set phone=trim(person_phone),city=trim(person_city) where id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'ONBOARDING_CONTACT_SAVED','{}'::jsonb,
  jsonb_build_object('phone',trim(person_phone),'city',trim(person_city),'role',requested_role));
 return target;
end $$;

create or replace function public.orellis_admin_onboarding_available() returns boolean
language sql stable security definer set search_path=''
as $$ select public.orellis_is_admin() $$;

revoke all on function public.orellis_admin_onboard_profile(text,text,text,text,text),
 public.orellis_admin_onboarding_available() from public,anon;
grant execute on function public.orellis_admin_onboard_profile(text,text,text,text,text),
 public.orellis_admin_onboarding_available() to authenticated;

notify pgrst,'reload schema';
commit;
