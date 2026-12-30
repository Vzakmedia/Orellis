-- Idempotent recovery for audited invitation, reset, MFA, and temporary-password actions.
-- Apply as postgres after the base auth-admin migration. This creates no users and links no profiles.
begin;

create table if not exists public.auth_admin_activity(
 id uuid primary key,
 actor_auth_id uuid not null,
 target_profile_id uuid not null,
 action text not null,
 reason text not null,
 outcome text not null default 'pending' check(outcome in('pending','succeeded','failed','partial')),
 created_at timestamptz not null default now()
);
alter table public.auth_admin_activity enable row level security;
revoke all on public.auth_admin_activity from public,anon,authenticated;
grant all on public.auth_admin_activity to service_role;
create index if not exists auth_admin_activity_actor_time on public.auth_admin_activity(actor_auth_id,created_at);
alter table public.auth_admin_activity drop constraint if exists auth_admin_activity_action_check;
alter table public.auth_admin_activity add constraint auth_admin_activity_action_check
 check(action in('invite','temporary_password','password_reset','list_factors','remove_factor'));

create table if not exists public.orellis_password_onboarding(
 profile_id uuid primary key references public.profiles(id),
 auth_user_id uuid unique not null references auth.users(id),
 must_change boolean not null default true,
 issued_at timestamptz not null default now(),
 changed_at timestamptz
);
alter table public.orellis_password_onboarding enable row level security;
revoke all on public.orellis_password_onboarding from public,anon,authenticated;
grant all on public.orellis_password_onboarding to service_role;

create or replace function public.orellis_password_setup_required() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.orellis_password_onboarding where auth_user_id=auth.uid() and must_change)
 or (exists(select 1 from auth.users where id=auth.uid() and raw_app_meta_data->>'orellis_onboarding'='true')
     and not exists(select 1 from public.orellis_password_onboarding where auth_user_id=auth.uid()))
$$;
revoke all on function public.orellis_password_setup_required() from public,anon;
grant execute on function public.orellis_password_setup_required() to authenticated;

create or replace function public.orellis_finish_password_setup() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password,'')<>'' then
  update public.orellis_password_onboarding set must_change=false,changed_at=now() where auth_user_id=new.id and must_change;
 end if;
 return new;
end $$;
revoke all on function public.orellis_finish_password_setup() from public,anon,authenticated;
do $$ begin
 if not exists(select 1 from pg_trigger where tgname='orellis_password_changed' and tgrelid='auth.users'::regclass) then
  create trigger orellis_password_changed after update of encrypted_password on auth.users
   for each row execute function public.orellis_finish_password_setup();
 end if;
end $$;

create or replace function public.orellis_reserve_auth_action(request_id uuid,actor uuid,target uuid,requested_action text,request_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.auth_user_id
  where u.id=actor and lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null
  and p.role='admin' and p.access_status='ACTIVE') then raise exception 'Administrator required'; end if;
 if not exists(select 1 from public.profiles where id=target and role<>'admin') then raise exception 'Target profile not found'; end if;
 if requested_action not in('invite','temporary_password','password_reset','list_factors','remove_factor')
  or length(trim(request_reason)) not between 10 and 500 then raise exception 'Valid action and reason required'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from public.auth_admin_activity where actor_auth_id=actor and created_at>now()-interval '10 minutes')>=30
  then raise exception 'Too many authentication actions. Wait ten minutes.'; end if;
 insert into public.auth_admin_activity(id,actor_auth_id,target_profile_id,action,reason)
 values(request_id,actor,target,requested_action,trim(request_reason));
end $$;
revoke all on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.orellis_reserve_auth_action(uuid,uuid,uuid,text,text) to service_role;

notify pgrst,'reload schema';
commit;
