begin;

create table public.agency_trial_requests (
  applicant_id uuid primary key references auth.users(id) on delete cascade,
  agency_name text not null check (length(agency_name) between 2 and 120),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid,
  check ((approved_at is null) = (approved_by is null)),
  check (approved_by is distinct from applicant_id)
);
alter table public.agency_trial_requests enable row level security;
revoke all on public.agency_trial_requests from public, anon, authenticated;
grant select (applicant_id, agency_name, requested_at, approved_at) on public.agency_trial_requests to authenticated;
create policy agency_trial_request_self_read on public.agency_trial_requests
  for select to authenticated using (applicant_id=auth.uid() and public.orellis_mfa_satisfied());

create function public.agency_request_trial(agency_name text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or public.orellis_mfa_satisfied() is not true or not exists (
    select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null
  ) then raise exception 'Confirm your email and complete MFA if enrolled.' using errcode='42501'; end if;
  if length(trim(agency_name)) is null or length(trim(agency_name)) not between 2 and 120
  then raise exception 'Agency name must be 2–120 characters.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  if exists (select 1 from public.agency_organizations o where o.owner_id=actor)
  then raise exception 'This account already owns an agency workspace.'; end if;
  insert into public.agency_trial_requests(applicant_id,agency_name) values(actor,trim(agency_name))
    on conflict(applicant_id) do nothing;
end;
$$;

create function public.agency_pending_trial_requests()
returns table(applicant_id uuid, agency_name text, email text, requested_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if public.orellis_has_admin_permission('platform.full_access') is not true
    or (auth.jwt()->>'aal') is distinct from 'aal2'
  then raise exception 'Platform Admin access and authenticator verification are required.' using errcode='42501'; end if;
  return query select r.applicant_id,r.agency_name,u.email::text,r.requested_at
    from public.agency_trial_requests r join auth.users u on u.id=r.applicant_id
    where r.approved_at is null and u.email_confirmed_at is not null
    order by r.requested_at,r.applicant_id;
end;
$$;

create function public.agency_approve_trial_request(applicant uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.orellis_has_admin_permission('platform.full_access') is not true
    or (auth.jwt()->>'aal') is distinct from 'aal2'
    or applicant is null or applicant=auth.uid()
  then raise exception 'A different Platform Admin with authenticator verification must approve this request.' using errcode='42501'; end if;
  update public.agency_trial_requests r set approved_at=pg_catalog.now(),approved_by=auth.uid()
    where r.applicant_id=applicant and r.approved_at is null and exists (
      select 1 from auth.users u where u.id=applicant and u.email_confirmed_at is not null
    );
  if not found then raise exception 'No pending request was available to approve. Refresh the list.'; end if;
end;
$$;

-- Preserve the original signature so cached clients and direct RPC calls hit the same gate.
create or replace function public.agency_start_trial(agency_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); result uuid; approved_name text;
begin
  if actor is null or public.orellis_mfa_satisfied() is not true or not exists (
    select 1 from auth.users u where u.id=actor and u.email_confirmed_at is not null
  ) then raise exception 'Confirm your email and complete MFA if enrolled.' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  select o.id into result from public.agency_organizations o where o.owner_id=actor;
  if result is not null then return result; end if;
  select r.agency_name into approved_name from public.agency_trial_requests r
    where r.applicant_id=actor and r.approved_at is not null;
  if not found then raise exception 'Agency trial access requires approval from an Orellis Platform Admin.' using errcode='42501'; end if;
  insert into public.agency_organizations(owner_id,name) values(actor,approved_name) returning id into result;
  insert into public.agency_memberships values(result,actor,'owner');
  insert into public.agency_workspace_audit(organization_id,actor,action,target) values(result,actor,'trial_started',result);
  return result;
end;
$$;

revoke all on function public.agency_request_trial(text), public.agency_pending_trial_requests(),
  public.agency_approve_trial_request(uuid), public.agency_start_trial(text) from public, anon, authenticated;
grant execute on function public.agency_request_trial(text), public.agency_pending_trial_requests(),
  public.agency_approve_trial_request(uuid), public.agency_start_trial(text) to authenticated;

notify pgrst,'reload schema';
commit;
