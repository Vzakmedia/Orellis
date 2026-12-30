-- Platform Admin workflow for dedicated administrator onboarding and role grants.
-- Apply as postgres after the administrative role foundation and auth-action recovery.
begin;

create or replace function public.orellis_admin_access_workspace()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
 if not public.orellis_has_admin_permission('platform.full_access') then
  raise exception 'Platform Administrator authorization required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'roles',coalesce((
   select jsonb_agg(jsonb_build_object(
    'role_key',r.role_key,'label',r.label,'description',r.description,
    'capabilities',coalesce((
     select jsonb_agg(c.capability_key order by c.capability_key)
     from public.orellis_admin_role_capabilities c where c.role_key=r.role_key
    ),'[]'::jsonb)
   ) order by r.sort_order)
   from public.orellis_admin_role_definitions r
  ),'[]'::jsonb),
  'administrators',coalesce((
   select jsonb_agg(jsonb_build_object(
    'profile_id',p.id,'name',p.full_name,'email',p.email,'access_status',p.access_status,
    'auth_user_id',p.auth_user_id,'email_confirmed',u.email_confirmed_at is not null,
    'mfa_verified',exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.status='verified')
   ) order by p.full_name,p.email)
   from public.profiles p left join auth.users u on u.id=p.auth_user_id
   where p.role='admin'
  ),'[]'::jsonb),
  'assignments',coalesce((
   select jsonb_agg(jsonb_build_object(
    'profile_id',a.profile_id,'name',p.full_name,'email',p.email,'role_key',a.role_key,
    'active',a.active,'assignment_note',a.assignment_note,'updated_at',a.updated_at
   ) order by p.full_name,a.role_key)
   from public.orellis_admin_role_assignments a
   join public.profiles p on p.id=a.profile_id
  ),'[]'::jsonb)
 );
end
$$;

create or replace function public.orellis_platform_onboard_admin(
 person_name text,person_email text,onboarding_note text
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare target uuid;
begin
 if not public.orellis_has_admin_permission('platform.full_access')
  or not public.orellis_mfa_satisfied()
 then raise exception 'A verified Platform Administrator session is required' using errcode='42501';end if;
 if length(trim(person_name)) not between 2 and 100
  or length(trim(person_email)) not between 5 and 254
  or trim(person_email) !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  or length(trim(onboarding_note)) not between 10 and 500
 then raise exception 'Valid administrator name, email, and authorization note required';end if;
 perform pg_advisory_xact_lock(hashtext(lower(trim(person_email))));
 if exists(select 1 from public.profiles where lower(email)=lower(trim(person_email))) then
  raise exception 'A profile already uses this email. Review the existing account instead of creating a duplicate';
 end if;
 insert into public.profiles(full_name,email,role,city,access_status)
 values(trim(person_name),lower(trim(person_email)),'admin','Not recorded','PENDING')
 returning id into target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'ADMIN_PROFILE_ONBOARDED','{}'::jsonb,
  jsonb_build_object('email',lower(trim(person_email)),'access_status','PENDING','note',trim(onboarding_note)));
 return target;
end
$$;

create or replace function public.orellis_platform_assign_admin_role(
 target uuid,requested_role text,turn_on boolean,note text
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare actor uuid:=public.orellis_v2_me(); target_profile public.profiles; target_user auth.users;
begin
 if not public.orellis_has_admin_permission('platform.full_access')
  or not public.orellis_mfa_satisfied()
  or requested_role not in('platform_admin','operations_admin','clinical_compliance_admin','finance_admin','communications_admin')
  or length(trim(note)) not between 10 and 500
 then raise exception 'Valid verified Platform Administrator role decision required' using errcode='42501';end if;
 select * into target_profile from public.profiles where id=target and role='admin' for update;
 if not found then raise exception 'A dedicated administrator profile is required';end if;
 if turn_on then
  select * into target_user from auth.users where id=target_profile.auth_user_id;
  if not found or target_user.email_confirmed_at is null
   or lower(target_user.email) is distinct from lower(target_profile.email)
   or not exists(select 1 from auth.mfa_factors where user_id=target_user.id and status='verified')
  then raise exception 'Role activation requires the matching confirmed Auth identity and a verified authenticator';end if;
 end if;
 if requested_role='platform_admin' and not turn_on and target=actor then
  raise exception 'You cannot remove your own Platform Administrator role';
 end if;
 if requested_role='platform_admin' and not turn_on and not exists(
  select 1 from public.orellis_admin_role_assignments
  where role_key='platform_admin' and active and profile_id<>target
 ) then raise exception 'At least one Platform Administrator is required';end if;
 insert into public.orellis_admin_role_assignments(profile_id,role_key,active,assigned_by,assignment_note)
 values(target,requested_role,turn_on,actor,trim(note))
 on conflict(profile_id,role_key) do update set active=excluded.active,assigned_by=excluded.assigned_by,
  assignment_note=excluded.assignment_note,updated_at=now();
 if turn_on then update public.profiles set access_status='ACTIVE' where id=target;end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'ADMIN_ROLE_ASSIGNMENT','{}'::jsonb,
  jsonb_build_object('role_key',requested_role,'active',turn_on,'note',trim(note)));
end
$$;

-- The service-role Edge Function supplies the already verified caller identity.
create or replace function public.orellis_reserve_auth_action(
 request_id uuid,actor uuid,target uuid,requested_action text,request_reason text
) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(
  select 1 from public.profiles p
  join auth.users u on u.id=p.auth_user_id
  join public.orellis_admin_role_assignments a on a.profile_id=p.id and a.active
  join public.orellis_admin_role_capabilities c on c.role_key=a.role_key
  where u.id=actor and u.email_confirmed_at is not null and p.role='admin'
   and p.access_status='ACTIVE' and c.capability_key='platform.full_access'
 ) then raise exception 'Platform Administrator required';end if;
 if not exists(select 1 from public.profiles where id=target)
 then raise exception 'Target profile not found';end if;
 if requested_action not in('invite','temporary_password','password_reset','list_factors','remove_factor')
  or length(trim(request_reason)) not between 10 and 500
 then raise exception 'Valid action and reason required';end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from public.auth_admin_activity where actor_auth_id=actor and created_at>now()-interval '10 minutes')>=30
 then raise exception 'Too many authentication actions. Wait ten minutes.';end if;
 insert into public.auth_admin_activity(id,actor_auth_id,target_profile_id,action,reason)
 values(request_id,actor,target,requested_action,trim(request_reason));
end $$;

create or replace function public.orellis_link_invited_profile(target uuid,invited_auth uuid)
returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles; u auth.users;
begin
 select * into p from public.profiles where id=target for update;
 select * into u from auth.users where id=invited_auth;
 if p.id is null or u.id is null or p.access_status<>'PENDING' or p.auth_user_id is not null
  or lower(p.email) is distinct from lower(u.email)
 then raise exception 'Profile changed or email mismatch; manually review the Auth link';end if;
 update public.profiles set auth_user_id=invited_auth where id=target;
end $$;

revoke all on function public.orellis_platform_onboard_admin(text,text,text),
 public.orellis_platform_assign_admin_role(uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.orellis_platform_onboard_admin(text,text,text),
 public.orellis_platform_assign_admin_role(uuid,text,boolean,text) to authenticated;
revoke all on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text),
 public.orellis_link_invited_profile(uuid,uuid) from public,anon,authenticated;
grant execute on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text),
 public.orellis_link_invited_profile(uuid,uuid) to service_role;

notify pgrst,'reload schema';
commit;
