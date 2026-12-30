-- Run AFTER the six-table integration migration. No passwords are stored here.
-- First create/confirm vzakmedia@gmail.com in Supabase Authentication → Users.
begin;
alter table public.profiles add column if not exists access_status text not null default 'ACTIVE'
  check(access_status in ('PENDING','ACTIVE','SUSPENDED'));
alter table public.profiles alter column access_status set default 'PENDING';
create table if not exists public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  actor_auth_id uuid not null,
  target_profile_id uuid not null,
  action text not null,
  before_state jsonb not null,
  after_state jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.admin_audit enable row level security;
revoke all on public.admin_audit from anon, authenticated;
-- Existing accounts stay ACTIVE to preserve current access. New profiles made by
-- the admin workspace start PENDING. Review all existing accounts at rollout.
insert into public.profiles(auth_user_id,full_name,email,role,city,access_status)
select u.id,'Agency Administrator',u.email,'admin','Bowie, MD','ACTIVE'
from auth.users u
where lower(u.email) = 'vzakmedia@gmail.com' and u.email_confirmed_at is not null
  and not exists(select 1 from public.profiles p where p.auth_user_id = u.id or lower(p.email) = lower(u.email));
-- Only this allowlisted account can be bootstrapped. No existing different Auth
-- link is overwritten, and no clinical persona is repurposed as administrator.
update public.profiles p set auth_user_id = u.id, role = 'admin', access_status = 'ACTIVE'
from auth.users u
where lower(u.email) = 'vzakmedia@gmail.com' and u.email_confirmed_at is not null
  and lower(p.email) = lower(u.email) and (p.auth_user_id is null or p.auth_user_id = u.id);

create or replace function public.orellis_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p join auth.users u on u.id = p.auth_user_id
    where u.id = auth.uid() and lower(u.email) = 'vzakmedia@gmail.com'
      and u.email_confirmed_at is not null and p.role = 'admin' and p.access_status = 'ACTIVE')
$$;
-- Existing RLS policies and clinical RPCs call these helpers. Suspension revokes
-- data access immediately even while a previously issued JWT remains valid.
create or replace function public.orellis_v2_me() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.profiles where auth_user_id = auth.uid() and access_status = 'ACTIVE' $$;
create or replace function public.orellis_v2_role() returns text
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where auth_user_id = auth.uid() and access_status = 'ACTIVE' $$;
-- The owner can still read approval status when pending/suspended. No self-edit.
drop policy if exists orellis_owner_access_status on public.profiles;
create policy orellis_owner_access_status on public.profiles for select to authenticated using(auth_user_id = auth.uid());

create or replace function public.orellis_admin_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'profiles', coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'full_name',p.full_name,'email',p.email,'role',p.role,
      'auth_user_id',p.auth_user_id,'city',p.city,'access_status',p.access_status,
      'email_confirmed',u.email_confirmed_at is not null,'last_sign_in_at',u.last_sign_in_at
    ) order by p.created_at desc) from public.profiles p left join auth.users u on u.id = p.auth_user_id),'[]'::jsonb),
    'auth_users', coalesce((select jsonb_agg(jsonb_build_object(
      'id',u.id,'email',u.email,'confirmed',u.email_confirmed_at is not null
    ) order by u.created_at desc) from auth.users u
      where not exists(select 1 from public.profiles p where p.auth_user_id = u.id)),'[]'::jsonb),
    'audit', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc)
      from (select id,target_profile_id,action,before_state,after_state,created_at
        from public.admin_audit order by created_at desc limit 100) a),'[]'::jsonb)
  );
end $$;
create or replace function public.orellis_admin_update_profile(target uuid, requested_role text, requested_status text, linked_auth uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles; u auth.users; before_data jsonb; begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode = '42501'; end if;
  select * into p from public.profiles where id = target for update;
  if not found then raise exception 'Profile not found'; end if;
  if p.auth_user_id = auth.uid() or p.role = 'admin' then raise exception 'Administrator profiles are protected; manage them in Supabase'; end if;
  if requested_role is null or requested_role not in ('family','facility_don','caregiver_cna','clinician_rn')
    or requested_status is null or requested_status not in ('PENDING','ACTIVE','SUSPENDED')
  then raise exception 'Invalid role or access status'; end if;
  if linked_auth is not null then
    select * into u from auth.users where id = linked_auth;
    if not found or lower(u.email) is distinct from lower(p.email) then raise exception 'Auth account email must match this profile email'; end if;
    if exists(select 1 from public.profiles where auth_user_id = linked_auth and id <> target) then raise exception 'This Auth user is already linked to another profile'; end if;
  elsif requested_status = 'ACTIVE' then raise exception 'Link an Auth user before approving access';
  end if;
  if p.auth_user_id is distinct from linked_auth and exists(
    select 1 from public.shifts s join public.evv_logs e on e.shift_id = s.id
    where s.assigned_staff_id = p.id and e.clock_in_at is not null and e.clock_out_at is null)
  then raise exception 'Cannot relink an account during an active visit'; end if;
  before_data := jsonb_build_object('role',p.role,'status',p.access_status,'auth_user_id',p.auth_user_id);
  update public.profiles set role = requested_role, access_status = requested_status, auth_user_id = linked_auth where id = target;
  insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
  values(auth.uid(),target,'ACCOUNT_UPDATED',before_data,jsonb_build_object('role',requested_role,'status',requested_status,'auth_user_id',linked_auth));
end $$;
create or replace function public.orellis_admin_create_profile(person_name text, person_email text, requested_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid; begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode = '42501'; end if;
  if requested_role is null or requested_role not in ('family','facility_don','caregiver_cna','clinician_rn')
    or length(trim(person_name)) not between 2 and 100
    or length(person_email) > 254 or person_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  then raise exception 'Valid name, email, and supported role required'; end if;
  perform pg_advisory_xact_lock(hashtext(lower(trim(person_email))));
  if exists(select 1 from public.profiles where lower(email) = lower(trim(person_email))) then raise exception 'A profile already uses this email'; end if;
  insert into public.profiles(full_name,email,role,city,access_status)
    values(trim(person_name),lower(trim(person_email)),requested_role,'Bowie, MD','PENDING') returning id into new_id;
  insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
    values(auth.uid(),new_id,'PROFILE_CREATED','{}'::jsonb,jsonb_build_object('role',requested_role,'status','PENDING'));
  return new_id;
end $$;
revoke all on function public.orellis_is_admin(),public.orellis_admin_workspace(),
  public.orellis_admin_update_profile(uuid,text,text,uuid),
  public.orellis_admin_create_profile(text,text,text) from public,anon;
grant execute on function public.orellis_is_admin(),public.orellis_admin_workspace(),
  public.orellis_admin_update_profile(uuid,text,text,uuid),
  public.orellis_admin_create_profile(text,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
