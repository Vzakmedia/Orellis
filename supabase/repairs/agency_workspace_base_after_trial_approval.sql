-- One-time repair for projects with trial approval installed before the base workspace.
-- Use this instead of executing the original base migration on the affected database.
begin;

do $preflight$
declare
  trial_rpc regprocedure := pg_catalog.to_regprocedure('public.agency_start_trial(text)');
  trial_definition text;
begin
  if pg_catalog.to_regclass('public.agency_organizations') is not null
    or pg_catalog.to_regclass('public.agency_memberships') is not null
    or pg_catalog.to_regclass('public.agency_directory') is not null
    or pg_catalog.to_regclass('public.agency_workspace_audit') is not null
  then raise exception 'Repair stopped: at least one base agency workspace relation already exists.'; end if;
  if pg_catalog.to_regclass('public.agency_trial_requests') is null or trial_rpc is null
    or pg_catalog.to_regprocedure('public.agency_request_trial(text)') is null
    or pg_catalog.to_regprocedure('public.agency_pending_trial_requests()') is null
    or pg_catalog.to_regprocedure('public.agency_approve_trial_request(uuid)') is null
  then raise exception 'Repair stopped: the trial approval migration is not in place.'; end if;
  trial_definition := pg_catalog.pg_get_functiondef(trial_rpc);
  if strpos(trial_definition,'from public.agency_trial_requests r')=0
    or strpos(trial_definition,'r.applicant_id=actor and r.approved_at is not null')=0
    or strpos(trial_definition,'if not found then raise exception')=0
  then raise exception 'Repair stopped: agency_start_trial does not match the expected approval gate.'; end if;
  if pg_catalog.to_regprocedure('public.orellis_mfa_satisfied()') is null
    or pg_catalog.to_regprocedure('public.orellis_is_admin()') is null
    or pg_catalog.to_regprocedure('public.orellis_has_admin_permission(text)') is null
  then raise exception 'Repair stopped: required Orellis authentication or administrator helpers are missing.'; end if;
end;
$preflight$;

-- Phase one is deliberately separate from legacy clinical tables and storage.
-- No legacy profile is created for a SaaS owner and no existing RLS is relaxed.
create table public.agency_organizations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id),
  name text not null check (length(trim(name)) between 2 and 120),
  created_at timestamptz not null default now(),
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  plan text not null default 'launch' check (plan in ('launch','growth','enterprise')),
  billing_interval text not null default 'month' check (billing_interval in ('month','year')),
  subscription_status text not null default 'trial' check (subscription_status in ('trial','active','past_due','canceled','incomplete')),
  paid_until timestamptz,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  checkout_session_id text,
  billing_lock_token uuid,
  billing_lock_until timestamptz
);
create table public.agency_memberships (
  organization_id uuid not null references public.agency_organizations(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner','manager','viewer')),
  primary key (organization_id,user_id)
);
create table public.agency_directory (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.agency_organizations(id),
  kind text not null check (kind in ('client','facility','provider')),
  name text not null check (length(trim(name)) between 2 and 120),
  email text not null default '' check (length(email)<=254),
  discipline text not null default '' check (length(discipline)<=80),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.agency_workspace_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.agency_organizations(id),
  actor uuid not null,
  action text not null,
  target uuid,
  created_at timestamptz not null default now()
);
create index on public.agency_directory(organization_id,kind,archived);
alter table public.agency_organizations enable row level security;
alter table public.agency_memberships enable row level security;
alter table public.agency_directory enable row level security;
alter table public.agency_workspace_audit enable row level security;

create function public.agency_member(org uuid, write_access boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select public.orellis_mfa_satisfied() and exists (
    select 1 from public.agency_memberships m where m.organization_id=org
    and m.user_id=auth.uid() and (not write_access or m.role in ('owner','manager'))
  );
$$;
create function public.agency_writable(org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.agency_member(org,true) and exists (
    select 1 from public.agency_organizations o where o.id=org and (
      (o.subscription_status='trial' and o.trial_ends_at>now()) or
      (o.subscription_status='active' and o.paid_until>now())
    )
  );
$$;
create policy agency_org_read on public.agency_organizations for select to authenticated using (public.agency_member(id));
create policy agency_members_read on public.agency_memberships for select to authenticated using (public.agency_member(organization_id));
create policy agency_directory_read on public.agency_directory for select to authenticated using (public.agency_member(organization_id));
create policy agency_audit_read on public.agency_workspace_audit for select to authenticated using (public.agency_member(organization_id));
revoke all on public.agency_organizations,public.agency_memberships,public.agency_directory,public.agency_workspace_audit from public,anon,authenticated;
grant select on public.agency_organizations,public.agency_memberships,public.agency_directory,public.agency_workspace_audit to authenticated;
grant all on public.agency_organizations,public.agency_memberships,public.agency_directory,public.agency_workspace_audit to service_role;
grant usage,select on sequence public.agency_workspace_audit_id_seq to service_role;

create function public.agency_save_directory(org uuid, record_kind text, record_name text, contact_email text default '', staff_discipline text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; cap integer; total integer;
begin
  perform 1 from public.agency_organizations where id=org for update;
  if public.agency_writable(org) is not true then raise exception 'An active trial or subscription and manager access are required.'; end if;
  if record_kind not in ('client','facility','provider') then raise exception 'Invalid record type.'; end if;
  if record_kind<>'provider' then
    select case plan when 'launch' then 15 when 'growth' then 50 else 100 end into cap from public.agency_organizations where id=org;
    select count(*) into total from public.agency_directory where organization_id=org and kind in ('client','facility') and not archived;
    if total>=cap then raise exception 'Included volume reached. Overage billing is not enabled; upgrade or contact Orellis before adding more active records.'; end if;
  end if;
  insert into public.agency_directory(organization_id,kind,name,email,discipline)
    values(org,record_kind,trim(record_name),trim(contact_email),trim(staff_discipline)) returning id into result;
  insert into public.agency_workspace_audit(organization_id,actor,action,target) values(org,auth.uid(),'directory_created',result);
  return result;
end;
$$;
create function public.agency_archive_directory(org uuid, target uuid, should_archive boolean)
returns void language plpgsql security definer set search_path='' as $$
declare item public.agency_directory; cap integer;
begin
  perform 1 from public.agency_organizations where id=org for update;
  if public.agency_writable(org) is not true then raise exception 'An active trial or subscription and manager access are required.'; end if;
  select * into item from public.agency_directory where id=target and organization_id=org for update;
  if not found then raise exception 'Record not found in this agency.'; end if;
  if not should_archive and item.archived and item.kind<>'provider' then
    select case plan when 'launch' then 15 when 'growth' then 50 else 100 end into cap from public.agency_organizations where id=org;
    if (select count(*) from public.agency_directory where organization_id=org and kind in ('client','facility') and not archived)>=cap then
      raise exception 'Included volume reached. Upgrade or contact Orellis.'; end if;
  end if;
  update public.agency_directory set archived=should_archive where id=target and organization_id=org;
  insert into public.agency_workspace_audit(organization_id,actor,action,target)
    values(org,auth.uid(),case when should_archive then 'directory_archived' else 'directory_restored' end,target);
end;
$$;
-- Platform visibility is metadata-only; it does not grant access to tenant directories.
create function public.agency_platform_overview()
returns table(id uuid,name text,created_at timestamptz,trial_ends_at timestamptz,plan text,subscription_status text)
language plpgsql security definer set search_path='' as $$
begin
  if public.orellis_is_admin() is not true then raise exception 'Platform administrator access required.'; end if;
  return query select o.id,o.name,o.created_at,o.trial_ends_at,o.plan,o.subscription_status from public.agency_organizations o order by o.created_at desc;
end;
$$;
-- A short server-only lease serializes checkout creation across concurrent tabs.
create function public.agency_reserve_checkout(org uuid, actor uuid, lease uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.agency_organizations set billing_lock_token=lease, billing_lock_until=now()+interval '2 minutes'
  where id=org and owner_id=actor and (billing_lock_until is null or billing_lock_until<now());
  return found;
end;
$$;
revoke all on function public.agency_reserve_checkout(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.agency_reserve_checkout(uuid,uuid,uuid) to service_role;
revoke all on function public.agency_member(uuid,boolean),public.agency_writable(uuid),public.agency_save_directory(uuid,text,text,text,text),public.agency_archive_directory(uuid,uuid,boolean),public.agency_platform_overview() from public,anon;
grant execute on function public.agency_member(uuid,boolean),public.agency_writable(uuid),public.agency_save_directory(uuid,text,text,text,text),public.agency_archive_directory(uuid,uuid,boolean),public.agency_platform_overview() to authenticated;
notify pgrst,'reload schema';
commit;
