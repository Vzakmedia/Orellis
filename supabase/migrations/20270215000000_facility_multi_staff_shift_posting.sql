begin;

-- One row per opening, so each slot can be claimed, cancelled or edited independently.
-- The existing single-post and single-shift edit RPCs are unchanged.
create or replace function public.orellis_facility_post_shift_openings(facility uuid, request jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=public.orellis_v2_me();
 facility_row public.facilities;
 service_dates date[];
 staff_needed integer;
 start_clock time;
 end_clock time;
 setting text;
 urgent boolean;
 posted_count integer;
begin
 perform 1 from public.profiles where id=actor and role='facility_don' and access_status='ACTIVE' for update;
 if not found or public.orellis_mfa_satisfied() is distinct from true then
  raise exception 'Active facility manager with account security verification required' using errcode='42501';
 end if;
 select * into facility_row from public.facilities where id=facility and public.orellis_v2_facility(id) and not archived for update;
 if not found then raise exception 'Authorized active facility manager required' using errcode='42501';end if;

 if jsonb_typeof(request) is distinct from 'object' then raise exception 'A shift request is required';end if;
 if exists(select 1 from jsonb_object_keys(request) as keys(key) where key not in ('role','unit','dates','start','end','urgent','staff_needed'))
  or coalesce(request->>'role','') not in ('RN','LPN','CNA','GNA')
  or coalesce(length(trim(request->>'unit')),0) not between 1 and 80
  or jsonb_typeof(request->'urgent') is distinct from 'boolean'
  or coalesce(request->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  or coalesce(request->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 then raise exception 'Review the shift role, unit, times, and urgency';end if;

 if jsonb_typeof(request->'staff_needed') is distinct from 'number'
  or coalesce(request->>'staff_needed','') !~ '^([1-9]|1[0-9]|20)$'
 then raise exception 'Enter between 1 and 20 staff per shift';end if;
 staff_needed:=(request->>'staff_needed')::integer;

 if jsonb_typeof(request->'dates') is distinct from 'array' then raise exception 'Select shift days';end if;
 if jsonb_array_length(request->'dates') not between 1 and 31 then raise exception 'Select between 1 and 31 shift days';end if;
 if jsonb_array_length(request->'dates') * staff_needed > 100 then raise exception 'Post at most 100 openings in one request';end if;
 if exists(select 1 from jsonb_array_elements_text(request->'dates') as dates(day) where day is null or day !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
  raise exception 'Use valid shift dates';
 end if;
 select array_agg(distinct day::date order by day::date) into service_dates from jsonb_array_elements_text(request->'dates') as dates(day);
 if cardinality(service_dates) <> jsonb_array_length(request->'dates') then raise exception 'Select each shift day only once';end if;
 if service_dates[cardinality(service_dates)] - service_dates[1] >= 31 then raise exception 'Choose a range of 31 calendar days or fewer';end if;

 start_clock:=(request->>'start')::time;
 end_clock:=(request->>'end')::time;
 if start_clock=end_clock then raise exception 'Start and end times must be different';end if;
 if exists(select 1 from unnest(service_dates) as dates(day) where ((day+start_clock) at time zone 'America/New_York') <= now()) then
  raise exception 'Every selected shift must start in the future (Eastern Time)';
 end if;
 urgent:=(request->>'urgent')::boolean;
 setting:=case when lower(facility_row.facility_type) like '%hospital%' then 'HOSPITAL'
  when lower(facility_row.facility_type) like '%group%home%' then 'GROUP_HOME' else 'FACILITY' end;

 insert into public.shifts(division,facility_id,care_setting,role_required,unit_or_care_type,shift_date,start_time,end_time,
  pay_rate,bill_rate,urgent_bonus,status,assigned_staff_id,floating_staff_id,is_posted_to_live_feed,is_demo,shift_type,urgent_callout)
 select 'FACILITY',facility,setting,request->>'role',trim(request->>'unit'),dates.day,request->>'start',request->>'end',
  0,0,case when urgent then 4 else 0 end,'OPEN',null,null,true,false,'ONE_TIME',urgent
 from unnest(service_dates) as dates(day)
 cross join generate_series(1,staff_needed) as openings(slot);
 get diagnostics posted_count = row_count;
 return posted_count;
end $$;

revoke all on function public.orellis_facility_post_shift_openings(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.orellis_facility_post_shift_openings(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
