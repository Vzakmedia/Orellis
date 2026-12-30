begin;

-- Password completion is checked first. Afterward every protected profile must
-- have a verified TOTP factor and an AAL2 session; approval alone is insufficient.
create or replace function public.orellis_mfa_satisfied() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
  and not public.orellis_password_setup_required()
  and coalesce(auth.jwt()->>'aal','aal1')='aal2'
  and exists(
   select 1 from auth.mfa_factors
   where user_id=auth.uid() and factor_type='totp' and status='verified'
  )
$$;

revoke all on function public.orellis_mfa_satisfied() from public,anon;
grant execute on function public.orellis_mfa_satisfied() to authenticated;

notify pgrst,'reload schema';
commit;
