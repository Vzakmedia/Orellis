-- Facility DON shift requests must use the same explicit live-feed contract as
-- administrator-posted shifts. Apply after the dispatch and DON-link repairs.
begin;

-- Repair eligible OPEN requests created by the earlier facility posting RPC.
update public.shifts
set is_posted_to_live_feed=true
where assigned_staff_id is null
 and status='OPEN'
 and not is_demo
 and not is_posted_to_live_feed;

create or replace function public.orellis_v2_post_shifts(facility uuid,request jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=public.orellis_v2_me();
 facility_row public.facilities;
 service_date text;
 setting text;
 base numeric;
 bonus numeric;
 wage numeric;
 billing numeric;
begin
 perform 1 from public.profiles
 where id=actor and role='facility_don' and access_status='ACTIVE'
 for update;
 if not found or not public.orellis_mfa_satisfied()
 then raise exception 'Active facility DON with account security verification required';end if;

 select * into facility_row from public.facilities
 where id=facility and don_user_id=actor and not archived
 for update;
 if not found then raise exception 'Authorized active facility DON required';end if;

 if jsonb_typeof(request) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(request) key
   where key not in('role','unit','dates','start','end','urgent','pay','bill'))
  or jsonb_typeof(request->'dates') is distinct from 'array'
  or jsonb_array_length(request->'dates') not between 1 and 7
  or (select count(*) from jsonb_array_elements_text(request->'dates'))
    is distinct from (select count(distinct value) from jsonb_array_elements_text(request->'dates'))
  or length(trim(request->>'unit')) not between 1 and 100
  or request->>'role' not in('RN','LPN','CNA','GNA','Med Tech')
  or jsonb_typeof(request->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, dates, and urgency';end if;

 perform (request->>'start')::time,(request->>'end')::time;
 bonus:=case when (request->>'urgent')::boolean then 4 else 0 end;
 base:=case request->>'role'
  when 'RN' then facility_row.rn_bill_rate
  when 'LPN' then facility_row.lpn_bill_rate
  when 'CNA' then facility_row.cna_bill_rate
  else (request->>'bill')::numeric-bonus end;
 billing:=base+bonus;
 wage:=(request->>'pay')::numeric+bonus;
 if base is null or base<=0 or wage is null or wage<=0 or wage>billing or billing>999
  or abs(billing-(request->>'bill')::numeric)>0.005
 then raise exception 'Rates must match the facility contract and pay must not exceed bill rate';end if;

 setting:=case
  when lower(facility_row.facility_type) like '%hospital%' then 'HOSPITAL'
  when lower(facility_row.facility_type) like '%group%home%' then 'GROUP_HOME'
  else 'FACILITY' end;

 for service_date in select jsonb_array_elements_text(request->'dates') loop
  if service_date::date<(now() at time zone 'America/New_York')::date
  then raise exception 'Cannot post a past date';end if;
  insert into public.shifts(
   division,facility_id,care_setting,role_required,unit_or_care_type,
   shift_date,start_time,end_time,pay_rate,bill_rate,urgent_bonus,status,
   assigned_staff_id,floating_staff_id,is_posted_to_live_feed,is_demo,
   shift_type,urgent_callout
  ) values(
   'FACILITY',facility,setting,request->>'role',trim(request->>'unit'),
   service_date::date,request->>'start',request->>'end',wage,billing,bonus,'OPEN',
   null,null,true,false,'ONE_TIME',(request->>'urgent')::boolean
  );
 end loop;
end $$;

revoke all on function public.orellis_v2_post_shifts(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.orellis_v2_post_shifts(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
