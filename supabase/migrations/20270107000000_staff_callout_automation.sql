-- Staff self-service call-out automation.
-- Keeps the established two-hour notice policy, immediately reopens coverage,
-- cancels stale staff reminders, and records the event for administrator review.
begin;

alter table public.shifts add column if not exists call_out_reported_at timestamptz;
alter table public.shifts add column if not exists call_out_reported_by uuid references public.profiles(id);
alter table public.shifts add column if not exists call_out_notice_minutes integer;
alter table public.shifts add column if not exists call_out_late_notice boolean;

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

 before_data:=to_jsonb(shift_row);
 update public.shifts set
  previous_staff_id=assigned_staff_id,
  assigned_staff_id=null,
  floating_staff_id=null,
  status='OPEN',
  is_posted_to_live_feed=true,
  call_out_reason=reason,
  call_out_reported_at=now(),
  call_out_reported_by=actor,
  call_out_notice_minutes=notice_minutes,
  call_out_late_notice=late_notice,
  urgent_callout=true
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
 return jsonb_build_object('notice_minutes',notice_minutes,'late_notice',late_notice);
end $$;

-- Keep claiming atomic with the posted-feed constraint and prevent older clients
-- from bypassing the audited call-out workflow through cancel_claim=true.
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
 update public.shifts set assigned_staff_id=actor,status='CONFIRMED',is_posted_to_live_feed=false where id=target;
end $$;

revoke all on function public.orellis_staff_report_callout(uuid,text,boolean),
 public.orellis_v2_claim_shift(uuid,boolean) from public,anon,authenticated;
grant execute on function public.orellis_staff_report_callout(uuid,text,boolean),
 public.orellis_v2_claim_shift(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
