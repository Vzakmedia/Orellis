-- Responsible parties may omit agency-approved tasks for one future visit.
begin;

alter table public.shifts add column if not exists care_plan_tasks_override jsonb;
alter table public.shifts add column if not exists care_plan_adjustment_note text;
alter table public.shifts add column if not exists care_plan_adjusted_by uuid references public.profiles(id);
alter table public.shifts add column if not exists care_plan_adjusted_at timestamptz;
alter table public.shifts drop constraint if exists shifts_care_plan_override_check;
alter table public.shifts add constraint shifts_care_plan_override_check check(
 care_plan_tasks_override is null or
 (jsonb_typeof(care_plan_tasks_override)='array' and jsonb_array_length(care_plan_tasks_override) between 1 and 30)
);

create or replace function public.orellis_effective_shift_care_tasks(target uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when jsonb_typeof(s.care_plan_tasks_override)='array' then
  coalesce((select jsonb_agg(task order by position)
   from jsonb_array_elements_text(s.care_plan_tasks_override) with ordinality chosen(task,position)
   where c.care_plan_tasks?task),'[]'::jsonb)
  else c.care_plan_tasks end
 from public.shifts s join public.clients c on c.id=s.client_id where s.id=target
$$;

create or replace function public.orellis_family_adjust_shift_care_plan(target uuid,selected_tasks jsonb,reason text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;c public.clients;task_count integer;unique_count integer;restoring_baseline boolean;
begin
 if actor is null or public.orellis_v2_role()<>'family' or not public.orellis_mfa_satisfied()
 then raise exception 'Active responsible family account with MFA required' using errcode='42501';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 if not found then raise exception 'Active responsible family account required' using errcode='42501';end if;
 select * into s from public.shifts where id=target for update;
 if s.id is null or s.client_id is null then raise exception 'Home-care shift not found';end if;
 select * into c from public.clients where id=s.client_id;
 if actor is distinct from c.guardian_id and actor is distinct from c.care_recipient_profile_id
 then raise exception 'Only the linked responsible party or care recipient may adjust this visit' using errcode='42501';end if;
 if jsonb_typeof(c.care_plan_tasks) is distinct from 'array' or jsonb_array_length(c.care_plan_tasks)=0
 then raise exception 'The agency must publish an active care plan before this visit can be adjusted';end if;
 if s.status not in('OPEN','CONFIRMED') or exists(select 1 from public.evv_logs where shift_id=s.id)
  or ((s.shift_date+s.start_time::time) at time zone 'America/New_York')<=now()
 then raise exception 'Only a future, unstarted visit can be adjusted';end if;
 if jsonb_typeof(selected_tasks) is distinct from 'array'
  or exists(select 1 from jsonb_array_elements(selected_tasks) item where jsonb_typeof(item)<>'string')
 then raise exception 'Choose a valid list of care-plan tasks';end if;
 select count(*),count(distinct value) into task_count,unique_count from jsonb_array_elements_text(selected_tasks);
 if task_count<1 or task_count>30 or task_count<>unique_count
  or exists(select 1 from jsonb_array_elements_text(selected_tasks) task where not(c.care_plan_tasks?task))
 then raise exception 'Choose one or more tasks from the agency-approved care plan';end if;
 restoring_baseline:=task_count=jsonb_array_length(c.care_plan_tasks);
 if not restoring_baseline and length(trim(coalesce(reason,''))) not between 5 and 1000
 then raise exception 'Explain why tasks are not needed for this visit';end if;
 update public.shifts set
  care_plan_tasks_override=case when restoring_baseline then null else selected_tasks end,
  care_plan_adjustment_note=case when restoring_baseline then null else trim(reason) end,
  care_plan_adjusted_by=case when restoring_baseline then null else actor end,
  care_plan_adjusted_at=case when restoring_baseline then null else now() end
 where id=s.id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'FAMILY_SHIFT_CARE_PLAN_ADJUSTED',
  jsonb_build_object('shift_id',s.id,'tasks',coalesce(s.care_plan_tasks_override,c.care_plan_tasks),'note',s.care_plan_adjustment_note),
  jsonb_build_object('shift_id',s.id,'tasks',selected_tasks,'note',case when restoring_baseline then null else trim(reason) end));
end $$;

create or replace function public.orellis_v2_save_evv(target uuid,payload jsonb,expected_revision integer)
returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;finishing boolean;
 meal_start timestamptz;meal_end timestamptz;meal integer;required_tasks jsonb:='[]'::jsonb;required_task text;
begin
 if actor is null or public.orellis_v2_role() not in('caregiver_cna','clinician_rn') or not public.orellis_mfa_satisfied()
 then raise exception 'Active clinician with MFA required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
 then raise exception 'Your confirmed assignment is required; completed visits are immutable';end if;
 select * into e from public.evv_logs where shift_id=target for update;
 if e.id is null then raise exception 'Clock in through verified shift start first';end if;
 if coalesce(e.revision,0)<>expected_revision then raise exception 'Visit changed on another device. Reload before editing';end if;
 if pg_column_size(payload)>600000 or coalesce(jsonb_typeof(payload->'tasks'),'null')<>'array'
  or length(coalesce(payload->>'note',''))>10000 or length(coalesce(payload->>'signatureImage',''))>500000
 then raise exception 'Invalid visit payload';end if;
 if exists(select 1 from jsonb_array_elements(payload->'tasks') t where jsonb_typeof(t)<>'string')
 then raise exception 'Task names must be text';end if;
 if public.orellis_v2_role()='caregiver_cna' then
  required_tasks:=public.orellis_effective_shift_care_tasks(target);
  if jsonb_typeof(required_tasks) is distinct from 'array' or jsonb_array_length(required_tasks)=0
  then raise exception 'The assigned shift needs an active care plan before visit documentation';end if;
  if exists(select 1 from jsonb_array_elements_text(payload->'tasks') submitted where not(required_tasks?submitted))
  then raise exception 'Visit contains a task outside this shift care plan';end if;
 end if;
 if payload?'vitals' and jsonb_typeof(payload->'vitals')<>'object' then raise exception 'Vitals must be an object';end if;
 if coalesce(payload->>'signatureImage','')<>'' and left(payload->>'signatureImage',22)<>'data:image/png;base64,'
 then raise exception 'Signature must be a PNG data image';end if;
 finishing:=coalesce((payload->>'end')::numeric,0)>0;meal_start:=e.meal_started_at;meal_end:=e.meal_ended_at;
 if coalesce((payload->>'mealStartedAt')::numeric,0)>0 and meal_start is null then meal_start:=now();end if;
 if coalesce((payload->>'mealEndedAt')::numeric,0)>0 and meal_start is not null and meal_end is null then meal_end:=now();end if;
 if finishing and meal_start is not null and meal_end is null then raise exception 'End the active meal break first';end if;
 meal:=case when meal_start is not null then floor(extract(epoch from(coalesce(meal_end,now())-meal_start))/60)::integer
  when coalesce((payload->>'meal')::boolean,false) then 30 else 0 end;
 if finishing then
  if length(trim(coalesce(payload->>'signature','')))=0 then raise exception 'Signer name required';end if;
  if public.orellis_v2_role()='caregiver_cna' then
   if length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Care note required';end if;
   for required_task in select value from jsonb_array_elements_text(required_tasks)
   loop if not(payload->'tasks'?required_task) then raise exception 'Complete every task in this shift care plan';end if;end loop;
  end if;
 end if;
 if finishing and now()-e.clock_in_at<make_interval(mins=>meal) then raise exception 'Meal deduction exceeds elapsed shift time';end if;
 update public.evv_logs set tasks_completed=payload->'tasks',vitals=coalesce(payload->'vitals','{}'::jsonb),
  progress_note=payload->>'note',signer_name=case when finishing then payload->>'signature' else null end,
  signature_image=case when finishing then payload->>'signatureImage' else null end,
  signed_at=case when finishing then now() else null end,clock_out_at=case when finishing then now() else null end,
  meal_break_minutes=meal,meal_started_at=meal_start,meal_ended_at=meal_end,revision=e.revision+1
 where id=e.id returning * into e;
 if finishing then update public.shifts set status='COMPLETED' where id=target;end if;
 return e;
end $$;

revoke all on function public.orellis_effective_shift_care_tasks(uuid),
 public.orellis_family_adjust_shift_care_plan(uuid,jsonb,text),
 public.orellis_v2_save_evv(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.orellis_family_adjust_shift_care_plan(uuid,jsonb,text),
 public.orellis_v2_save_evv(uuid,jsonb,integer) to authenticated;
notify pgrst,'reload schema';
commit;
