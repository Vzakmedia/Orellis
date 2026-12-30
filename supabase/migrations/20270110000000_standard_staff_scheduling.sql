-- Standard staff scheduling: selected weekdays, explicit off-dates, and
-- long-term permanent direct assignments with dated EVV occurrences.
begin;

alter table public.shifts add column if not exists schedule_weekdays smallint[];
alter table public.shifts add column if not exists schedule_off_dates date[] not null default '{}';
alter table public.shifts add column if not exists permanent_assignment boolean not null default false;

-- Remove the legacy DAILY/WEEKLY-only constraint before converting existing
-- recurring rows to the selected-weekday representation.
alter table public.shifts drop constraint if exists shifts_recurrence_pattern_check;
update public.shifts
set schedule_weekdays=array[extract(isodow from shift_date)::smallint],
 recurrence_pattern='WEEKDAYS'
where shift_type='RECURRING' and schedule_weekdays is null;
update public.shifts set recurrence_pattern='WEEKDAYS'
where shift_type='RECURRING' and recurrence_pattern is distinct from 'WEEKDAYS';

alter table public.shifts drop constraint if exists shifts_shift_type_check;
alter table public.shifts add constraint shifts_shift_type_check
 check(shift_type in('ONE_TIME','RECURRING','PERMANENT'));
alter table public.shifts drop constraint if exists shifts_recurrence_period_check;
alter table public.shifts add constraint shifts_recurrence_period_check check(
 (shift_type='ONE_TIME' and recurrence_end_date is null and not permanent_assignment)
 or
 (shift_type='RECURRING' and recurrence_end_date is not null
  and recurrence_end_date>=shift_date and recurrence_end_date<=shift_date+1826
  and not permanent_assignment)
 or
 (shift_type='PERMANENT' and recurrence_end_date is null and permanent_assignment)
);
alter table public.shifts add constraint shifts_recurrence_pattern_check check(
 (shift_type='ONE_TIME' and recurrence_pattern is null)
 or
 (shift_type in('RECURRING','PERMANENT') and recurrence_pattern='WEEKDAYS')
);
alter table public.shifts drop constraint if exists shifts_schedule_weekdays_check;
alter table public.shifts add constraint shifts_schedule_weekdays_check check(
 (shift_type='ONE_TIME' and schedule_weekdays is null)
 or
 (shift_type in('RECURRING','PERMANENT') and cardinality(schedule_weekdays) between 1 and 7
  and schedule_weekdays <@ array[1,2,3,4,5,6,7]::smallint[])
);

create or replace function public.orellis_admin_save_shift(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 shift_id uuid;first_id uuid;kind text;callout boolean;period_start date;period_end date;materialization_end date;
 occurrence date;group_id uuid;base_payload jsonb;before_classification jsonb;setting text;floating_id uuid;
 primary_id uuid;conflict_staff uuid;required_profile_role text;staff_member public.profiles;starts timestamptz;ends timestamptz;
 weekdays smallint[];off_dates date[];created_count integer:=0;permanent boolean;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_id','facility_id','assigned_staff_id','floating_staff_id','care_setting','role_required','unit_or_care_type',
   'shift_date','start_time','end_time','pay_rate','bill_rate','urgent_bonus','status','shift_type','urgent_callout',
   'recurrence_end_date','schedule_weekdays','schedule_off_dates'))
  or jsonb_typeof(payload->'shift_type') is distinct from 'string'
  or jsonb_typeof(payload->'urgent_callout') is distinct from 'boolean'
 then raise exception 'Shift classification is required';end if;

 kind:=payload->>'shift_type';callout:=(payload->>'urgent_callout')::boolean;setting:=payload->>'care_setting';
 floating_id:=nullif(payload->>'floating_staff_id','')::uuid;
 primary_id:=nullif(payload->>'assigned_staff_id','')::uuid;
 permanent:=kind='PERMANENT';
 if kind not in('ONE_TIME','RECURRING','PERMANENT') then raise exception 'Choose one-time, repeating, or permanent schedule';end if;
 if setting not in('FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE') then raise exception 'Choose a supported care setting';end if;
 if setting='PRIVATE_HOME_CARE' and(nullif(payload->>'client_id','') is null or nullif(payload->>'facility_id','') is not null)
 then raise exception 'Private home care requires one active home-care client';end if;
 if setting<>'PRIVATE_HOME_CARE' and(nullif(payload->>'facility_id','') is null or nullif(payload->>'client_id','') is not null)
 then raise exception 'Facility, hospital, and group-home shifts require one active facility partner';end if;
 if not callout and coalesce((payload->>'urgent_bonus')::numeric,0)<>0
 then raise exception 'Urgent bonus requires an urgent call-out shift';end if;

 period_start:=(payload->>'shift_date')::date;
 period_end:=nullif(payload->>'recurrence_end_date','')::date;
 select coalesce(array_agg(distinct day::smallint order by day::smallint),'{}'::smallint[]) into weekdays
 from jsonb_array_elements_text(coalesce(payload->'schedule_weekdays','[]'::jsonb)) item(day);
 select coalesce(array_agg(distinct day::date order by day::date),'{}'::date[]) into off_dates
 from jsonb_array_elements_text(coalesce(payload->'schedule_off_dates','[]'::jsonb)) item(day);
 if kind='ONE_TIME' then weekdays:=null;off_dates:='{}'::date[];end if;
 if kind='RECURRING' and(period_end is null or period_end<period_start or period_end>period_start+1826)
 then raise exception 'Repeating schedules require an end date no more than five years after the start';end if;
 if permanent and primary_id is null then raise exception 'Permanent schedules require one directly assigned staff member';end if;
 if kind<>'ONE_TIME' and(coalesce(cardinality(weekdays),0)<1 or exists(select 1 from unnest(weekdays) day where day not between 1 and 7))
 then raise exception 'Choose at least one valid working day';end if;
 materialization_end:=case when permanent then period_start+730 else coalesce(period_end,period_start) end;
 if exists(select 1 from unnest(off_dates) day where day<period_start or day>materialization_end)
 then raise exception 'Off-dates must fall inside the generated schedule period';end if;

 if floating_id is not null then
  if payload->>'status'<>'CONFIRMED' or primary_id is null then
   raise exception 'A floating caregiver is optional and can be added only to an assigned confirmed shift';
  end if;
  if floating_id=primary_id then raise exception 'Primary and floating staff must be different people';end if;
  required_profile_role:=case when payload->>'role_required'='RN' then 'clinician_rn' else 'caregiver_cna' end;
  select * into staff_member from public.profiles where id=floating_id for update;
  if staff_member.id is null or staff_member.role<>required_profile_role or staff_member.access_status<>'ACTIVE'
  then raise exception 'Floating staff must be an active clinician with the matching role';end if;
 end if;

 occurrence:=period_start;
 while occurrence<=materialization_end loop
  if (kind='ONE_TIME' or extract(isodow from occurrence)::integer=any(weekdays))
   and not occurrence=any(off_dates) then
   starts:=(occurrence+(payload->>'start_time')::time) at time zone 'America/New_York';
   ends:=(occurrence+(payload->>'end_time')::time) at time zone 'America/New_York';
   if ends<=starts then ends:=ends+interval '1 day';end if;
   foreach conflict_staff in array array[primary_id,floating_id] loop
    if conflict_staff is not null and exists(select 1 from public.shifts s where s.id is distinct from target
     and conflict_staff in(s.assigned_staff_id,s.floating_staff_id)
     and s.status in('CONFIRMED','COMPLETED','APPROVED')
     and tstzrange((s.shift_date+s.start_time::time) at time zone 'America/New_York',
      ((s.shift_date+s.end_time::time) at time zone 'America/New_York')+
       case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end,'[)')
      && tstzrange(starts,ends,'[)'))
    then raise exception 'Primary or floating staff already has an overlapping shift on %',occurrence;end if;
   end loop;
   created_count:=created_count+1;
  end if;
  occurrence:=occurrence+1;
 end loop;
 if created_count=0 then raise exception 'The selected working days and off-dates produce no shifts';end if;

 base_payload:=payload-array['shift_type','urgent_callout','recurrence_end_date','schedule_weekdays','schedule_off_dates',
  'care_setting','floating_staff_id'];
 if target is not null or kind='ONE_TIME' then
  if target is not null then select jsonb_build_object('shift_type',shift_type,'urgent_callout',urgent_callout,
   'recurrence_end_date',recurrence_end_date,'recurrence_pattern',recurrence_pattern,'schedule_weekdays',schedule_weekdays,
   'schedule_off_dates',schedule_off_dates,'permanent_assignment',permanent_assignment,'care_setting',care_setting,
   'floating_staff_id',floating_staff_id) into before_classification from public.shifts where id=target;end if;
  shift_id:=public.orellis_admin_save_operation('shifts',target,base_payload,expected_version);
  update public.shifts set shift_type=kind,urgent_callout=callout,recurrence_end_date=period_end,
   recurrence_pattern=case when kind='ONE_TIME' then null else 'WEEKDAYS' end,
   schedule_weekdays=weekdays,schedule_off_dates=off_dates,permanent_assignment=permanent,
   care_setting=setting,floating_staff_id=floating_id where id=shift_id;
  first_id:=shift_id;
 else
  group_id:=gen_random_uuid();occurrence:=period_start;
  while occurrence<=materialization_end loop
   if extract(isodow from occurrence)::integer=any(weekdays) and not occurrence=any(off_dates) then
    shift_id:=public.orellis_admin_save_operation('shifts',null,base_payload||jsonb_build_object('shift_date',occurrence),null);
    update public.shifts set shift_type=kind,urgent_callout=callout,
     recurrence_end_date=case when permanent then null else period_end end,recurrence_pattern='WEEKDAYS',
     recurrence_group_id=group_id,schedule_weekdays=weekdays,schedule_off_dates=off_dates,
     permanent_assignment=permanent,care_setting=setting,floating_staff_id=floating_id where id=shift_id;
    first_id:=coalesce(first_id,shift_id);
   end if;
   occurrence:=occurrence+1;
  end loop;
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),first_id,'STAFF_SCHEDULE_CREATED',coalesce(before_classification,'{}'::jsonb),
  jsonb_build_object('shift_type',kind,'care_setting',setting,'floating_staff_id',floating_id,
   'urgent_callout',callout,'schedule_start',period_start,'schedule_end',period_end,'schedule_weekdays',weekdays,
   'schedule_off_dates',off_dates,'permanent_assignment',permanent,'materialized_through',materialization_end,
   'recurrence_group_id',group_id));
 return first_id;
end $$;

create or replace function public.orellis_admin_dispatch_shift(
 target uuid,payload jsonb,expected_version text,dispatch_mode text
) returns uuid language plpgsql security definer set search_path='' as $$
declare shift_id uuid;clean jsonb;assigned uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if dispatch_mode not in('DIRECT_ASSIGN','LIVE_FEED') then raise exception 'Choose direct assignment or live shift feed';end if;
 assigned:=nullif(payload->>'assigned_staff_id','')::uuid;
 if dispatch_mode='DIRECT_ASSIGN' and assigned is null then raise exception 'Direct assignment requires a specific active staff member';end if;
 if payload->>'shift_type'='PERMANENT' and dispatch_mode<>'DIRECT_ASSIGN'
 then raise exception 'Permanent schedules must be directly assigned to one staff member';end if;
 clean:=payload-array['is_posted_to_live_feed','previous_staff_id','call_out_reason'];
 clean:=clean||case when dispatch_mode='DIRECT_ASSIGN'
  then jsonb_build_object('status','CONFIRMED','assigned_staff_id',assigned)
  else jsonb_build_object('status','OPEN','assigned_staff_id',null,'floating_staff_id',null) end;
 shift_id:=public.orellis_admin_save_shift(target,clean,expected_version);
 update public.shifts set is_posted_to_live_feed=dispatch_mode='LIVE_FEED',
  call_out_reason=case when dispatch_mode='DIRECT_ASSIGN' then null else call_out_reason end where id=shift_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),shift_id,case when dispatch_mode='DIRECT_ASSIGN' then 'SHIFT_DIRECTLY_ASSIGNED' else 'SHIFT_POSTED_TO_LIVE_FEED' end,
  '{}'::jsonb,jsonb_build_object('shift_id',shift_id,'dispatch_mode',dispatch_mode,'assigned_staff_id',assigned,
  'shift_type',payload->>'shift_type','schedule_weekdays',payload->'schedule_weekdays',
  'schedule_off_dates',payload->'schedule_off_dates'));
 return shift_id;
end $$;

revoke all on function public.orellis_admin_save_shift(uuid,jsonb,text),
 public.orellis_admin_dispatch_shift(uuid,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_shift(uuid,jsonb,text),
 public.orellis_admin_dispatch_shift(uuid,jsonb,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
