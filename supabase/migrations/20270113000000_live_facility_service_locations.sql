-- Current facility save contract for verified structured service locations.
begin;

alter table public.facilities add column if not exists address text not null default '';
alter table public.facilities add column if not exists state text not null default 'MD';
alter table public.facilities add column if not exists postal_code text not null default '';
alter table public.facilities add column if not exists service_latitude numeric;
alter table public.facilities add column if not exists service_longitude numeric;
alter table public.facilities add column if not exists geofence_radius_m integer not null default 91;

create or replace function public.orellis_admin_save_facility_v2(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid:=coalesce(target,gen_random_uuid());old_data jsonb:='{}'::jsonb;new_data jsonb;manager uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 payload:=payload-'formattedAddress';
 if jsonb_typeof(payload) is distinct from 'object' or exists(
  select 1 from jsonb_object_keys(payload) key where key not in(
   'facility_name','don_user_id','facility_type','address','city','state','postal_code','net_terms',
   'rn_bill_rate','lpn_bill_rate','cna_bill_rate','archived','service_latitude','service_longitude','geofence_radius_m'
  )
 ) then raise exception 'Unsupported facility field';end if;
 if target is not null then
  select to_jsonb(f) into old_data from public.facilities f where f.id=target for update;
  if old_data is null then raise exception 'Facility record not found';end if;
  if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.';end if;
 end if;
 manager:=nullif(payload->>'don_user_id','')::uuid;
 if manager is null or not exists(
  select 1 from public.profiles where id=manager and role='facility_don' and access_status='ACTIVE'
 ) then raise exception 'Assign an active facility DON / manager before saving';end if;
 if length(trim(coalesce(payload->>'facility_name',''))) not between 2 and 150
  or length(trim(coalesce(payload->>'facility_type',''))) not between 2 and 100
  or length(trim(coalesce(payload->>'address',''))) not between 5 and 300
  or length(trim(coalesce(payload->>'city',''))) not between 2 and 100
  or upper(trim(coalesce(payload->>'state','')))<>'MD'
  or trim(coalesce(payload->>'postal_code',''))!~'^[0-9]{5}(-[0-9]{4})?$'
  or length(trim(coalesce(payload->>'net_terms',''))) not between 2 and 60
  or least(coalesce((payload->>'rn_bill_rate')::numeric,-1),coalesce((payload->>'lpn_bill_rate')::numeric,-1),coalesce((payload->>'cna_bill_rate')::numeric,-1))<0
 then raise exception 'Complete facility, verified Maryland address, payment terms, and nonnegative rates are required';end if;
 if nullif(payload->>'service_latitude','')::numeric not between -90 and 90
  or nullif(payload->>'service_longitude','')::numeric not between -180 and 180
 then raise exception 'Verified service coordinates are required';end if;
 if target is null then
  insert into public.facilities(id,facility_name,don_user_id,facility_type,address,city,state,postal_code,net_terms,
   rn_bill_rate,lpn_bill_rate,cna_bill_rate,archived,service_latitude,service_longitude,geofence_radius_m)
  values(saved_id,trim(payload->>'facility_name'),manager,trim(payload->>'facility_type'),trim(payload->>'address'),
   trim(payload->>'city'),'MD',trim(payload->>'postal_code'),trim(payload->>'net_terms'),
   (payload->>'rn_bill_rate')::numeric,(payload->>'lpn_bill_rate')::numeric,(payload->>'cna_bill_rate')::numeric,
   coalesce((payload->>'archived')::boolean,false),(payload->>'service_latitude')::numeric,
   (payload->>'service_longitude')::numeric,91);
 else
  if coalesce((payload->>'archived')::boolean,false) and exists(
   select 1 from public.shifts where facility_id=target and status in('OPEN','CONFIRMED')
  ) then raise exception 'Cancel or complete open/confirmed shifts before archiving';end if;
  update public.facilities set facility_name=trim(payload->>'facility_name'),don_user_id=manager,
   facility_type=trim(payload->>'facility_type'),address=trim(payload->>'address'),city=trim(payload->>'city'),
   state='MD',postal_code=trim(payload->>'postal_code'),net_terms=trim(payload->>'net_terms'),
   rn_bill_rate=(payload->>'rn_bill_rate')::numeric,lpn_bill_rate=(payload->>'lpn_bill_rate')::numeric,
   cna_bill_rate=(payload->>'cna_bill_rate')::numeric,archived=coalesce((payload->>'archived')::boolean,false),
   service_latitude=(payload->>'service_latitude')::numeric,service_longitude=(payload->>'service_longitude')::numeric,
   geofence_radius_m=91 where id=target;
 end if;
 select to_jsonb(f) into new_data from public.facilities f where f.id=saved_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),saved_id,case when target is null then 'FACILITY_CREATED_V2' else 'FACILITY_UPDATED_V2' end,old_data,new_data);
 return saved_id;
end $$;

revoke all on function public.orellis_admin_save_facility_v2(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_facility_v2(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
