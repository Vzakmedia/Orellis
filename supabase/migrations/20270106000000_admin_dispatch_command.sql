-- Agency Admin & Dispatch Command: private assignments, live-feed posting,
-- dedicated care plans, and audited call-out escalation.
begin;

alter table public.shifts add column if not exists is_posted_to_live_feed boolean not null default false;
alter table public.shifts add column if not exists previous_staff_id uuid references public.profiles(id);
alter table public.shifts add column if not exists call_out_reason text;
alter table public.shifts drop constraint if exists shifts_call_out_reason_check;
alter table public.shifts add constraint shifts_call_out_reason_check
 check(call_out_reason is null or call_out_reason in('SICK_MEDICAL','EMERGENCY','SCHEDULE_CONFLICT','NO_SHOW'));

update public.shifts
set is_posted_to_live_feed=true
where assigned_staff_id is null and status='OPEN' and not is_demo;

alter table public.shifts drop constraint if exists shifts_live_feed_assignment_check;
alter table public.shifts add constraint shifts_live_feed_assignment_check
 check(not is_posted_to_live_feed or(assigned_staff_id is null and status='OPEN'));

create index if not exists shifts_live_feed_idx
 on public.shifts(is_posted_to_live_feed,shift_date,start_time,id)
 where is_posted_to_live_feed and assigned_staff_id is null and status='OPEN' and not is_demo;

alter table public.clients add column if not exists care_plan_title text not null default '';
alter table public.clients add column if not exists clinical_notes text not null default '';
alter table public.clients add column if not exists preferred_schedule text not null default '';

create or replace function public.orellis_admin_operations() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 return jsonb_build_object(
  'profiles',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.profiles t),'[]'::jsonb),
  'clients',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.clients t),'[]'::jsonb),
  'facilities',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.facilities t),'[]'::jsonb),
  'shifts',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object(
    '_version',md5(to_jsonb(t)::text),
    'operational_status',case
      when exists(select 1 from public.evv_logs e where e.shift_id=t.id and e.clock_in_at is not null and e.clock_out_at is null) then 'IN_PROGRESS'
      when exists(select 1 from public.evv_logs e where e.shift_id=t.id and e.clock_out_at is not null)
        or t.status in('COMPLETED','APPROVED') then 'COMPLETED'
      else t.status end
   )) from public.shifts t where not t.is_demo),'[]'::jsonb),
  'credentials',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.credentials t),'[]'::jsonb),
  'agency_content',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('_version',md5(to_jsonb(t)::text))) from public.agency_content t),'[]'::jsonb)
 );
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
 clean:=payload-array['is_posted_to_live_feed','previous_staff_id','call_out_reason'];
 clean:=clean||case when dispatch_mode='DIRECT_ASSIGN'
  then jsonb_build_object('status','CONFIRMED','assigned_staff_id',assigned)
  else jsonb_build_object('status','OPEN','assigned_staff_id',null,'floating_staff_id',null) end;
 shift_id:=public.orellis_admin_save_shift(target,clean,expected_version);
 update public.shifts set
  is_posted_to_live_feed=dispatch_mode='LIVE_FEED',
  call_out_reason=case when dispatch_mode='DIRECT_ASSIGN' then null else call_out_reason end
 where id=shift_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),shift_id,case when dispatch_mode='DIRECT_ASSIGN' then 'SHIFT_DIRECTLY_ASSIGNED' else 'SHIFT_POSTED_TO_LIVE_FEED' end,
  '{}'::jsonb,jsonb_build_object('shift_id',shift_id,'dispatch_mode',dispatch_mode,'assigned_staff_id',assigned));
 return shift_id;
end $$;

create or replace function public.orellis_admin_save_care_plan(
 target uuid,plan_title text,tasks text[],notes text,schedule text,expected_version text
) returns void language plpgsql security definer set search_path='' as $$
declare client_row public.clients;old_data jsonb;new_data jsonb;clean_tasks text[];
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 select * into client_row from public.clients where id=target for update;
 if not found then raise exception 'Care recipient not found';end if;
 old_data:=to_jsonb(client_row);
 if expected_version is distinct from md5(old_data::text) then raise exception 'Record changed. Refresh before saving again.';end if;
 select array_agg(distinct trim(task) order by trim(task)) into clean_tasks
 from unnest(tasks) task where length(trim(task)) between 2 and 150;
 if length(trim(plan_title)) not between 2 and 150 or coalesce(array_length(clean_tasks,1),0) not between 1 and 30
  or length(notes)>5000 or length(schedule)>1000
 then raise exception 'Care plan requires a title, 1 to 30 bounded tasks, and bounded instructions';end if;
 update public.clients set care_plan_title=trim(plan_title),care_plan_tasks=clean_tasks,
  clinical_notes=trim(notes),preferred_schedule=trim(schedule),
  care_plan_summary=trim(notes) where id=target;
 select to_jsonb(c) into new_data from public.clients c where c.id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'CARE_PLAN_UPDATED',old_data,new_data);
end $$;

create or replace function public.orellis_admin_report_callout(
 target uuid,reason text,urgent_bonus numeric
) returns void language plpgsql security definer set search_path='' as $$
declare shift_row public.shifts;before_data jsonb;after_data jsonb;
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
 before_data:=to_jsonb(shift_row);
 update public.shifts set previous_staff_id=assigned_staff_id,assigned_staff_id=null,floating_staff_id=null,
  status='OPEN',is_posted_to_live_feed=true,call_out_reason=reason,
  urgent_callout=true,urgent_bonus=orellis_admin_report_callout.urgent_bonus
 where id=target;
 select to_jsonb(s) into after_data from public.shifts s where s.id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'SHIFT_CALL_OUT_REPOSTED',before_data,after_data);
end $$;

create or replace function public.orellis_v2_shift(target uuid) returns boolean
language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.shifts s where s.id=target and not s.is_demo and(
 s.assigned_staff_id=public.orellis_v2_me()
 or s.floating_staff_id=public.orellis_v2_me()
 or public.orellis_v2_facility(s.facility_id)
 or exists(select 1 from public.clients c where c.id=s.client_id
  and public.orellis_v2_me() in(c.guardian_id,c.care_recipient_profile_id))
 or(s.status='OPEN' and s.assigned_staff_id is null and s.is_posted_to_live_feed and(
  (public.orellis_v2_role()='clinician_rn' and upper(s.role_required)='RN')
  or(public.orellis_v2_role()='caregiver_cna' and upper(s.role_required) in('CNA','GNA'))))
)) $$;

revoke all on function public.orellis_admin_dispatch_shift(uuid,jsonb,text,text),
 public.orellis_admin_save_care_plan(uuid,text,text[],text,text,text),
 public.orellis_admin_report_callout(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.orellis_admin_dispatch_shift(uuid,jsonb,text,text),
 public.orellis_admin_save_care_plan(uuid,text,text[],text,text,text),
 public.orellis_admin_report_callout(uuid,text,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
