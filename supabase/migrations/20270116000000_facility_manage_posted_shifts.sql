-- Facility DONs may edit or cancel only their own future, unassigned live-feed
-- requests. Claimed, started, completed, demo, and other-facility shifts fail closed.
begin;

create or replace function public.orellis_facility_manage_posted_shift(
 target uuid,payload jsonb,cancel_request boolean default false
) returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=public.orellis_v2_me();
 shift_row public.shifts;
 facility_row public.facilities;
 service_date date;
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

 select s.* into shift_row
 from public.shifts s join public.facilities f on f.id=s.facility_id
 where s.id=target and f.don_user_id=actor and not f.archived
 for update of s;
 if not found then raise exception 'Authorized facility shift required';end if;
 if shift_row.is_demo or shift_row.status<>'OPEN' or shift_row.assigned_staff_id is not null
  or not shift_row.is_posted_to_live_feed
  or exists(select 1 from public.evv_logs where shift_id=target)
 then raise exception 'Only your unassigned open live-feed shift can be changed';end if;
 if ((shift_row.shift_date+shift_row.start_time::time) at time zone 'America/New_York')<=now()
 then raise exception 'A started or past shift cannot be changed';end if;

 if cancel_request then
  update public.shifts
  set status='CANCELLED',is_posted_to_live_feed=false
  where id=target;
  return;
 end if;

 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) key
   where key not in('role','unit','dates','start','end','urgent','pay','bill'))
  or jsonb_typeof(payload->'dates') is distinct from 'array'
  or jsonb_array_length(payload->'dates')<>1
  or length(trim(payload->>'unit')) not between 1 and 100
  or payload->>'role' not in('RN','LPN','CNA','GNA','Med Tech')
  or jsonb_typeof(payload->'urgent') is distinct from 'boolean'
 then raise exception 'Review the shift role, unit, date, and urgency';end if;

 select * into facility_row from public.facilities where id=shift_row.facility_id for update;
 service_date:=(payload->'dates'->>0)::date;
 perform (payload->>'start')::time,(payload->>'end')::time;
 if ((service_date+(payload->>'start')::time) at time zone 'America/New_York')<=now()
 then raise exception 'Choose a future shift start';end if;

 bonus:=case when (payload->>'urgent')::boolean then 4 else 0 end;
 base:=case payload->>'role'
  when 'RN' then facility_row.rn_bill_rate
  when 'LPN' then facility_row.lpn_bill_rate
  when 'CNA' then facility_row.cna_bill_rate
  else (payload->>'bill')::numeric-bonus end;
 billing:=base+bonus;
 wage:=(payload->>'pay')::numeric+bonus;
 if base is null or base<=0 or wage is null or wage<=0 or wage>billing or billing>999
  or abs(billing-(payload->>'bill')::numeric)>0.005
 then raise exception 'Rates must match the facility contract and pay must not exceed bill rate';end if;

 update public.shifts set
  role_required=payload->>'role',
  unit_or_care_type=trim(payload->>'unit'),
  shift_date=service_date,
  start_time=payload->>'start',
  end_time=payload->>'end',
  pay_rate=wage,
  bill_rate=billing,
  urgent_bonus=bonus,
  urgent_callout=(payload->>'urgent')::boolean
 where id=target;
end $$;

revoke all on function public.orellis_facility_manage_posted_shift(uuid,jsonb,boolean)
 from public,anon,authenticated;
grant execute on function public.orellis_facility_manage_posted_shift(uuid,jsonb,boolean)
 to authenticated;
notify pgrst,'reload schema';
commit;
