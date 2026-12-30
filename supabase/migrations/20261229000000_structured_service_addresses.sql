-- Preserve canonical city, state, and ZIP components returned by Google Places.
begin;

alter table public.clients add column if not exists state text not null default 'MD';
alter table public.clients add column if not exists postal_code text not null default '';
alter table public.facilities add column if not exists state text not null default 'MD';
alter table public.facilities add column if not exists postal_code text not null default '';

alter table public.clients drop constraint if exists clients_service_state_check;
alter table public.clients add constraint clients_service_state_check check(state='MD');
alter table public.clients drop constraint if exists clients_postal_code_check;
alter table public.clients add constraint clients_postal_code_check check(postal_code='' or postal_code ~ '^[0-9]{5}(-[0-9]{4})?$');
alter table public.facilities drop constraint if exists facilities_service_state_check;
alter table public.facilities add constraint facilities_service_state_check check(state='MD');
alter table public.facilities drop constraint if exists facilities_postal_code_check;
alter table public.facilities add constraint facilities_postal_code_check check(postal_code='' or postal_code ~ '^[0-9]{5}(-[0-9]{4})?$');

alter function public.orellis_admin_save_operation(text,uuid,jsonb,text)
 rename to orellis_admin_save_operation_pre_structured_address;
revoke all on function public.orellis_admin_save_operation_pre_structured_address(text,uuid,jsonb,text)
 from public,anon,authenticated;

create function public.orellis_admin_save_operation(entity text,target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare record_id uuid;canonical_state text;canonical_postal text;
begin
 if entity not in('clients','facilities') then
  return public.orellis_admin_save_operation_pre_structured_address(entity,target,payload,expected_version);
 end if;
 canonical_state:=upper(trim(coalesce(payload->>'state','')));
 canonical_postal:=trim(coalesce(payload->>'postal_code',''));
 if canonical_state<>'MD' or canonical_postal!~'^[0-9]{5}(-[0-9]{4})?$'
 then raise exception 'A verified Maryland state and ZIP code are required';end if;
 record_id:=public.orellis_admin_save_operation_pre_structured_address(
  entity,target,payload-array['state','postal_code'],expected_version
 );
 if entity='clients' then
  update public.clients set state=canonical_state,postal_code=canonical_postal where id=record_id;
 else
  update public.facilities set state=canonical_state,postal_code=canonical_postal where id=record_id;
 end if;
 return record_id;
end $$;

alter function public.orellis_admin_save_client(uuid,jsonb,text)
 rename to orellis_admin_save_client_pre_structured_address;
revoke all on function public.orellis_admin_save_client_pre_structured_address(uuid,jsonb,text)
 from public,anon,authenticated;

create function public.orellis_admin_save_client(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare client_id uuid;canonical_state text;canonical_postal text;
begin
 canonical_state:=upper(trim(coalesce(payload->>'state','')));
 canonical_postal:=trim(coalesce(payload->>'postal_code',''));
 if canonical_state<>'MD' or canonical_postal!~'^[0-9]{5}(-[0-9]{4})?$'
 then raise exception 'A verified Maryland state and ZIP code are required';end if;
 client_id:=public.orellis_admin_save_client_pre_structured_address(
  target,payload-array['state','postal_code'],expected_version
 );
 update public.clients set state=canonical_state,postal_code=canonical_postal where id=client_id;
 return client_id;
end $$;

revoke all on function public.orellis_admin_save_operation(text,uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_operation(text,uuid,jsonb,text),
 public.orellis_admin_save_client(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
