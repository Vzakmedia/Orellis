-- Governed SMS substrate. Apply after admin onboarding and before enabling messaging.
-- This does not register a sender, approve A2P, provide legal review, or schedule jobs.
begin;

create table if not exists public.orellis_sms_settings(
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 a2p_status text not null default 'NOT_CONFIGURED' check(a2p_status in('NOT_CONFIGURED','IN_PROGRESS','APPROVED')),
 privacy_status text not null default 'PENDING' check(privacy_status in('PENDING','APPROVED')),
 review_note text not null default '' check(length(review_note)<=1000),
 quiet_start time not null default '20:00',
 quiet_end time not null default '08:00',
 timezone text not null default 'America/New_York' check(length(timezone) between 3 and 100),
 per_minute integer not null default 10 check(per_minute between 1 and 100),
 per_day integer not null default 200 check(per_day between 1 and 5000),
 reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz,
 updated_at timestamptz not null default now()
);
insert into public.orellis_sms_settings(id) values(true) on conflict(id) do nothing;

create table if not exists public.orellis_sms_templates(
 template_key text primary key check(template_key in('ACCOUNT_NOTICE','SCHEDULE_NOTICE')),
 purpose text not null check(purpose in('ACCOUNT','SCHEDULE')),
 body text not null check(length(body) between 20 and 480),
 active boolean not null default false,
 review_status text not null default 'PENDING' check(review_status in('PENDING','APPROVED','REJECTED')),
 review_note text not null default '' check(length(review_note)<=1000),
 reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz,
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
insert into public.orellis_sms_templates(template_key,purpose,body) values
 ('ACCOUNT_NOTICE','ACCOUNT','Orellis: An account update is available. Sign in securely to review it. Reply STOP to opt out, HELP for help.'),
 ('SCHEDULE_NOTICE','SCHEDULE','Orellis: A schedule update is available. Sign in securely to review it. Reply STOP to opt out, HELP for help.')
on conflict(template_key) do nothing;

create table if not exists public.orellis_sms_consents(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id),
 phone_e164 text not null check(phone_e164~'^\+[1-9][0-9]{7,14}$'),
 purpose text not null check(purpose in('ACCOUNT','SCHEDULE')),
 status text not null check(status in('GRANTED','REVOKED')),
 source text not null check(source in('WRITTEN','VERBAL','WEB_FORM','TWILIO_START','TWILIO_STOP','ADMIN_REVOCATION')),
 evidence text not null check(length(evidence) between 10 and 1000),
 consented_at timestamptz,
 revoked_at timestamptz,
 recorded_by uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 unique(profile_id,purpose)
);
create index if not exists orellis_sms_consents_phone on public.orellis_sms_consents(phone_e164);

create table if not exists public.orellis_sms_suppressions(
 phone_e164 text primary key check(phone_e164~'^\+[1-9][0-9]{7,14}$'),
 reason text not null check(reason in('STOP','CONSENT_REVOKED','MANUAL','CARRIER')),
 source text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.orellis_sms_messages(
 id uuid primary key default gen_random_uuid(),
 consent_id uuid not null references public.orellis_sms_consents(id),
 template_key text not null references public.orellis_sms_templates(template_key),
 idempotency_key uuid not null unique,
 body_snapshot text not null check(length(body_snapshot) between 20 and 480),
 status text not null default 'QUEUED' check(status in('QUEUED','DEFERRED','RESERVED','SUBMITTED','SENT','DELIVERED','UNDELIVERED','FAILED','SUPPRESSED','CANCELED')),
 provider_sid text unique,
 attempts integer not null default 0 check(attempts between 0 and 5),
 available_after timestamptz,
 submitted_at timestamptz,
 updated_at timestamptz not null default now(),
 error_code text,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create index if not exists orellis_sms_messages_rate on public.orellis_sms_messages(submitted_at) where submitted_at is not null;

create table if not exists public.orellis_sms_events(
 id uuid primary key default gen_random_uuid(),
 provider_sid text not null,
 event_type text not null,
 sanitized_payload jsonb not null default '{}'::jsonb,
 occurred_at timestamptz not null default now(),
 unique(provider_sid,event_type)
);

alter table public.orellis_sms_settings enable row level security;
alter table public.orellis_sms_templates enable row level security;
alter table public.orellis_sms_consents enable row level security;
alter table public.orellis_sms_suppressions enable row level security;
alter table public.orellis_sms_messages enable row level security;
alter table public.orellis_sms_events enable row level security;
revoke all on public.orellis_sms_settings,public.orellis_sms_templates,public.orellis_sms_consents,
 public.orellis_sms_suppressions,public.orellis_sms_messages,public.orellis_sms_events from public,anon,authenticated;

create or replace function public.orellis_admin_sms_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 return jsonb_build_object(
  'settings',(select to_jsonb(s)-'id' from public.orellis_sms_settings s where id),
  'templates',coalesce((select jsonb_agg(to_jsonb(t) order by template_key) from public.orellis_sms_templates t),'[]'::jsonb),
  'consents',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'profile_id',c.profile_id,'name',p.full_name,'phone_e164',c.phone_e164,
   'purpose',c.purpose,'status',c.status,'source',c.source,'evidence',c.evidence,'consented_at',c.consented_at,'revoked_at',c.revoked_at,'updated_at',c.updated_at)
   order by c.updated_at desc) from public.orellis_sms_consents c join public.profiles p on p.id=c.profile_id),'[]'::jsonb),
  'profiles',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'phone',p.phone) order by p.full_name)
   from public.profiles p where p.role<>'admin' and p.access_status='ACTIVE'),'[]'::jsonb),
  'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',p.full_name,'template_key',m.template_key,'status',m.status,
   'provider_sid',m.provider_sid,'error_code',m.error_code,'created_at',m.created_at,'updated_at',m.updated_at) order by m.created_at desc)
   from (select * from public.orellis_sms_messages order by created_at desc limit 100) m join public.orellis_sms_consents c on c.id=m.consent_id join public.profiles p on p.id=c.profile_id),'[]'::jsonb));
end $$;

create or replace function public.orellis_admin_sms_settings(a2p text,privacy text,note text,turn_on boolean,quiet_from time,quiet_until time,zone text,minute_limit integer,day_limit integer)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 if a2p not in('NOT_CONFIGURED','IN_PROGRESS','APPROVED') or privacy not in('PENDING','APPROVED')
  or length(trim(note)) not between 10 and 1000 or not exists(select 1 from pg_timezone_names where name=zone)
  or minute_limit not between 1 and 100 or day_limit not between 1 and 5000
  or (turn_on and (a2p<>'APPROVED' or privacy<>'APPROVED'))
 then raise exception 'Review registration, privacy approval, quiet hours and rate limits'; end if;
 update public.orellis_sms_settings set enabled=turn_on,a2p_status=a2p,privacy_status=privacy,review_note=trim(note),
  quiet_start=quiet_from,quiet_end=quiet_until,timezone=zone,per_minute=minute_limit,per_day=day_limit,
  reviewed_by=actor,reviewed_at=now(),updated_at=now() where id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'SMS_GOVERNANCE_REVIEWED','{}',jsonb_build_object('enabled',turn_on,'a2p_status',a2p,'privacy_status',privacy));
end $$;

create or replace function public.orellis_admin_review_sms_template(template_name text,approved boolean,note text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();
begin
 if not public.orellis_is_admin() or length(trim(note)) not between 10 and 1000 then raise exception 'Administrator review note required'; end if;
 update public.orellis_sms_templates set active=approved,review_status=case when approved then 'APPROVED' else 'REJECTED' end,
  review_note=trim(note),reviewed_by=actor,reviewed_at=now(),revision=revision+1,updated_at=now() where template_key=template_name;
 if not found then raise exception 'Template not found'; end if;
end $$;

create or replace function public.orellis_admin_save_sms_consent(target_profile uuid,target_phone text,consent_purpose text,granted boolean,consent_source text,consent_evidence text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); normalized text:=trim(target_phone);
begin
 if not public.orellis_is_admin() or normalized!~'^\+[1-9][0-9]{7,14}$' or consent_purpose not in('ACCOUNT','SCHEDULE')
  or consent_source not in('WRITTEN','VERBAL','WEB_FORM','ADMIN_REVOCATION') or length(trim(consent_evidence)) not between 10 and 1000
  or not exists(select 1 from public.profiles where id=target_profile and role<>'admin' and access_status='ACTIVE')
 then raise exception 'Valid active profile, E.164 phone, purpose, source and evidence required'; end if;
 insert into public.orellis_sms_consents(profile_id,phone_e164,purpose,status,source,evidence,consented_at,revoked_at,recorded_by)
 values(target_profile,normalized,consent_purpose,case when granted then 'GRANTED' else 'REVOKED' end,consent_source,trim(consent_evidence),
  case when granted then now() end,case when granted then null else now() end,actor)
 on conflict(profile_id,purpose) do update set phone_e164=excluded.phone_e164,status=excluded.status,source=excluded.source,evidence=excluded.evidence,
  consented_at=excluded.consented_at,revoked_at=excluded.revoked_at,recorded_by=excluded.recorded_by,updated_at=now();
 if not granted then
  insert into public.orellis_sms_suppressions(phone_e164,reason,source) values(normalized,'CONSENT_REVOKED','ADMIN')
  on conflict(phone_e164) do update set reason='CONSENT_REVOKED',source='ADMIN',updated_at=now();
 else
  delete from public.orellis_sms_suppressions where phone_e164=normalized and reason='CONSENT_REVOKED';
 end if;
end $$;

create or replace function public.orellis_admin_queue_sms(consent uuid,template_name text,request_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); c public.orellis_sms_consents; t public.orellis_sms_templates; s public.orellis_sms_settings; result uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 select * into s from public.orellis_sms_settings where id for update;
 select * into c from public.orellis_sms_consents where id=consent;
 select * into t from public.orellis_sms_templates where template_key=template_name;
 if not s.enabled or s.a2p_status<>'APPROVED' or s.privacy_status<>'APPROVED' then raise exception 'Production SMS is not approved and enabled'; end if;
 if c.status<>'GRANTED' or c.purpose<>t.purpose or not t.active or t.review_status<>'APPROVED'
  or exists(select 1 from public.orellis_sms_suppressions where phone_e164=c.phone_e164)
 then raise exception 'Consent, template approval, purpose match and suppression checks are required'; end if;
 insert into public.orellis_sms_messages(consent_id,template_key,idempotency_key,body_snapshot,created_by)
 values(c.id,t.template_key,request_key,t.body,actor) on conflict(idempotency_key) do update set idempotency_key=excluded.idempotency_key
 returning id into result;
 return result;
end $$;

create or replace function public.orellis_sms_reserve_send(target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.orellis_sms_messages;c public.orellis_sms_consents;s public.orellis_sms_settings;local_time time;minute_count integer;day_count integer;
begin
 select * into m from public.orellis_sms_messages where id=target for update;
 select * into c from public.orellis_sms_consents where id=m.consent_id;
 select * into s from public.orellis_sms_settings where id;
 if m.status not in('QUEUED','DEFERRED') or m.attempts>=5 then raise exception 'Message is not sendable'; end if;
 if not s.enabled or c.status<>'GRANTED' or exists(select 1 from public.orellis_sms_suppressions where phone_e164=c.phone_e164) then
  update public.orellis_sms_messages set status='SUPPRESSED',updated_at=now() where id=target;
  return jsonb_build_object('ready',false,'reason','suppressed');
 end if;
 local_time:=(now() at time zone s.timezone)::time;
 if (s.quiet_start<s.quiet_end and local_time>=s.quiet_start and local_time<s.quiet_end)
  or (s.quiet_start>s.quiet_end and (local_time>=s.quiet_start or local_time<s.quiet_end)) then
  update public.orellis_sms_messages set status='DEFERRED',available_after=now()+interval '1 hour',updated_at=now() where id=target;
  return jsonb_build_object('ready',false,'reason','quiet_hours');
 end if;
 select count(*) into minute_count from public.orellis_sms_messages where submitted_at>now()-interval '1 minute';
 select count(*) into day_count from public.orellis_sms_messages where submitted_at>now()-interval '24 hours';
 if minute_count>=s.per_minute or day_count>=s.per_day then raise exception 'SMS rate limit reached'; end if;
 update public.orellis_sms_messages set status='RESERVED',attempts=attempts+1,updated_at=now() where id=target;
 return jsonb_build_object('ready',true,'phone',c.phone_e164,'body',m.body_snapshot,'idempotency_key',m.idempotency_key);
end $$;

create or replace function public.orellis_sms_finish_send(target uuid,sid text,new_status text,error text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if new_status not in('SUBMITTED','FAILED') or (new_status='SUBMITTED' and sid!~'^SM[0-9a-fA-F]{32}$') then raise exception 'Invalid provider result'; end if;
 update public.orellis_sms_messages set provider_sid=sid,status=new_status,submitted_at=case when new_status='SUBMITTED' then now() else submitted_at end,
  error_code=error,updated_at=now() where id=target and status='RESERVED';
 if not found then raise exception 'Reserved message not found'; end if;
end $$;

revoke all on function public.orellis_admin_sms_workspace(),public.orellis_admin_sms_settings(text,text,text,boolean,time,time,text,integer,integer),
 public.orellis_admin_review_sms_template(text,boolean,text),public.orellis_admin_save_sms_consent(uuid,text,text,boolean,text,text),
 public.orellis_admin_queue_sms(uuid,text,uuid),public.orellis_sms_reserve_send(uuid),public.orellis_sms_finish_send(uuid,text,text,text)
 from public,anon,authenticated;
grant execute on function public.orellis_admin_sms_workspace(),public.orellis_admin_sms_settings(text,text,text,boolean,time,time,text,integer,integer),
 public.orellis_admin_review_sms_template(text,boolean,text),public.orellis_admin_save_sms_consent(uuid,text,text,boolean,text,text),
 public.orellis_admin_queue_sms(uuid,text,uuid) to authenticated;
grant execute on function public.orellis_sms_reserve_send(uuid),public.orellis_sms_finish_send(uuid,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
