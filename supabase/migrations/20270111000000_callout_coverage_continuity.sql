-- Preserve scheduled visits through a primary caregiver call-out and record how
-- replacement coverage was obtained for family and facility workspaces.
begin;

alter table public.shifts add column if not exists call_out_coverage_source text;
alter table public.shifts drop constraint if exists shifts_call_out_coverage_source_check;
alter table public.shifts add constraint shifts_call_out_coverage_source_check
 check(call_out_coverage_source is null or call_out_coverage_source in('PENDING','FLOATING','LIVE_FEED'));

update public.shifts
set call_out_coverage_source=case
 when assigned_staff_id is null and status='OPEN' and is_posted_to_live_feed then 'PENDING'
 when assigned_staff_id is not null then 'LIVE_FEED'
 else call_out_coverage_source end
where call_out_reason is not null and call_out_coverage_source is null;

create or replace function public.orellis_staff_report_callout(
 target uuid,reason text,late_notice_acknowledged boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=public.orellis_v2_me();
 actor_role text:=public.orellis_v2_role();
 shift_row public.shifts;
 before_data jsonb;
 after_data jsonb;
 starts_at timestamptz;
 notice_minutes integer;
 late_notice boolean;
 replacement uuid;
 coverage_source text;
begin
 if actor is null or actor_role not in('caregiver_cna','clinician_rn')
  then raise exception 'Caregiver or RN authentication required';end if;
 perform 1 from public.profiles
 where id=actor and access_status='ACTIVE' and role=actor_role for update;
 if not found or not public.orellis_mfa_satisfied()
  then raise exception 'Active staff account with MFA required';end if;
 if reason not in('SICK_MEDICAL','EMERGENCY','SCHEDULE_CONFLICT')
  then raise exception 'Choose a supported call-out reason';end if;

 select * into shift_row from public.shifts where id=target for update;
 if not found or shift_row.is_demo or shift_row.assigned_staff_id is distinct from actor
  or shift_row.status<>'CONFIRMED'
  then raise exception 'Only your live confirmed primary assignment can be called out';end if;
 if exists(select 1 from public.evv_logs where shift_id=target and clock_in_at is not null)
  then raise exception 'A started or completed visit cannot be called out';end if;

 starts_at:=((shift_row.shift_date+shift_row.start_time::time) at time zone 'America/New_York');
 if starts_at<=now() then raise exception 'This shift has already started. Contact dispatch immediately.';end if;
 notice_minutes:=greatest(0,floor(extract(epoch from(starts_at-now()))/60)::integer);
 late_notice:=notice_minutes<120;
 if late_notice and not late_notice_acknowledged
  then raise exception 'This call-out is inside the established two-hour notice window. Acknowledge late notice to continue.';end if;

 replacement:=shift_row.floating_staff_id;
 coverage_source:=case when replacement is null then 'PENDING' else 'FLOATING' end;
 before_data:=to_jsonb(shift_row);
 update public.shifts set
  previous_staff_id=assigned_staff_id,
  assigned_staff_id=replacement,
  floating_staff_id=null,
  status=case when replacement is null then 'OPEN' else 'CONFIRMED' end,
  is_posted_to_live_feed=replacement is null,
  call_out_reason=reason,
  call_out_reported_at=now(),
  call_out_reported_by=actor,
  call_out_notice_minutes=notice_minutes,
  call_out_late_notice=late_notice,
  call_out_coverage_source=coverage_source,
  urgent_callout=replacement is null
 where id=target;

 if to_regclass('public.orellis_notifications') is not null
  and to_regclass('public.orellis_notification_rules') is not null then
  execute $cancel$
   update public.orellis_notifications n set status='CANCELED'
   from public.orellis_notification_rules r
   where n.rule_key=r.key and n.profile_id=$1 and n.source_id=$2
    and r.kind in('SHIFT','CLOCK_IN') and n.status='SCHEDULED'
  $cancel$ using actor,target;
 end if;

 select to_jsonb(s) into after_data from public.shifts s where s.id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,
  case when late_notice then 'STAFF_SHIFT_CALLOUT_LATE' else 'STAFF_SHIFT_CALLOUT_COMPLIANT' end,
  before_data,after_data);
 return jsonb_build_object(
  'notice_minutes',notice_minutes,
  'late_notice',late_notice,
  'coverage_source',coverage_source,
  'replacement_staff_id',replacement
 );
end $$;

create or replace function public.orellis_admin_report_callout(
 target uuid,reason text,urgent_bonus numeric
) returns void language plpgsql security definer set search_path='' as $$
declare
 shift_row public.shifts;
 before_data jsonb;
 after_data jsonb;
 replacement uuid;
 coverage_source text;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if reason not in('SICK_MEDICAL','EMERGENCY','SCHEDULE_CONFLICT','NO_SHOW')
  then raise exception 'Choose a supported call-out reason';end if;
 if urgent_bonus<0 or urgent_bonus>25 then raise exception 'Urgent pickup bonus must be between $0 and $25 per hour';end if;
 select * into shift_row from public.shifts where id=target for update;
 if not found or shift_row.is_demo or shift_row.assigned_staff_id is null or shift_row.status<>'CONFIRMED'
  then raise exception 'Only a live confirmed assigned shift can be re-posted';end if;
 if exists(select 1 from public.evv_logs where shift_id=target and clock_in_at is not null)
  then raise exception 'A started or completed visit cannot be re-posted';end if;

 replacement:=shift_row.floating_staff_id;
 coverage_source:=case when replacement is null then 'PENDING' else 'FLOATING' end;
 before_data:=to_jsonb(shift_row);
 update public.shifts set
  previous_staff_id=assigned_staff_id,
  assigned_staff_id=replacement,
  floating_staff_id=null,
  status=case when replacement is null then 'OPEN' else 'CONFIRMED' end,
  is_posted_to_live_feed=replacement is null,
  call_out_reason=reason,
  call_out_reported_at=now(),
  call_out_reported_by=public.orellis_v2_me(),
  call_out_coverage_source=coverage_source,
  urgent_callout=replacement is null,
  urgent_bonus=orellis_admin_report_callout.urgent_bonus
 where id=target;
 select to_jsonb(s) into after_data from public.shifts s where s.id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,
  case when replacement is null then 'SHIFT_CALL_OUT_REPOSTED' else 'SHIFT_FLOATING_COVERAGE_PROMOTED' end,
  before_data,after_data);
end $$;

create or replace function public.orellis_v2_claim_shift(target uuid,cancel_claim boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();r text:=public.orellis_v2_role();s public.shifts;
begin
 if actor is null or r not in('caregiver_cna','clinician_rn') then raise exception 'Clinician authentication required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found or not public.orellis_mfa_satisfied() then raise exception 'Active clinician with MFA required';end if;
 if cancel_claim then raise exception 'Use the audited staff call-out workflow to release a confirmed shift';end if;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo then raise exception 'Live shift not found';end if;
 if s.previous_staff_id=actor or s.call_out_reported_by=actor
  then raise exception 'You cannot reclaim a shift you called out from';end if;
 if exists(select 1 from public.shifts called
  where called.call_out_reported_by=actor and called.call_out_reported_at is not null
   and called.shift_date=s.shift_date and called.call_out_pickup_approved_at is null)
  then raise exception 'Administrator approval is required before claiming another shift on a call-out date';end if;
 if s.status<>'OPEN' or s.assigned_staff_id is not null or not s.is_posted_to_live_feed
  then raise exception 'Shift is no longer available in the live feed';end if;
 if not((r='clinician_rn' and upper(s.role_required)='RN') or(r='caregiver_cna' and upper(s.role_required) in('CNA','GNA')))
  then raise exception 'Role does not match this shift';end if;
 if ((s.shift_date+s.start_time::time) at time zone 'America/New_York')<=now()
  then raise exception 'This shift has already started';end if;
 if exists(select 1 from public.shifts other where other.assigned_staff_id=actor and other.status='CONFIRMED' and
  tsrange(other.shift_date+other.start_time::time,other.shift_date+other.end_time::time+
   case when other.end_time::time<=other.start_time::time then interval '1 day' else interval '0' end,'[)')
  && tsrange(s.shift_date+s.start_time::time,s.shift_date+s.end_time::time+
   case when s.end_time::time<=s.start_time::time then interval '1 day' else interval '0' end,'[)'))
  then raise exception 'This shift overlaps your confirmed schedule';end if;
 update public.shifts set
  assigned_staff_id=actor,
  status='CONFIRMED',
  is_posted_to_live_feed=false,
  call_out_coverage_source=case when call_out_reported_at is not null or call_out_reason is not null then 'LIVE_FEED' else null end
 where id=target;
end $$;

revoke all on function public.orellis_staff_report_callout(uuid,text,boolean),
 public.orellis_admin_report_callout(uuid,text,numeric),
 public.orellis_v2_claim_shift(uuid,boolean) from public,anon,authenticated;
grant execute on function public.orellis_staff_report_callout(uuid,text,boolean),
 public.orellis_admin_report_callout(uuid,text,numeric),
 public.orellis_v2_claim_shift(uuid,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
