-- Least-privilege administrative role foundation.
-- Existing legacy admin RPCs remain Platform Admin-only until each domain is
-- explicitly converted to orellis_has_admin_permission(...).
begin;

create table if not exists public.orellis_admin_role_definitions(
 role_key text primary key check(role_key in(
  'platform_admin','operations_admin','clinical_compliance_admin','finance_admin','communications_admin'
 )),
 label text not null unique,
 description text not null check(length(description) between 20 and 500),
 sort_order integer not null unique
);

create table if not exists public.orellis_admin_capabilities(
 capability_key text primary key check(capability_key in(
  'platform.full_access','operations.manage','clinical_compliance.manage','finance.manage','communications.manage'
 )),
 label text not null unique
);

create table if not exists public.orellis_admin_role_capabilities(
 role_key text not null references public.orellis_admin_role_definitions(role_key) on delete cascade,
 capability_key text not null references public.orellis_admin_capabilities(capability_key) on delete cascade,
 primary key(role_key,capability_key)
);

create table if not exists public.orellis_admin_role_assignments(
 profile_id uuid not null references public.profiles(id) on delete restrict,
 role_key text not null references public.orellis_admin_role_definitions(role_key) on delete restrict,
 active boolean not null default true,
 assigned_by uuid references public.profiles(id) on delete restrict,
 assignment_note text not null check(length(assignment_note) between 10 and 500),
 assigned_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(profile_id,role_key)
);

alter table public.orellis_admin_role_definitions enable row level security;
alter table public.orellis_admin_capabilities enable row level security;
alter table public.orellis_admin_role_capabilities enable row level security;
alter table public.orellis_admin_role_assignments enable row level security;
revoke all on public.orellis_admin_role_definitions,public.orellis_admin_capabilities,
 public.orellis_admin_role_capabilities,public.orellis_admin_role_assignments
 from public,anon,authenticated;

insert into public.orellis_admin_role_definitions(role_key,label,description,sort_order) values
 ('platform_admin','Platform Admin','Security, administrator role grants, integrations, and full legacy administration access.',10),
 ('operations_admin','Operations Admin','People, clients, facilities, scheduling, dispatch, and operational workflow administration.',20),
 ('clinical_compliance_admin','Clinical & Compliance Admin','Credentials, care-plan oversight, verification evidence, and compliance review.',30),
 ('finance_admin','Finance Admin','Billing, payroll exports, tax documents, service rates, and payroll-provider administration.',40),
 ('communications_admin','Communications Admin','Operational email, notification policy, approved templates, and public content administration.',50)
on conflict(role_key) do update set label=excluded.label,description=excluded.description,sort_order=excluded.sort_order;

insert into public.orellis_admin_capabilities(capability_key,label) values
 ('platform.full_access','Platform security and full administration'),
 ('operations.manage','Operations administration'),
 ('clinical_compliance.manage','Clinical and compliance administration'),
 ('finance.manage','Finance administration'),
 ('communications.manage','Communications administration')
on conflict(capability_key) do update set label=excluded.label;

insert into public.orellis_admin_role_capabilities(role_key,capability_key) values
 ('platform_admin','platform.full_access'),
 ('platform_admin','operations.manage'),
 ('platform_admin','clinical_compliance.manage'),
 ('platform_admin','finance.manage'),
 ('platform_admin','communications.manage'),
 ('operations_admin','operations.manage'),
 ('clinical_compliance_admin','clinical_compliance.manage'),
 ('finance_admin','finance.manage'),
 ('communications_admin','communications.manage')
on conflict do nothing;

-- One-time bootstrap of the already-authorized account. Runtime authorization
-- below does not depend on an email allowlist.
insert into public.orellis_admin_role_assignments(profile_id,role_key,active,assigned_by,assignment_note)
select p.id,'platform_admin',true,p.id,'Migrated from the original confirmed administrator allowlist'
from public.profiles p join auth.users u on u.id=p.auth_user_id
where lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null
 and p.role='admin' and p.access_status='ACTIVE'
on conflict(profile_id,role_key) do nothing;

create or replace function public.orellis_has_admin_permission(requested_capability text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
 select requested_capability in(
  'platform.full_access','operations.manage','clinical_compliance.manage','finance.manage','communications.manage'
 ) and exists(
  select 1
  from public.profiles p
  join auth.users u on u.id=p.auth_user_id
  join public.orellis_admin_role_assignments a on a.profile_id=p.id and a.active
  join public.orellis_admin_role_capabilities rc on rc.role_key=a.role_key
  where u.id=auth.uid() and u.email_confirmed_at is not null
   and p.role='admin' and p.access_status='ACTIVE'
   and (rc.capability_key=requested_capability or rc.capability_key='platform.full_access')
 )
$$;

-- Fail closed: the broad compatibility helper grants legacy administration only
-- to Platform Admin. Delegated roles require explicit capability checks.
create or replace function public.orellis_is_admin()
returns boolean
language sql
stable
security definer
set search_path=''
as $$ select public.orellis_has_admin_permission('platform.full_access') $$;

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

create or replace function public.orellis_platform_assign_admin_role(
 target uuid,requested_role text,turn_on boolean,note text
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare actor uuid:=public.orellis_v2_me(); target_profile public.profiles;
begin
 if not public.orellis_has_admin_permission('platform.full_access')
  or requested_role not in('platform_admin','operations_admin','clinical_compliance_admin','finance_admin','communications_admin')
  or length(trim(note)) not between 10 and 500
 then raise exception 'Valid Platform Administrator role decision required' using errcode='42501';end if;
 select * into target_profile from public.profiles where id=target and role='admin' for update;
 if not found then raise exception 'A dedicated administrator profile is required';end if;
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
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'ADMIN_ROLE_ASSIGNMENT','{}'::jsonb,
  jsonb_build_object('role_key',requested_role,'active',turn_on,'note',trim(note)));
end
$$;

revoke all on function public.orellis_has_admin_permission(text),
 public.orellis_admin_access_workspace(),
 public.orellis_platform_assign_admin_role(uuid,text,boolean,text)
 from public,anon,authenticated;
grant execute on function public.orellis_has_admin_permission(text),
 public.orellis_admin_access_workspace(),
 public.orellis_platform_assign_admin_role(uuid,text,boolean,text)
 to authenticated;

do $$
begin
 if to_regprocedure('public.orellis_has_admin_permission(text)') is null
  or to_regprocedure('public.orellis_admin_access_workspace()') is null
 then raise exception 'Administrative role foundation verification failed';end if;
end $$;

notify pgrst,'reload schema';
commit;
