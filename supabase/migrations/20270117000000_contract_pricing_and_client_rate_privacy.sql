-- Contract pricing is administrator-managed. Shift writers cannot choose pay or
-- billing rates; the database derives them from the linked account contract.
begin;

alter table public.facilities
 add column if not exists agency_fee_percent numeric not null default 33;
alter table public.clients
 add column if not exists agency_fee_percent numeric not null default 33;

alter table public.facilities drop constraint if exists facilities_agency_fee_percent_check;
alter table public.facilities add constraint facilities_agency_fee_percent_check
 check(agency_fee_percent>=0 and agency_fee_percent<100);
alter table public.clients drop constraint if exists clients_agency_fee_percent_check;
alter table public.clients add constraint clients_agency_fee_percent_check
 check(agency_fee_percent>=0 and agency_fee_percent<100);

create or replace function public.orellis_enforce_shift_contract_rates()
returns trigger language plpgsql security definer set search_path='' as $$
declare contracted_rate numeric;fee numeric;
begin
 if new.is_demo then return new;end if;
 if new.facility_id is not null and new.client_id is null then
  select case upper(new.role_required)
    when 'RN' then f.rn_bill_rate
    when 'LPN' then f.lpn_bill_rate
    when 'CNA' then f.cna_bill_rate
    when 'GNA' then f.cna_bill_rate
   end,f.agency_fee_percent
  into contracted_rate,fee
  from public.facilities f where f.id=new.facility_id and not f.archived;
 elsif new.client_id is not null and new.facility_id is null then
  select c.hourly_bill_rate,c.agency_fee_percent
  into contracted_rate,fee
  from public.clients c where c.id=new.client_id and not c.archived;
 else
  raise exception 'Shift requires exactly one active contracted account';
 end if;
 if contracted_rate is null or contracted_rate<=0 or fee is null or fee<0 or fee>=100
 then raise exception 'A valid administrator-managed account contract is required';end if;
 if coalesce(new.urgent_bonus,0)<0 or coalesce(new.urgent_bonus,0)>25
 then raise exception 'Urgent incentive must be between $0 and $25 per hour';end if;
 new.bill_rate:=round(contracted_rate+coalesce(new.urgent_bonus,0),2);
 new.pay_rate:=round(contracted_rate*(1-fee/100)+coalesce(new.urgent_bonus,0),2);
 return new;
end $$;

drop trigger if exists orel_shift_contract_rates on public.shifts;
create trigger orel_shift_contract_rates
before insert or update of facility_id,client_id,role_required,urgent_bonus,pay_rate,bill_rate
on public.shifts for each row execute function public.orellis_enforce_shift_contract_rates();

create or replace function public.orellis_admin_save_facility_v2(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid:=coalesce(target,gen_random_uuid());old_data jsonb:='{}'::jsonb;new_data jsonb;manager uuid;fee numeric;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 payload:=payload-'formattedAddress';
 if jsonb_typeof(payload) is distinct from 'object' or exists(
  select 1 from jsonb_object_keys(payload) key where key not in(
   'facility_name','don_user_id','facility_type','address','city','state','postal_code','net_terms',
   'rn_bill_rate','lpn_bill_rate','cna_bill_rate','agency_fee_percent','archived',
   'service_latitude','service_longitude','geofence_radius_m'
  )
 ) then raise exception 'Unsupported facility field';end if;
 if target is not null then
  select to_jsonb(f) into old_data from public.facilities f where f.id=target for update;
  if old_data is null then raise exception 'Facility record not found';end if;
  if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.';end if;
 end if;
 manager:=nullif(payload->>'don_user_id','')::uuid;
 fee:=coalesce(nullif(payload->>'agency_fee_percent','')::numeric,33);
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
  or least(coalesce((payload->>'rn_bill_rate')::numeric,-1),coalesce((payload->>'lpn_bill_rate')::numeric,-1),coalesce((payload->>'cna_bill_rate')::numeric,-1))<=0
  or fee<0 or fee>=100
 then raise exception 'Complete facility, verified Maryland address, positive contract rates, and a valid agency fee are required';end if;
 if nullif(payload->>'service_latitude','')::numeric not between -90 and 90
  or nullif(payload->>'service_longitude','')::numeric not between -180 and 180
 then raise exception 'Verified service coordinates are required';end if;
 if target is null then
  insert into public.facilities(id,facility_name,don_user_id,facility_type,address,city,state,postal_code,net_terms,
   rn_bill_rate,lpn_bill_rate,cna_bill_rate,agency_fee_percent,archived,service_latitude,service_longitude,geofence_radius_m)
  values(saved_id,trim(payload->>'facility_name'),manager,trim(payload->>'facility_type'),trim(payload->>'address'),
   trim(payload->>'city'),'MD',trim(payload->>'postal_code'),trim(payload->>'net_terms'),
   (payload->>'rn_bill_rate')::numeric,(payload->>'lpn_bill_rate')::numeric,(payload->>'cna_bill_rate')::numeric,fee,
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
   cna_bill_rate=(payload->>'cna_bill_rate')::numeric,agency_fee_percent=fee,
   archived=coalesce((payload->>'archived')::boolean,false),
   service_latitude=(payload->>'service_latitude')::numeric,service_longitude=(payload->>'service_longitude')::numeric,
   geofence_radius_m=91 where id=target;
 end if;
 select to_jsonb(f) into new_data from public.facilities f where f.id=saved_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),saved_id,case when target is null then 'FACILITY_CREATED_V2' else 'FACILITY_UPDATED_V2' end,old_data,new_data);
 return saved_id;
end $$;

create or replace function public.orellis_admin_save_client_v2(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved_id uuid:=coalesce(target,gen_random_uuid());old_data jsonb:='{}'::jsonb;new_data jsonb;
 recipient_profile uuid;guardian uuid;rn_id uuid;rn public.profiles;tasks jsonb;task_count integer;unique_count integer;fee numeric;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 payload:=payload-'formattedAddress';
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_name','guardian_id','address','city','state','postal_code','service_tier','payer_type','hourly_bill_rate',
   'agency_fee_percent','supervising_rn_id','next_rn_supervisory_visit','home_safety_passed','archived',
   'care_recipient_profile_id','service_latitude','service_longitude','geofence_radius_m','care_plan_summary','care_plan_tasks'))
 then raise exception 'Unsupported client field';end if;
 if target is not null then
  select to_jsonb(c) into old_data from public.clients c where c.id=target for update;
  if old_data is null then raise exception 'Client record not found';end if;
  if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.';end if;
 end if;
 fee:=coalesce(nullif(payload->>'agency_fee_percent','')::numeric,33);
 if length(trim(coalesce(payload->>'client_name',''))) not between 2 and 100
  or length(trim(coalesce(payload->>'address',''))) not between 5 and 300
  or length(trim(coalesce(payload->>'city',''))) not between 2 and 100
  or upper(trim(coalesce(payload->>'state','')))<>'MD'
  or trim(coalesce(payload->>'postal_code',''))!~'^[0-9]{5}(-[0-9]{4})?$'
  or coalesce((payload->>'hourly_bill_rate')::numeric,-1)<=0 or fee<0 or fee>=100
 then raise exception 'Complete client, verified Maryland address, positive contract rate, and valid agency fee are required';end if;
 if not exists(select 1 from public.orellis_service_tiers where code=payload->>'service_tier' and active)
  or not exists(select 1 from public.orellis_payer_types where code=payload->>'payer_type' and active)
 then raise exception 'Choose an active service tier and payer type';end if;
 recipient_profile:=nullif(payload->>'care_recipient_profile_id','')::uuid;
 guardian:=nullif(payload->>'guardian_id','')::uuid;
 if recipient_profile is not null and not exists(select 1 from public.profiles where id=recipient_profile and role='family' and access_status='ACTIVE')
 then raise exception 'Care-recipient login must be an active client and family account';end if;
 if guardian is not null and not exists(select 1 from public.profiles where id=guardian and role='family' and access_status='ACTIVE')
 then raise exception 'Responsible family member must have an active family account';end if;
 rn_id:=nullif(payload->>'supervising_rn_id','')::uuid;
 select * into rn from public.profiles where id=rn_id and role='clinician_rn' and access_status='ACTIVE';
 if rn.id is null then raise exception 'Choose an active supervising RN';end if;
 tasks:=payload->'care_plan_tasks';
 if jsonb_typeof(tasks) is distinct from 'array'
  or exists(select 1 from jsonb_array_elements(tasks) item where jsonb_typeof(item)<>'string')
 then raise exception 'Care plan tasks must be a text list';end if;
 select count(*),count(distinct lower(trim(value))) into task_count,unique_count from jsonb_array_elements_text(tasks);
 if not coalesce((payload->>'archived')::boolean,false) and task_count not between 1 and 30
 then raise exception 'Active clients require 1 to 30 care plan tasks';end if;
 if task_count<>unique_count or exists(select 1 from jsonb_array_elements_text(tasks) value where length(trim(value)) not between 2 and 200)
 then raise exception 'Care plan tasks must be unique and between 2 and 200 characters';end if;
 if length(coalesce(payload->>'care_plan_summary',''))>5000 then raise exception 'Care plan summary is too long';end if;
 if nullif(payload->>'service_latitude','')::numeric not between -90 and 90
  or nullif(payload->>'service_longitude','')::numeric not between -180 and 180
 then raise exception 'Verified service coordinates are required';end if;
 if target is null then
  insert into public.clients(id,client_name,guardian_id,address,city,state,postal_code,service_tier,payer_type,
   hourly_bill_rate,agency_fee_percent,supervising_rn_name,supervising_rn_id,next_rn_supervisory_visit,
   home_safety_passed,archived,care_recipient_profile_id,service_latitude,service_longitude,geofence_radius_m,
   care_plan_summary,care_plan_tasks)
  values(saved_id,trim(payload->>'client_name'),guardian,trim(payload->>'address'),trim(payload->>'city'),'MD',
   trim(payload->>'postal_code'),payload->>'service_tier',payload->>'payer_type',(payload->>'hourly_bill_rate')::numeric,
   fee,rn.full_name,rn.id,nullif(payload->>'next_rn_supervisory_visit','')::date,
   coalesce((payload->>'home_safety_passed')::boolean,false),coalesce((payload->>'archived')::boolean,false),
   recipient_profile,(payload->>'service_latitude')::numeric,(payload->>'service_longitude')::numeric,91,
   trim(coalesce(payload->>'care_plan_summary','')),tasks);
 else
  if coalesce((payload->>'archived')::boolean,false) and exists(
   select 1 from public.shifts where client_id=target and status in('OPEN','CONFIRMED')
  ) then raise exception 'Cancel or complete open/confirmed shifts before archiving';end if;
  update public.clients set client_name=trim(payload->>'client_name'),guardian_id=guardian,address=trim(payload->>'address'),
   city=trim(payload->>'city'),state='MD',postal_code=trim(payload->>'postal_code'),service_tier=payload->>'service_tier',
   payer_type=payload->>'payer_type',hourly_bill_rate=(payload->>'hourly_bill_rate')::numeric,agency_fee_percent=fee,
   supervising_rn_name=rn.full_name,supervising_rn_id=rn.id,
   next_rn_supervisory_visit=nullif(payload->>'next_rn_supervisory_visit','')::date,
   home_safety_passed=coalesce((payload->>'home_safety_passed')::boolean,false),
   archived=coalesce((payload->>'archived')::boolean,false),care_recipient_profile_id=recipient_profile,
   service_latitude=(payload->>'service_latitude')::numeric,service_longitude=(payload->>'service_longitude')::numeric,
   geofence_radius_m=91,care_plan_summary=trim(coalesce(payload->>'care_plan_summary','')),care_plan_tasks=tasks
  where id=target;
 end if;
 select to_jsonb(c) into new_data from public.clients c where c.id=saved_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),saved_id,case when target is null then 'CLIENT_CREATED_V2' else 'CLIENT_UPDATED_V2' end,old_data,new_data);
 return saved_id;
end $$;

create or replace function public.orellis_v2_post_shifts(facility uuid,request jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();facility_row public.facilities;service_date text;setting text;bonus numeric;
begin
 perform 1 from public.profiles where id=actor and role='facility_don' and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied()
 then raise exception 'Active facility DON with account security verification required';end if;
 select * into facility_row from public.facilities
 where id=facility and don_user_id=actor and not archived for update;
 if not found then raise exception 'Authorized active facility DON required';end if;
 if jsonb_typeof(request) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(request) key where key not in('role','unit','dates','start','end','urgent'))
  or jsonb_typeof(request->'dates') is distinct from 'array'
  or jsonb_array_length(request->'dates') not between 1 and 7
  or (select count(*) from jsonb_array_elements_text(request->'dates'))
    is distinct from (select count(distinct value) from jsonb_array_elements_text(request->'dates'))
  or length(trim(request->>'unit')) not between 1 and 100
  or request->>'role' not in('RN','LPN','CNA','GNA')
  or jsonb_typeof(request->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, dates, and urgency';end if;
 perform (request->>'start')::time,(request->>'end')::time;
 bonus:=case when (request->>'urgent')::boolean then 4 else 0 end;
 setting:=case when lower(facility_row.facility_type) like '%hospital%' then 'HOSPITAL'
  when lower(facility_row.facility_type) like '%group%home%' then 'GROUP_HOME' else 'FACILITY' end;
 for service_date in select jsonb_array_elements_text(request->'dates') loop
  if service_date::date<(now() at time zone 'America/New_York')::date then raise exception 'Cannot post a past date';end if;
  insert into public.shifts(division,facility_id,care_setting,role_required,unit_or_care_type,
   shift_date,start_time,end_time,pay_rate,bill_rate,urgent_bonus,status,assigned_staff_id,floating_staff_id,
   is_posted_to_live_feed,is_demo,shift_type,urgent_callout)
  values('FACILITY',facility,setting,request->>'role',trim(request->>'unit'),service_date::date,
   request->>'start',request->>'end',0,0,bonus,'OPEN',null,null,true,false,'ONE_TIME',(request->>'urgent')::boolean);
 end loop;
end $$;

create or replace function public.orellis_facility_manage_posted_shift(
 target uuid,payload jsonb,cancel_request boolean default false
) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();shift_row public.shifts;service_date date;bonus numeric;
begin
 perform 1 from public.profiles where id=actor and role='facility_don' and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied()
 then raise exception 'Active facility DON with account security verification required';end if;
 select s.* into shift_row from public.shifts s join public.facilities f on f.id=s.facility_id
 where s.id=target and f.don_user_id=actor and not f.archived for update of s;
 if not found then raise exception 'Authorized facility shift required';end if;
 if shift_row.is_demo or shift_row.status<>'OPEN' or shift_row.assigned_staff_id is not null
  or not shift_row.is_posted_to_live_feed or exists(select 1 from public.evv_logs where shift_id=target)
 then raise exception 'Only your unassigned open live-feed shift can be changed';end if;
 if ((shift_row.shift_date+shift_row.start_time::time) at time zone 'America/New_York')<=now()
 then raise exception 'A started or past shift cannot be changed';end if;
 if cancel_request then
  update public.shifts set status='CANCELLED',is_posted_to_live_feed=false where id=target;return;
 end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) key where key not in('role','unit','dates','start','end','urgent'))
  or jsonb_typeof(payload->'dates') is distinct from 'array' or jsonb_array_length(payload->'dates')<>1
  or length(trim(payload->>'unit')) not between 1 and 100
  or payload->>'role' not in('RN','LPN','CNA','GNA')
  or jsonb_typeof(payload->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, date, and urgency';end if;
 service_date:=(payload->'dates'->>0)::date;
 perform (payload->>'start')::time,(payload->>'end')::time;
 if ((service_date+(payload->>'start')::time) at time zone 'America/New_York')<=now()
 then raise exception 'Choose a future shift start';end if;
 bonus:=case when (payload->>'urgent')::boolean then 4 else 0 end;
 update public.shifts set role_required=payload->>'role',unit_or_care_type=trim(payload->>'unit'),
  shift_date=service_date,start_time=payload->>'start',end_time=payload->>'end',
  urgent_bonus=bonus,urgent_callout=(payload->>'urgent')::boolean where id=target;
end $$;

revoke all on function public.orellis_enforce_shift_contract_rates(),
 public.orellis_admin_save_facility_v2(uuid,jsonb,text),public.orellis_admin_save_client_v2(uuid,jsonb,text),
 public.orellis_v2_post_shifts(uuid,jsonb),public.orellis_facility_manage_posted_shift(uuid,jsonb,boolean)
 from public,anon,authenticated;
grant execute on function public.orellis_admin_save_facility_v2(uuid,jsonb,text),
 public.orellis_admin_save_client_v2(uuid,jsonb,text),public.orellis_v2_post_shifts(uuid,jsonb),
 public.orellis_facility_manage_posted_shift(uuid,jsonb,boolean) to authenticated;

-- Only untouched future OPEN feed shifts are aligned; assigned/completed history stays immutable.
update public.shifts s set pay_rate=s.pay_rate
where not s.is_demo and s.status='OPEN' and s.assigned_staff_id is null
 and s.is_posted_to_live_feed and s.shift_date>=(now() at time zone 'America/New_York')::date;

notify pgrst,'reload schema';
commit;
