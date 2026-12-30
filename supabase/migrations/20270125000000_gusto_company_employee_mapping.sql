-- Guarded Gusto company identity and manual Orellis staff-to-employee mappings.
begin;

alter table public.gusto_connections add column if not exists company_uuid uuid;
alter table public.gusto_connections add column if not exists company_name text;

create table if not exists public.gusto_staff_mappings (
  profile_id uuid primary key references public.profiles(id) on delete restrict,
  company_uuid uuid not null,
  employee_uuid uuid not null,
  mapped_by uuid not null,
  mapped_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_uuid,employee_uuid)
);

alter table public.gusto_staff_mappings enable row level security;
revoke all on public.gusto_staff_mappings from public,anon,authenticated;

create or replace function public.orellis_gusto_connection_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare connection public.gusto_connections;
begin
  if public.orellis_payroll_authorized() is not true then
    raise exception 'Active root administrator and MFA required' using errcode='42501';
  end if;
  select * into connection from public.gusto_connections where id=true;
  return case when connection.id is null then
    jsonb_build_object('connected',false)
  else
    jsonb_build_object(
      'connected',true,
      'environment',connection.environment,
      'connected_at',connection.connected_at,
      'token_expires_at',connection.token_expires_at,
      'company_uuid',connection.company_uuid,
      'company_name',connection.company_name
    )
  end;
end $$;

revoke all on function public.orellis_gusto_connection_status() from public,anon,authenticated;
grant execute on function public.orellis_gusto_connection_status() to authenticated;
notify pgrst,'reload schema';
commit;
