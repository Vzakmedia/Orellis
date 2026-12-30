-- Care-plan task enforcement belongs only to private family home-care shifts.
-- Facility, hospital, and group-home EVV remains geofenced and signed without
-- requiring a client care plan that does not apply to those settings.
begin;

create or replace function public.orellis_v2_write_evv(
 target uuid,payload jsonb,expected_revision integer,allow_finish boolean
) returns public.evv_logs language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();s public.shifts;e public.evv_logs;finishing boolean;
 meal_start timestamptz;meal_end timestamptz;meal integer;required_tasks jsonb:='[]'::jsonb;required_task text;
 private_home boolean;
begin
 if actor is null or public.orellis_v2_role() not in('caregiver_cna','clinician_rn') or not public.orellis_mfa_satisfied()
 then raise exception 'Active clinician with MFA required';end if;
 perform 1 from public.profiles where id=actor and access_status='ACTIVE' for update;
 select * into s from public.shifts where id=target for update;
 if not found or s.is_demo or s.assigned_staff_id is distinct from actor or s.status<>'CONFIRMED'
 then raise exception 'Your confirmed assignment is required; completed visits are immutable';end if;
 private_home:=s.care_setting='PRIVATE_HOME_CARE';
 select * into e from public.evv_logs where shift_id=target for update;
 if e.id is null then raise exception 'Clock in through verified shift start first';end if;
 if coalesce(e.revision,0)<>expected_revision then raise exception 'Visit changed on another device. Reload before editing';end if;
 if pg_column_size(payload)>600000 or coalesce(jsonb_typeof(payload->'tasks'),'null')<>'array'
  or length(coalesce(payload->>'note',''))>10000 or length(coalesce(payload->>'signatureImage',''))>500000
 then raise exception 'Invalid visit payload';end if;
 if exists(select 1 from jsonb_array_elements(payload->'tasks') t where jsonb_typeof(t)<>'string')
 then raise exception 'Task names must be text';end if;
 if public.orellis_v2_role()='caregiver_cna' and private_home then
  required_tasks:=public.orellis_effective_shift_care_tasks(target);
  if jsonb_typeof(required_tasks) is distinct from 'array' or jsonb_array_length(required_tasks)=0
  then raise exception 'The assigned private home-care shift needs an active care plan before visit documentation';end if;
  if exists(select 1 from jsonb_array_elements_text(payload->'tasks') submitted where not(required_tasks?submitted))
  then raise exception 'Visit contains a task outside this shift care plan';end if;
 end if;
 if payload?'vitals' and jsonb_typeof(payload->'vitals')<>'object' then raise exception 'Vitals must be an object';end if;
 if coalesce(payload->>'signatureImage','')<>'' and left(payload->>'signatureImage',22)<>'data:image/png;base64,'
 then raise exception 'Signature must be a PNG data image';end if;
 finishing:=coalesce((payload->>'end')::numeric,0)>0;
 if finishing and not allow_finish
 then raise exception 'Clock-out requires a fresh verified location through the secure clock-out action';end if;
 meal_start:=e.meal_started_at;meal_end:=e.meal_ended_at;
 if coalesce((payload->>'mealStartedAt')::numeric,0)>0 and meal_start is null then meal_start:=now();end if;
 if coalesce((payload->>'mealEndedAt')::numeric,0)>0 and meal_start is not null and meal_end is null then meal_end:=now();end if;
 if finishing and meal_start is not null and meal_end is null then raise exception 'End the active meal break first';end if;
 meal:=case when meal_start is not null then floor(extract(epoch from(coalesce(meal_end,now())-meal_start))/60)::integer
  when coalesce((payload->>'meal')::boolean,false) then 30 else 0 end;
 if finishing then
  if length(trim(coalesce(payload->>'signature','')))=0 then raise exception 'Signer name required';end if;
  if public.orellis_v2_role()='caregiver_cna' and private_home then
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

revoke all on function public.orellis_v2_write_evv(uuid,jsonb,integer,boolean) from public,anon,authenticated;
grant execute on function public.orellis_v2_write_evv(uuid,jsonb,integer,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
