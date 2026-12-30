-- Administrator shift-feed posting with explicit care settings and optional floating staff.
begin;

alter table public.shifts add column if not exists care_setting text;
alter table public.shifts add column if not exists floating_staff_id uuid references public.profiles(id);

update public.shifts s
set care_setting=case
 when s.client_id is not null then 'PRIVATE_HOME_CARE'
 when exists(select 1 from public.facilities f where f.id=s.facility_id and lower(f.facility_type) like '%hospital%') then 'HOSPITAL'
 when exists(select 1 from public.facilities f where f.id=s.facility_id and lower(f.facility_type) like '%group%home%') then 'GROUP_HOME'
 else 'FACILITY'
end
where care_setting is null;

alter table public.shifts alter column care_setting set default 'FACILITY';
alter table public.shifts alter column care_setting set not null;
alter table public.shifts drop constraint if exists shifts_care_setting_check;
alter table public.shifts add constraint shifts_care_setting_check
 check(care_setting in('FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE'));
alter table public.shifts drop constraint if exists shifts_floating_staff_distinct;
alter table public.shifts add constraint shifts_floating_staff_distinct
 check(floating_staff_id is null or floating_staff_id is distinct from assigned_staff_id);

create index if not exists shifts_floating_schedule_idx
 on public.shifts(floating_staff_id,shift_date,start_time,id)
 where floating_staff_id is not null;

create or replace function public.orellis_v2_client(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.clients c where c.id=target and c.guardian_id=public.orellis_v2_me())
 or exists(select 1 from public.shifts s where s.client_id=target
  and public.orellis_v2_me() in(s.assigned_staff_id,s.floating_staff_id)) $$;

create or replace function public.orellis_v2_shift(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.shifts s where s.id=target and not s.is_demo and(
 s.assigned_staff_id=public.orellis_v2_me()
 or s.floating_staff_id=public.orellis_v2_me()
 or public.orellis_v2_facility(s.facility_id)
 or exists(select 1 from public.clients c where c.id=s.client_id
  and public.orellis_v2_me() in(c.guardian_id,c.care_recipient_profile_id))
 or(s.status='OPEN' and(
  (public.orellis_v2_role()='clinician_rn' and upper(s.role_required)='RN')
  or(public.orellis_v2_role()='caregiver_cna' and upper(s.role_required) in('CNA','GNA'))))
)) $$;

drop policy if exists orellis_assigned_responsible_party_read on public.profiles;
create policy orellis_assigned_responsible_party_read
on public.profiles for select to authenticated
using(
 access_status='ACTIVE'
 and exists(
  select 1 from public.clients c join public.shifts s on s.client_id=c.id
  where public.orellis_v2_me() in(s.assigned_staff_id,s.floating_staff_id)
   and s.status='CONFIRMED' and not s.is_demo
   and profiles.id in(c.guardian_id,c.care_recipient_profile_id)
 )
);

create or replace function public.orellis_admin_save_shift(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare shift_id uuid;first_id uuid;kind text;callout boolean;pattern text;period_end date;period_start date;
 occurrence date;step_days integer;group_id uuid;base_payload jsonb;before_classification jsonb;
 setting text;floating_id uuid;primary_id uuid;conflict_staff uuid;required_profile_role text;staff_member public.profiles;
 starts timestamptz;ends timestamptz;conflict_end date;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_id','facility_id','assigned_staff_id','floating_staff_id','care_setting','role_required','unit_or_care_type',
   'shift_date','start_time','end_time','pay_rate','bill_rate','urgent_bonus','status','shift_type','urgent_callout',
   'recurrence_end_date','recurrence_pattern'))
  or jsonb_typeof(payload->'shift_type') is distinct from 'string'
  or jsonb_typeof(payload->'urgent_callout') is distinct from 'boolean'
 then raise exception 'Shift classification is required';end if;

 kind:=payload->>'shift_type';callout:=(payload->>'urgent_callout')::boolean;
 pattern:=nullif(payload->>'recurrence_pattern','');setting:=payload->>'care_setting';
 floating_id:=nullif(payload->>'floating_staff_id','')::uuid;
 primary_id:=nullif(payload->>'assigned_staff_id','')::uuid;
 if kind not in('ONE_TIME','RECURRING') then raise exception 'Choose one-time or recurring shift';end if;
 if setting not in('FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE') then raise exception 'Choose a supported care setting';end if;
 if setting='PRIVATE_HOME_CARE' and(nullif(payload->>'client_id','') is null or nullif(payload->>'facility_id','') is not null)
 then raise exception 'Private home care requires one active home-care client';end if;
 if setting<>'PRIVATE_HOME_CARE' and(nullif(payload->>'facility_id','') is null or nullif(payload->>'client_id','') is not null)
 then raise exception 'Facility, hospital, and group-home shifts require one active facility partner';end if;
 if not callout and coalesce((payload->>'urgent_bonus')::numeric,0)<>0
 then raise exception 'Urgent bonus requires an urgent call-out shift';end if;

 period_start:=(payload->>'shift_date')::date;period_end:=nullif(payload->>'recurrence_end_date','')::date;
 if kind='ONE_TIME' and(period_end is not null or pattern is not null)
 then raise exception 'One-time shifts cannot have recurrence settings';end if;
 if kind='RECURRING' and(pattern not in('DAILY','WEEKLY') or period_end is null
  or period_end<period_start or period_end>period_start+366)
 then raise exception 'Recurring shifts require daily or weekly repeat and an end date through one year later';end if;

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

 step_days:=case when kind='RECURRING' then case pattern when 'DAILY' then 1 else 7 end else 1 end;
 conflict_end:=case when target is null and kind='RECURRING' then period_end else period_start end;
 occurrence:=period_start;
 while occurrence<=conflict_end loop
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
   then raise exception 'Primary or floating staff already has an overlapping shift';end if;
  end loop;
  occurrence:=occurrence+step_days;
 end loop;

 base_payload:=payload-array['shift_type','urgent_callout','recurrence_end_date','recurrence_pattern','care_setting','floating_staff_id'];
 if target is not null or kind='ONE_TIME' then
  if target is not null then select jsonb_build_object('shift_type',shift_type,'urgent_callout',urgent_callout,
   'recurrence_end_date',recurrence_end_date,'recurrence_pattern',recurrence_pattern,'care_setting',care_setting,
   'floating_staff_id',floating_staff_id) into before_classification from public.shifts where id=target;end if;
  shift_id:=public.orellis_admin_save_operation('shifts',target,base_payload,expected_version);
  update public.shifts set shift_type=kind,urgent_callout=callout,recurrence_end_date=period_end,
   recurrence_pattern=pattern,care_setting=setting,floating_staff_id=floating_id where id=shift_id;
  first_id:=shift_id;
 else
  group_id:=gen_random_uuid();occurrence:=period_start;
  while occurrence<=period_end loop
   shift_id:=public.orellis_admin_save_operation('shifts',null,base_payload||jsonb_build_object('shift_date',occurrence),null);
   update public.shifts set shift_type='RECURRING',urgent_callout=callout,recurrence_end_date=period_end,
    recurrence_pattern=pattern,recurrence_group_id=group_id,care_setting=setting,floating_staff_id=floating_id where id=shift_id;
   first_id:=coalesce(first_id,shift_id);occurrence:=occurrence+step_days;
  end loop;
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),first_id,'SHIFT_FEED_POSTED',coalesce(before_classification,'{}'::jsonb),
  jsonb_build_object('shift_type',kind,'care_setting',setting,'floating_staff_id',floating_id,
   'urgent_callout',callout,'recurrence_end_date',period_end,'recurrence_pattern',pattern,'recurrence_group_id',group_id));
 return first_id;
end $$;

alter table public.shifts replica identity full;
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
  and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='shifts')
 then alter publication supabase_realtime add table public.shifts;end if;
end $$;

revoke all on function public.orellis_admin_save_shift(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_shift(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
