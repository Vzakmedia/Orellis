-- Run as postgres AFTER the three earlier migrations. Deploy the server function too.
begin;
create table if not exists public.auth_admin_activity (
 id uuid primary key,
 actor_auth_id uuid not null,
 target_profile_id uuid not null,
 action text not null check(action in ('invite','password_reset','list_factors','remove_factor')),
 reason text not null,
 outcome text not null default 'pending' check(outcome in ('pending','succeeded','failed','partial')),
 created_at timestamptz not null default now()
);
alter table public.auth_admin_activity enable row level security;
revoke all on public.auth_admin_activity from public,anon,authenticated;
grant all on public.auth_admin_activity to service_role;
create index if not exists auth_admin_activity_actor_time on public.auth_admin_activity(actor_auth_id,created_at);

create or replace function public.orellis_reserve_auth_action(request_id uuid,actor uuid,target uuid,requested_action text,request_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.auth_user_id
  where u.id=actor and lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null and p.role='admin' and p.access_status='ACTIVE')
 then raise exception 'Administrator required'; end if;
 if requested_action not in ('invite','password_reset','list_factors','remove_factor') or length(trim(request_reason)) not between 10 and 500 then raise exception 'Valid action and reason required'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from public.auth_admin_activity where actor_auth_id=actor and created_at>now()-interval '10 minutes')>=30
 then raise exception 'Too many authentication actions. Wait ten minutes.'; end if;
 insert into public.auth_admin_activity(id,actor_auth_id,target_profile_id,action,reason)
 values(request_id,actor,target,requested_action,trim(request_reason));
end $$;
create or replace function public.orellis_link_invited_profile(target uuid,invited_auth uuid)
returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles; u auth.users;
begin
 select * into p from public.profiles where id=target for update;
 select * into u from auth.users where id=invited_auth;
 if p.id is null or u.id is null or p.role='admin' or p.access_status<>'PENDING' or p.auth_user_id is not null or lower(p.email) is distinct from lower(u.email)
 then raise exception 'Profile changed or email mismatch; manually review the Auth link'; end if;
 update public.profiles set auth_user_id=invited_auth where id=target;
 -- Approval stays a separate deliberate administrative decision.
end $$;
revoke all on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text),public.orellis_link_invited_profile(uuid,uuid) from public,anon,authenticated;
grant execute on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text),public.orellis_link_invited_profile(uuid,uuid) to service_role;

create or replace function public.orellis_auth_activity() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by created_at desc) from
  (select id,target_profile_id,action,reason,outcome,created_at from public.auth_admin_activity order by created_at desc limit 100) t),'[]'::jsonb);
end $$;
revoke all on function public.orellis_auth_activity() from public,anon;
grant execute on function public.orellis_auth_activity() to authenticated;

-- Enrolled MFA must protect clinical/admin SQL as well as the browser interface.
create or replace function public.orellis_mfa_satisfied() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(
  select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified')
$$;
create or replace function public.orellis_is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select public.orellis_mfa_satisfied() and exists(select 1 from public.profiles p join auth.users u on u.id=p.auth_user_id
  where u.id=auth.uid() and lower(u.email)='vzakmedia@gmail.com'
   and u.email_confirmed_at is not null and p.role='admin' and p.access_status='ACTIVE')
$$;
create or replace function public.orellis_v2_me() returns uuid
language sql stable security definer set search_path='' as $$
 select id from public.profiles where auth_user_id=auth.uid() and access_status='ACTIVE' and public.orellis_mfa_satisfied()
$$;
create or replace function public.orellis_v2_role() returns text
language sql stable security definer set search_path='' as $$
 select role from public.profiles where auth_user_id=auth.uid() and access_status='ACTIVE' and public.orellis_mfa_satisfied()
$$;
revoke all on function public.orellis_mfa_satisfied() from public,anon;
grant execute on function public.orellis_mfa_satisfied() to authenticated;
notify pgrst,'reload schema';
commit;
