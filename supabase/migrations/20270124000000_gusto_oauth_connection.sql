-- Gusto OAuth connection state. Provider tokens remain service-role only and encrypted by the Edge Function.
begin;

create table if not exists public.gusto_connections (
  id boolean primary key default true check (id),
  environment text not null check (environment in ('sandbox','production')),
  encrypted_access_token text not null,
  access_token_iv text not null,
  encrypted_refresh_token text not null,
  refresh_token_iv text not null,
  token_expires_at timestamptz,
  company_uuid uuid,
  company_name text,
  connected_by uuid not null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gusto_oauth_states (
  state_hash text primary key,
  actor_auth_id uuid not null,
  environment text not null check (environment in ('sandbox','production')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.gusto_connections enable row level security;
alter table public.gusto_oauth_states enable row level security;
revoke all on public.gusto_connections, public.gusto_oauth_states from public, anon, authenticated;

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

revoke all on function public.orellis_gusto_connection_status() from public, anon, authenticated;
grant execute on function public.orellis_gusto_connection_status() to authenticated;
notify pgrst,'reload schema';
commit;
