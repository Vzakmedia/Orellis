-- Geocoded service addresses and a fixed clock-in radius just under 300 feet.
begin;
alter table public.facilities add column if not exists address text not null default '';
alter table public.clients alter column geofence_radius_m set default 91;
alter table public.facilities alter column geofence_radius_m set default 91;
update public.clients set geofence_radius_m=91;
update public.facilities set geofence_radius_m=91;

create or replace function public.orellis_admin_save_operation(entity text,target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare record_id uuid;core jsonb;lat numeric;lng numeric;service_address text;
begin
 if entity not in('clients','facilities') then
  return public.orellis_admin_save_operation_pre_evv(entity,target,payload,expected_version);
 end if;
 lat:=nullif(payload->>'service_latitude','')::numeric;
 lng:=nullif(payload->>'service_longitude','')::numeric;
 service_address:=trim(coalesce(payload->>'address',''));
 if service_address='' or lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180
 then raise exception 'Save a verified Maryland service address before continuing';end if;
 core:=payload-array['service_latitude','service_longitude','geofence_radius_m'];
 if entity='facilities' then core:=core-'address';end if;
 record_id:=public.orellis_admin_save_operation_pre_evv(entity,target,core,expected_version);
 if entity='clients' then
  update public.clients set service_latitude=lat,service_longitude=lng,geofence_radius_m=91 where id=record_id;
 else
  update public.facilities set address=service_address,service_latitude=lat,service_longitude=lng,geofence_radius_m=91 where id=record_id;
 end if;
 return record_id;
end $$;

revoke all on function public.orellis_admin_save_operation(text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_operation(text,uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
