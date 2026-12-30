-- Idempotently align the admin shift RPC with the current one-time and recurring form.
-- This migration is safe to run after the earlier operations and recurrence migrations.
begin;

alter table public.shifts add column if not exists shift_type text not null default 'ONE_TIME';
alter table public.shifts add column if not exists urgent_callout boolean not null default false;
alter table public.shifts add column if not exists recurrence_end_date date;
alter table public.shifts add column if not exists recurrence_pattern text;
alter table public.shifts add column if not exists recurrence_group_id uuid;

update public.shifts set recurrence_pattern='WEEKLY'
where shift_type='RECURRING' and recurrence_pattern is null;
update public.shifts set recurrence_end_date=shift_date
where shift_type='RECURRING' and recurrence_end_date is null;
update public.shifts set recurrence_end_date=null,recurrence_pattern=null
where shift_type='ONE_TIME';

alter table public.shifts drop constraint if exists shifts_shift_type_check;
alter table public.shifts add constraint shifts_shift_type_check
 check(shift_type in('ONE_TIME','RECURRING'));
alter table public.shifts drop constraint if exists shifts_recurrence_period_check;
alter table public.shifts add constraint shifts_recurrence_period_check check(
 (shift_type='ONE_TIME' and recurrence_end_date is null)
 or
 (shift_type='RECURRING' and recurrence_end_date is not null
  and recurrence_end_date>=shift_date and recurrence_end_date<=shift_date+366)
);
alter table public.shifts drop constraint if exists shifts_recurrence_pattern_check;
alter table public.shifts add constraint shifts_recurrence_pattern_check check(
 (shift_type='ONE_TIME' and recurrence_pattern is null)
 or
 (shift_type='RECURRING' and recurrence_pattern in('DAILY','WEEKLY'))
);

create or replace function public.orellis_admin_save_shift(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare shift_id uuid;first_id uuid;kind text;callout boolean;pattern text;period_end date;period_start date;
 occurrence date;step_days integer;group_id uuid;base_payload jsonb;before_classification jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_id','facility_id','assigned_staff_id','role_required','unit_or_care_type','shift_date','start_time','end_time',
   'pay_rate','bill_rate','urgent_bonus','status','shift_type','urgent_callout','recurrence_end_date','recurrence_pattern'))
  or jsonb_typeof(payload->'shift_type') is distinct from 'string'
  or jsonb_typeof(payload->'urgent_callout') is distinct from 'boolean'
 then raise exception 'Shift classification is required';end if;
 kind:=payload->>'shift_type';callout:=(payload->>'urgent_callout')::boolean;pattern:=nullif(payload->>'recurrence_pattern','');
 if kind not in('ONE_TIME','RECURRING') then raise exception 'Choose one-time or recurring shift';end if;
 if not callout and coalesce((payload->>'urgent_bonus')::numeric,0)<>0
 then raise exception 'Urgent bonus requires an urgent call-out shift';end if;
 period_start:=(payload->>'shift_date')::date;period_end:=nullif(payload->>'recurrence_end_date','')::date;
 if kind='ONE_TIME' and (period_end is not null or pattern is not null)
 then raise exception 'One-time shifts cannot have recurrence settings';end if;
 if kind='RECURRING' and (pattern not in('DAILY','WEEKLY') or period_end is null
  or period_end<period_start or period_end>period_start+366)
 then raise exception 'Recurring shifts require daily or weekly repeat and an end date through one year later';end if;
 base_payload:=payload-array['shift_type','urgent_callout','recurrence_end_date','recurrence_pattern'];
 if target is not null or kind='ONE_TIME' then
  if target is not null then
   select jsonb_build_object('shift_type',shift_type,'urgent_callout',urgent_callout,
    'recurrence_end_date',recurrence_end_date,'recurrence_pattern',recurrence_pattern)
   into before_classification from public.shifts where id=target;
  end if;
  shift_id:=public.orellis_admin_save_operation('shifts',target,base_payload,expected_version);
  update public.shifts set shift_type=kind,urgent_callout=callout,recurrence_end_date=period_end,
   recurrence_pattern=pattern where id=shift_id;
  first_id:=shift_id;
 else
  group_id:=gen_random_uuid();step_days:=case pattern when 'DAILY' then 1 else 7 end;occurrence:=period_start;
  while occurrence<=period_end loop
   shift_id:=public.orellis_admin_save_operation(
    'shifts',null,base_payload||jsonb_build_object('shift_date',occurrence),null
   );
   update public.shifts set shift_type='RECURRING',urgent_callout=callout,
    recurrence_end_date=period_end,recurrence_pattern=pattern,recurrence_group_id=group_id
   where id=shift_id;
   first_id:=coalesce(first_id,shift_id);occurrence:=occurrence+step_days;
  end loop;
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),first_id,'SHIFT_RECURRENCE_SAVED',coalesce(before_classification,'{}'::jsonb),
  jsonb_build_object('shift_type',kind,'urgent_callout',callout,'recurrence_end_date',period_end,
   'recurrence_pattern',pattern,'recurrence_group_id',group_id));
 return first_id;
end $$;

revoke all on function public.orellis_admin_save_shift(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_save_shift(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
