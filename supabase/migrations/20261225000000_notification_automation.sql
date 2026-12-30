-- Governed reminder automation. Apply after shift, credential, SMS, email, and MFA migrations.
-- Provider delivery still requires the existing Edge Function to be redeployed and invoked every five minutes.
begin;

create table if not exists public.orellis_notification_rules(
 key text primary key check(key in(
  'SHIFT_24H','SHIFT_2H','CLOCK_IN_15M','RN_VISIT_72H','RN_VISIT_24H',
  'CREDENTIAL_30D','CREDENTIAL_14D','CREDENTIAL_7D','CREDENTIAL_1D',
  'UNCOVERED_24H','UNCOVERED_4H','UNCOVERED_1H')),
 kind text not null check(kind in('SHIFT','CLOCK_IN','RN_VISIT','CREDENTIAL','UNCOVERED_SHIFT')),
 lead_minutes integer not null check(lead_minutes between 1 and 43200),
 enabled boolean not null default true,
 email_enabled boolean not null default true,
 sms_enabled boolean not null default true,
 updated_at timestamptz not null default now()
);
insert into public.orellis_notification_rules(key,kind,lead_minutes,email_enabled,sms_enabled) values
 ('SHIFT_24H','SHIFT',1440,true,true),('SHIFT_2H','SHIFT',120,true,true),('CLOCK_IN_15M','CLOCK_IN',15,true,true),
 ('RN_VISIT_72H','RN_VISIT',4320,true,true),('RN_VISIT_24H','RN_VISIT',1440,true,true),
 ('CREDENTIAL_30D','CREDENTIAL',43200,true,false),('CREDENTIAL_14D','CREDENTIAL',20160,true,false),
 ('CREDENTIAL_7D','CREDENTIAL',10080,true,true),('CREDENTIAL_1D','CREDENTIAL',1440,true,true),
 ('UNCOVERED_24H','UNCOVERED_SHIFT',1440,false,false),('UNCOVERED_4H','UNCOVERED_SHIFT',240,false,false),
 ('UNCOVERED_1H','UNCOVERED_SHIFT',60,false,false)
on conflict(key) do nothing;

create table if not exists public.orellis_notifications(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id),
 rule_key text not null references public.orellis_notification_rules(key),
 source_id uuid not null,
 title text not null check(length(title) between 10 and 180),
 action_path text not null check(action_path in('/workspace','/admin')),
 scheduled_for timestamptz not null,
 status text not null default 'SCHEDULED' check(status in('SCHEDULED','DELIVERED','READ','CANCELED')),
 delivered_at timestamptz,
 read_at timestamptz,
 created_at timestamptz not null default now(),
 unique(profile_id,rule_key,source_id)
);
create index if not exists orellis_notifications_inbox on public.orellis_notifications(profile_id,scheduled_for desc);
create index if not exists orellis_notifications_due on public.orellis_notifications(scheduled_for) where status='SCHEDULED';
alter table public.orellis_notification_rules enable row level security;
alter table public.orellis_notifications enable row level security;
revoke all on public.orellis_notification_rules,public.orellis_notifications from public,anon,authenticated;
grant select on public.orellis_notifications to authenticated;
drop policy if exists orellis_own_notifications on public.orellis_notifications;
create policy orellis_own_notifications on public.orellis_notifications for select to authenticated
 using(profile_id=public.orellis_v2_me());

create or replace function public.orellis_my_notifications() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',n.id,'kind',r.kind,'title',n.title,'scheduled_for',n.scheduled_for,
  'read',n.status='READ','action_path',n.action_path
 ) order by n.scheduled_for desc),'[]'::jsonb)
 from (select * from public.orellis_notifications
  where profile_id=public.orellis_v2_me() and scheduled_for<=now() and status in('DELIVERED','READ')
  order by scheduled_for desc limit 100) n
 join public.orellis_notification_rules r on r.key=n.rule_key
$$;

create or replace function public.orellis_mark_notifications_read(targets uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if public.orellis_v2_me() is null or cardinality(targets) not between 1 and 100 then raise exception 'Active account and 1–100 notifications required'; end if;
 update public.orellis_notifications set status='READ',read_at=coalesce(read_at,now())
 where id=any(targets) and profile_id=public.orellis_v2_me() and status in('DELIVERED','READ');
end $$;

create or replace function public.orellis_run_notification_scheduler() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; email_ids uuid[]; sms_ids uuid[];
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501'; end if;
 select id into actor from public.profiles where role='admin' and access_status='ACTIVE' order by created_at limit 1;
 if actor is null then raise exception 'Active administrator profile required'; end if;

 -- Assigned shift reminders. Event time is interpreted in the agency's Eastern timezone.
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select s.assigned_staff_id,r.key,s.id,
  case when r.kind='CLOCK_IN' then 'Clock-in window approaching. Open your secure schedule now.'
       else 'Upcoming shift reminder. Open your secure schedule for details.' end,
  '/workspace',((s.shift_date+s.start_time::time) at time zone 'America/New_York')-make_interval(mins=>r.lead_minutes)
 from public.shifts s join public.orellis_notification_rules r on r.kind in('SHIFT','CLOCK_IN') and r.enabled
 join public.profiles p on p.id=s.assigned_staff_id and p.access_status='ACTIVE'
 where s.status='CONFIRMED' and ((s.shift_date+s.start_time::time) at time zone 'America/New_York') between now() and now()+interval '31 days'
 on conflict(profile_id,rule_key,source_id) do nothing;

 -- RN supervisory visits are date-only; reminders use 9:00 AM Eastern.
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select recipient.profile_id,r.key,c.id,'Upcoming RN supervisory visit. Open your secure care schedule for details.','/workspace',
  ((c.next_rn_supervisory_visit+time '09:00') at time zone 'America/New_York')-make_interval(mins=>r.lead_minutes)
 from public.clients c cross join public.orellis_notification_rules r
 cross join lateral (select c.guardian_id as profile_id union select c.care_recipient_profile_id) recipient
 join public.profiles p on p.id=recipient.profile_id and p.access_status='ACTIVE'
 where r.kind='RN_VISIT' and r.enabled and not c.archived and c.next_rn_supervisory_visit between current_date and current_date+31
 on conflict(profile_id,rule_key,source_id) do nothing;

 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select c.staff_id,r.key,c.id,'A credential expiration is approaching. Review your secure credential workspace.','/workspace',
  ((c.expires_at+time '09:00') at time zone 'America/New_York')-make_interval(mins=>r.lead_minutes)
 from public.credentials c join public.profiles p on p.id=c.staff_id and p.access_status='ACTIVE'
 cross join public.orellis_notification_rules r
 where r.kind='CREDENTIAL' and r.enabled and c.expires_at between current_date and current_date+31
 on conflict(profile_id,rule_key,source_id) do nothing;

 -- Escalate open, unassigned shifts to active administrators without exposing client details.
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for)
 select p.id,r.key,s.id,'An upcoming shift remains uncovered. Review secure scheduling.','/admin',
  ((s.shift_date+s.start_time::time) at time zone 'America/New_York')-make_interval(mins=>r.lead_minutes)
 from public.shifts s cross join public.profiles p cross join public.orellis_notification_rules r
 where p.role='admin' and p.access_status='ACTIVE' and r.kind='UNCOVERED_SHIFT' and r.enabled
  and s.status='OPEN' and s.assigned_staff_id is null
  and ((s.shift_date+s.start_time::time) at time zone 'America/New_York') between now() and now()+interval '31 days'
 on conflict(profile_id,rule_key,source_id) do nothing;

 -- Queue only opted-in, approved, generic schedule notices. Every channel retains its own governance checks.
 with due as (
  select n.*,r.email_enabled,r.sms_enabled from public.orellis_notifications n
  join public.orellis_notification_rules r on r.key=n.rule_key
  where n.status='SCHEDULED' and n.scheduled_for<=now() and n.scheduled_for>now()-interval '6 hours'
 ), queued as (
  insert into public.orellis_email_messages(preference_id,template_key,idempotency_key,subject_snapshot,body_snapshot,created_by)
  select e.id,'SCHEDULE_NOTICE',d.id,t.subject,t.body,actor from due d
  join public.orellis_email_preferences e on e.profile_id=d.profile_id and e.purpose='SCHEDULE' and e.status='GRANTED'
  join public.orellis_email_settings s on s.id and s.enabled and s.privacy_status='APPROVED'
  join public.orellis_email_templates t on t.template_key='SCHEDULE_NOTICE' and t.active and t.review_status='APPROVED'
  where d.email_enabled on conflict(idempotency_key) do nothing returning id
 ) select array_agg(id) into email_ids from queued;
 with due as (
  select n.*,r.sms_enabled from public.orellis_notifications n join public.orellis_notification_rules r on r.key=n.rule_key
  where n.status='SCHEDULED' and n.scheduled_for<=now() and n.scheduled_for>now()-interval '6 hours'
 ), queued as (
  insert into public.orellis_sms_messages(consent_id,template_key,idempotency_key,body_snapshot,created_by)
  select c.id,'SCHEDULE_NOTICE',d.id,t.body,actor from due d
  join public.orellis_sms_consents c on c.profile_id=d.profile_id and c.purpose='SCHEDULE' and c.status='GRANTED'
  join public.orellis_sms_settings s on s.id and s.enabled and s.a2p_status='APPROVED' and s.privacy_status='APPROVED'
  join public.orellis_sms_templates t on t.template_key='SCHEDULE_NOTICE' and t.active and t.review_status='APPROVED'
  where d.sms_enabled and not exists(select 1 from public.orellis_sms_suppressions x where x.phone_e164=c.phone_e164)
  on conflict(idempotency_key) do nothing returning id
 ) select array_agg(id) into sms_ids from queued;
 update public.orellis_notifications set status='DELIVERED',delivered_at=now()
 where status='SCHEDULED' and scheduled_for<=now() and scheduled_for>now()-interval '6 hours';
 update public.orellis_notifications set status='CANCELED'
 where status='SCHEDULED' and scheduled_for<=now()-interval '6 hours';
 return jsonb_build_object('email_ids',coalesce(to_jsonb(email_ids),'[]'::jsonb),'sms_ids',coalesce(to_jsonb(sms_ids),'[]'::jsonb));
end $$;

revoke all on function public.orellis_my_notifications(),public.orellis_mark_notifications_read(uuid[]),public.orellis_run_notification_scheduler() from public,anon,authenticated;
grant execute on function public.orellis_my_notifications(),public.orellis_mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.orellis_run_notification_scheduler() to service_role;
notify pgrst,'reload schema';
commit;
