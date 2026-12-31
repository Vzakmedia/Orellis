begin;

-- Supabase Vault holds the encrypted value; this table stores only metadata.
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

create table public.orellis_provider_integrations (
 provider text primary key check(provider in ('checkr','gusto_sandbox','gusto_production','resend','stripe_test')),
 secret_id uuid not null unique,
 created_by uuid not null,
 created_at timestamptz not null default now()
);
alter table public.orellis_provider_integrations enable row level security;
revoke all on public.orellis_provider_integrations from public,anon,authenticated,service_role;
grant select(provider,created_at) on public.orellis_provider_integrations to service_role;

create function public.orellis_store_provider_credentials(provider_id text, credentials jsonb, actor_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare vault_id uuid; actor_profile uuid;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Service authorization required' using errcode='42501';end if;
 select p.id into actor_profile from public.profiles p
 join public.orellis_admin_role_assignments a on a.profile_id=p.id and a.active
 join public.orellis_admin_role_capabilities c on c.role_key=a.role_key
 join auth.users u on u.id=p.auth_user_id and u.email_confirmed_at is not null
 where p.auth_user_id=actor_id and p.role='admin' and p.access_status='ACTIVE' and c.capability_key='platform.full_access'
 limit 1;
 if actor_profile is null then raise exception 'Platform Administrator required' using errcode='42501';end if;
 if provider_id is null or provider_id not in ('checkr','gusto_sandbox','gusto_production','resend','stripe_test')
  or jsonb_typeof(credentials) is distinct from 'object' or length(credentials::text)>4096 then
  raise exception 'Invalid integration credentials' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('orellis-provider:'||provider_id));
 if exists(select 1 from public.orellis_provider_integrations where provider=provider_id) then
  raise exception 'Integration already configured' using errcode='23505';
 end if;
 vault_id:=vault.create_secret(credentials::text,'orellis_provider_'||provider_id,'Orellis server-only provider credentials');
 insert into public.orellis_provider_integrations(provider,secret_id,created_by) values(provider_id,vault_id,actor_id);
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(actor_id,actor_profile,'PROVIDER_CREDENTIALS_ADDED','{}'::jsonb,jsonb_build_object('provider',provider_id));
end $$;

create function public.orellis_read_provider_credentials(provider_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Service authorization required' using errcode='42501';end if;
 return (select v.decrypted_secret::jsonb from public.orellis_provider_integrations i
  join vault.decrypted_secrets v on v.id=i.secret_id where i.provider=provider_id);
end $$;

revoke all on function public.orellis_store_provider_credentials(text,jsonb,uuid),
 public.orellis_read_provider_credentials(text) from public,anon,authenticated,service_role;
grant execute on function public.orellis_store_provider_credentials(text,jsonb,uuid),
 public.orellis_read_provider_credentials(text) to service_role;
notify pgrst,'reload schema';
commit;
