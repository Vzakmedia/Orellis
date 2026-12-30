-- Immediate, generic activity notifications for the full shift lifecycle.
-- External email remains subject to the existing privacy gate, approved template,
-- recipient preference, rate limits, Resend configuration, and scheduler deployment.
begin;

alter table public.orellis_notification_rules
  drop constraint if exists orellis_notification_rules_key_check;
alter table public.orellis_notification_rules
  add constraint orellis_notification_rules_key_check check(key in(
    'SHIFT_24H','SHIFT_2H','CLOCK_IN_15M','RN_VISIT_72H','RN_VISIT_24H',
    'CREDENTIAL_30D','CREDENTIAL_14D','CREDENTIAL_7D','CREDENTIAL_1D',
    'UNCOVERED_24H','UNCOVERED_4H','UNCOVERED_1H',
    'NEW_SHIFT_POSTED','SHIFT_ASSIGNED','SHIFT_START','SHIFT_CALLOUT',
    'CLOCK_IN_RECORDED','CLOCK_OUT_RECORDED','TIMECARD_APPROVED'
  ));
alter table public.orellis_notification_rules
  drop constraint if exists orellis_notification_rules_kind_check;
alter table public.orellis_notification_rules
  add constraint orellis_notification_rules_kind_check check(kind in(
    'SHIFT','CLOCK_IN','RN_VISIT','CREDENTIAL','UNCOVERED_SHIFT',
    'NEW_SHIFT','SHIFT_ASSIGNMENT','SHIFT_START','SHIFT_CALLOUT',
    'CLOCK_IN_EVENT','CLOCK_OUT_EVENT','TIMECARD'
  ));

insert into public.orellis_notification_rules(key,kind,lead_minutes,email_enabled,sms_enabled) values
 ('NEW_SHIFT_POSTED','NEW_SHIFT',1,true,false),
 ('SHIFT_ASSIGNED','SHIFT_ASSIGNMENT',1,true,false),
 ('SHIFT_START','SHIFT_START',1,true,false),
 ('SHIFT_CALLOUT','SHIFT_CALLOUT',1,true,false),
 ('CLOCK_IN_RECORDED','CLOCK_IN_EVENT',1,true,false),
 ('CLOCK_OUT_RECORDED','CLOCK_OUT_EVENT',1,true,false),
 ('TIMECARD_APPROVED','TIMECARD',1,true,false)
on conflict(key) do update set enabled=true,email_enabled=true,updated_at=now();

create or replace function public.orellis_notify_shift_accounts(
  shift_row public.shifts,
  notification_rule text,
  notification_title text,
  include_staff boolean default true,
  include_admin boolean default true
) returns void
language plpgsql
security definer
set search_path=''
as $$
begin
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select recipient.profile_id,notification_rule,shift_row.id,notification_title,
  case when p.role='admin' then '/admin' else '/workspace' end,now()
 from (
  select shift_row.assigned_staff_id as profile_id where include_staff
  union select shift_row.previous_staff_id where include_staff
  union select c.guardian_id from public.clients c where c.id=shift_row.client_id
  union select c.care_recipient_profile_id from public.clients c where c.id=shift_row.client_id
  union select f.don_user_id from public.facilities f where f.id=shift_row.facility_id
  union select a.id from public.profiles a where include_admin and a.role='admin'
 ) recipient
 join public.profiles p on p.id=recipient.profile_id and p.access_status='ACTIVE'
 where recipient.profile_id is not null
 on conflict(profile_id,rule_key,source_id) do nothing;
end
$$;

create or replace function public.orellis_shift_activity_notifications()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
 posted_now boolean;
 assigned_now boolean;
 called_out_now boolean;
 approved_now boolean;
begin
 if new.is_demo then return new; end if;
 posted_now:=new.status='OPEN' and new.assigned_staff_id is null and new.is_posted_to_live_feed
  and (tg_op='INSERT' or not coalesce(old.is_posted_to_live_feed,false)
   or old.status is distinct from new.status or old.assigned_staff_id is not null);
 assigned_now:=new.status='CONFIRMED' and new.assigned_staff_id is not null
  and (tg_op='INSERT' or old.assigned_staff_id is distinct from new.assigned_staff_id or old.status is distinct from new.status);
 called_out_now:=new.call_out_reported_at is not null
  and (tg_op='INSERT' or old.call_out_reported_at is distinct from new.call_out_reported_at);
 approved_now:=new.status='APPROVED' and (tg_op='INSERT' or old.status is distinct from new.status);

 if posted_now and ((new.shift_date+new.start_time::time) at time zone 'America/New_York')>now() then
  insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
  select p.id,'NEW_SHIFT_POSTED',new.id,
   'A new eligible shift is available. Open the secure shift feed for details.','/workspace',now()
  from public.profiles p
  where p.access_status='ACTIVE'
   and ((p.role='clinician_rn' and upper(new.role_required)='RN')
    or (p.role='caregiver_cna' and upper(new.role_required) in('CNA','GNA')))
   and p.id is distinct from new.previous_staff_id
   and p.id is distinct from new.call_out_reported_by
  on conflict(profile_id,rule_key,source_id) do nothing;
 end if;
 if assigned_now then
  perform public.orellis_notify_shift_accounts(new,'SHIFT_ASSIGNED',
   'A shift assignment was confirmed. Open the secure schedule for details.',true,true);
 end if;
 if called_out_now then
  perform public.orellis_notify_shift_accounts(new,'SHIFT_CALLOUT',
   'A shift coverage status changed. Open secure scheduling for details.',true,true);
 end if;
 if approved_now then
  perform public.orellis_notify_shift_accounts(new,'TIMECARD_APPROVED',
   'Approved shift hours are available. Open the secure workspace for details.',true,true);
 end if;
 return new;
end
$$;

drop trigger if exists orellis_shift_activity_notifications on public.shifts;
create trigger orellis_shift_activity_notifications
after insert or update of status,assigned_staff_id,is_posted_to_live_feed,call_out_reported_at on public.shifts
for each row execute function public.orellis_shift_activity_notifications();

create or replace function public.orellis_evv_activity_notifications()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
 shift_row public.shifts;
begin
 select * into shift_row from public.shifts where id=new.shift_id;
 if not found or shift_row.is_demo then return new; end if;
 if new.clock_in_at is not null and (tg_op='INSERT' or old.clock_in_at is null) then
  perform public.orellis_notify_shift_accounts(shift_row,'CLOCK_IN_RECORDED',
   'A scheduled shift clock-in was recorded. Open the secure workspace for status.',true,true);
 end if;
 if new.clock_out_at is not null and (tg_op='INSERT' or old.clock_out_at is null) then
  perform public.orellis_notify_shift_accounts(shift_row,'CLOCK_OUT_RECORDED',
   'A scheduled shift clock-out was recorded. Open the secure workspace for status.',true,true);
 end if;
 return new;
end
$$;

drop trigger if exists orellis_evv_activity_notifications on public.evv_logs;
create trigger orellis_evv_activity_notifications
after insert or update of clock_in_at,clock_out_at on public.evv_logs
for each row execute function public.orellis_evv_activity_notifications();

create or replace function public.orellis_generate_shift_start_notifications()
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare generated integer;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501'; end if;
 with candidates as(
  select s.* from public.shifts s
  where not s.is_demo and s.status='CONFIRMED' and s.assigned_staff_id is not null
   and ((s.shift_date+s.start_time::time) at time zone 'America/New_York')
    between now()-interval '6 hours' and now()+interval '31 days'
 ), recipients as(
  select s.id source_id,s.assigned_staff_id profile_id from candidates s
  union select s.id,c.guardian_id from candidates s join public.clients c on c.id=s.client_id
  union select s.id,c.care_recipient_profile_id from candidates s join public.clients c on c.id=s.client_id
  union select s.id,f.don_user_id from candidates s join public.facilities f on f.id=s.facility_id
  union select s.id,p.id from candidates s cross join public.profiles p where p.role='admin'
 ), inserted as(
  insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
  select r.profile_id,'SHIFT_START',s.id,
   'A scheduled shift is starting. Open the secure workspace for current status.',
   case when p.role='admin' then '/admin' else '/workspace' end,
   ((s.shift_date+s.start_time::time) at time zone 'America/New_York')
  from recipients r join candidates s on s.id=r.source_id
  join public.profiles p on p.id=r.profile_id and p.access_status='ACTIVE'
  where r.profile_id is not null
  on conflict(profile_id,rule_key,source_id) do nothing
  returning 1
 ) select count(*) into generated from inserted;
 return generated;
end
$$;

create or replace function public.orellis_my_notifications() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',n.id,'kind',r.kind,'title',n.title,'scheduled_for',n.scheduled_for,
  'read',n.read_at is not null,'action_path',n.action_path
 ) order by n.scheduled_for desc),'[]'::jsonb)
 from (select * from public.orellis_notifications
  where profile_id=public.orellis_v2_me() and scheduled_for<=now()
   and status in('SCHEDULED','DELIVERED','READ')
  order by scheduled_for desc limit 100) n
 join public.orellis_notification_rules r on r.key=n.rule_key
$$;

create or replace function public.orellis_mark_notifications_read(targets uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.orellis_v2_me() is null or cardinality(targets) not between 1 and 100 then
  raise exception 'Active account and 1–100 notifications required';
 end if;
 update public.orellis_notifications set
  status=case when status='SCHEDULED' then 'SCHEDULED' else 'READ' end,
  read_at=coalesce(read_at,now())
 where id=any(targets) and profile_id=public.orellis_v2_me()
  and scheduled_for<=now() and status in('SCHEDULED','DELIVERED','READ');
end
$$;

revoke all on function public.orellis_notify_shift_accounts(public.shifts,text,text,boolean,boolean),
 public.orellis_shift_activity_notifications(),public.orellis_evv_activity_notifications(),
 public.orellis_generate_shift_start_notifications() from public,anon,authenticated;
grant execute on function public.orellis_generate_shift_start_notifications() to service_role;

notify pgrst,'reload schema';
commit;
