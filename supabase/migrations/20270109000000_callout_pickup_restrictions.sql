-- Prevent staff from reclaiming a called-out shift or taking another shift on
-- that service date without a documented administrator approval.
begin;

alter table public.shifts add column if not exists call_out_pickup_approved_at timestamptz;
alter table public.shifts add column if not exists call_out_pickup_approved_by uuid references public.profiles(id);
alter table public.shifts add column if not exists call_out_pickup_approval_note text;
create index if not exists shifts_staff_callout_date_idx
 on public.shifts(call_out_reported_by,shift_date)
 where call_out_reported_at is not null;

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
 update public.shifts set assigned_staff_id=actor,status='CONFIRMED',is_posted_to_live_feed=false where id=target;
end $$;

create or replace function public.orellis_admin_set_callout_pickup_approval(
 staff uuid,callout_date date,approved boolean,note text
) returns void language plpgsql security definer set search_path='' as $$
declare approver uuid:=public.orellis_v2_me();before_data jsonb;after_data jsonb;
begin
 if not public.orellis_is_admin() or approver is null
  then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if callout_date is null or length(trim(coalesce(note,''))) not between 5 and 500
  then raise exception 'Call-out date and a 5–500 character approval note are required';end if;
 perform 1 from public.profiles where id=staff and role in('caregiver_cna','clinician_rn') for update;
 if not found then raise exception 'Caregiver or RN profile not found';end if;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.call_out_reported_at),'[]'::jsonb) into before_data
 from public.shifts s where s.call_out_reported_by=staff and s.call_out_reported_at is not null and s.shift_date=callout_date;
 if before_data='[]'::jsonb then raise exception 'No staff-reported call-out exists for this date';end if;
 update public.shifts set
  call_out_pickup_approved_at=case when approved then now() else null end,
  call_out_pickup_approved_by=case when approved then approver else null end,
  call_out_pickup_approval_note=trim(note)
 where call_out_reported_by=staff and call_out_reported_at is not null and shift_date=callout_date;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.call_out_reported_at),'[]'::jsonb) into after_data
 from public.shifts s where s.call_out_reported_by=staff and s.call_out_reported_at is not null and s.shift_date=callout_date;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),staff,case when approved then 'CALLOUT_DATE_PICKUP_APPROVED' else 'CALLOUT_DATE_PICKUP_APPROVAL_REVOKED' end,
  jsonb_build_object('callout_date',callout_date,'records',before_data),
  jsonb_build_object('callout_date',callout_date,'note',trim(note),'records',after_data));
end $$;

revoke all on function public.orellis_v2_claim_shift(uuid,boolean),
 public.orellis_admin_set_callout_pickup_approval(uuid,date,boolean,text) from public,anon,authenticated;
grant execute on function public.orellis_v2_claim_shift(uuid,boolean),
 public.orellis_admin_set_callout_pickup_approval(uuid,date,boolean,text) to authenticated;
notify pgrst,'reload schema';
commit;
