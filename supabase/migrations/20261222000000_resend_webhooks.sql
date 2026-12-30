begin;

alter table public.orellis_website_inquiries add column if not exists provider_id text;
alter table public.orellis_website_inquiries drop constraint if exists orellis_website_inquiries_status_check;
alter table public.orellis_website_inquiries add constraint orellis_website_inquiries_status_check
 check(status in('SAVED','SUBMITTED','DELIVERED','DELAYED','BOUNCED','COMPLAINED','FAILED'));
create unique index if not exists orellis_website_inquiries_provider on public.orellis_website_inquiries(provider_id) where provider_id is not null;

alter table public.orellis_email_messages add column if not exists provider_id text;
alter table public.orellis_email_messages drop constraint if exists orellis_email_messages_status_check;
alter table public.orellis_email_messages add constraint orellis_email_messages_status_check
 check(status in('QUEUED','RESERVED','SUBMITTED','DELIVERED','DELAYED','BOUNCED','COMPLAINED','FAILED','SUPPRESSED','CANCELED'));
create unique index if not exists orellis_email_messages_provider on public.orellis_email_messages(provider_id) where provider_id is not null;

create table if not exists public.orellis_email_suppressions(
 preference_id uuid primary key references public.orellis_email_preferences(id),
 reason text not null check(reason in('BOUNCE','COMPLAINT')),
 provider_id text not null,
 created_at timestamptz not null default now()
);
create table if not exists public.orellis_resend_events(
 webhook_id text primary key check(length(webhook_id) between 10 and 204),
 event_type text not null check(event_type in('email.sent','email.delivered','email.delivery_delayed','email.bounced','email.complained','email.received')),
 provider_id text not null check(length(provider_id) between 6 and 200),
 occurred_at timestamptz not null,
 payload_hash text not null check(payload_hash~'^[0-9a-f]{64}$'),
 matched boolean not null default false,
 created_at timestamptz not null default now()
);
create index if not exists orellis_resend_events_provider on public.orellis_resend_events(provider_id,occurred_at desc);
alter table public.orellis_email_suppressions enable row level security;
alter table public.orellis_resend_events enable row level security;
revoke all on public.orellis_email_suppressions,public.orellis_resend_events from public,anon,authenticated;

drop function if exists public.orellis_email_finish_send(uuid,text,text);
create function public.orellis_email_finish_send(target uuid,new_status text,error text default null,provider_message_id text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 if new_status not in('SUBMITTED','FAILED') or length(coalesce(error,''))>200
  or (new_status='SUBMITTED' and (provider_message_id is null or length(provider_message_id) not between 6 and 200))
 then raise exception 'Invalid email result'; end if;
 update public.orellis_email_messages set status=new_status,provider_id=case when new_status='SUBMITTED' then provider_message_id else provider_id end,
  submitted_at=case when new_status='SUBMITTED' then now() else submitted_at end,error_code=error,updated_at=now()
  where id=target and status='RESERVED';
 if not found then raise exception 'Reserved email not found'; end if;
end $$;

create or replace function public.orellis_process_resend_event(webhook_id text,event_name text,provider_message_id text,occurred timestamptz,payload_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare inserted integer;next_status text;matched_count integer:=0;
begin
 if length(webhook_id) not between 10 and 204 or event_name not in('email.sent','email.delivered','email.delivery_delayed','email.bounced','email.complained','email.received')
  or length(provider_message_id) not between 6 and 200 or payload_hash!~'^[0-9a-f]{64}$' or occurred>now()+interval '5 minutes'
 then raise exception 'Invalid Resend event';end if;
 insert into public.orellis_resend_events(webhook_id,event_type,provider_id,occurred_at,payload_hash)
 values(webhook_id,event_name,provider_message_id,occurred,payload_hash) on conflict(webhook_id) do nothing;
 get diagnostics inserted=row_count;if inserted=0 then return jsonb_build_object('duplicate',true);end if;
 next_status:=case event_name when 'email.delivered' then 'DELIVERED' when 'email.delivery_delayed' then 'DELAYED'
  when 'email.bounced' then 'BOUNCED' when 'email.complained' then 'COMPLAINED' else null end;
 if next_status is not null then
  update public.orellis_email_messages set status=next_status,error_code=case when next_status in('BOUNCED','COMPLAINED') then next_status else null end,updated_at=now()
   where provider_id=provider_message_id and status in('SUBMITTED','DELAYED');
  get diagnostics matched_count=row_count;
  update public.orellis_website_inquiries set status=next_status,last_error=case when next_status in('BOUNCED','COMPLAINED') then next_status else null end,updated_at=now()
   where provider_id=provider_message_id and status in('SUBMITTED','DELAYED');
  if found then matched_count:=matched_count+1;end if;
 end if;
 if event_name in('email.bounced','email.complained') then
  insert into public.orellis_email_suppressions(preference_id,reason,provider_id)
   select preference_id,case when event_name='email.bounced' then 'BOUNCE' else 'COMPLAINT' end,provider_message_id
   from public.orellis_email_messages where provider_id=provider_message_id
  on conflict(preference_id) do update set reason=excluded.reason,provider_id=excluded.provider_id,created_at=now();
 end if;
 update public.orellis_resend_events set matched=matched_count>0 where orellis_resend_events.webhook_id=orellis_process_resend_event.webhook_id;
 return jsonb_build_object('duplicate',false,'matched',matched_count>0);
end $$;

create or replace function public.orellis_email_reserve_send(target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.orellis_email_messages;e public.orellis_email_preferences;s public.orellis_email_settings;minute_count integer;day_count integer;
begin
 select * into m from public.orellis_email_messages where id=target for update;if not found then raise exception 'Email not found';end if;
 select * into e from public.orellis_email_preferences where id=m.preference_id;select * into s from public.orellis_email_settings where id;
 if m.status<>'QUEUED' or m.attempts>=5 then raise exception 'Email is not sendable';end if;
 if not s.enabled or s.privacy_status<>'APPROVED' or e.status<>'GRANTED' or exists(select 1 from public.orellis_email_suppressions x where x.preference_id=e.id)
 then update public.orellis_email_messages set status='SUPPRESSED',updated_at=now() where id=target;return jsonb_build_object('ready',false,'reason','suppressed');end if;
 select count(*) into minute_count from public.orellis_email_messages where submitted_at>now()-interval '1 minute';
 select count(*) into day_count from public.orellis_email_messages where submitted_at>now()-interval '24 hours';
 if minute_count>=s.per_minute or day_count>=s.per_day then raise exception 'Email rate limit reached';end if;
 update public.orellis_email_messages set status='RESERVED',attempts=attempts+1,updated_at=now() where id=target;
 return jsonb_build_object('ready',true,'email',e.email,'subject',m.subject_snapshot,'body',m.body_snapshot,'idempotency_key',m.idempotency_key);
end $$;

revoke all on function public.orellis_email_finish_send(uuid,text,text,text),public.orellis_process_resend_event(text,text,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.orellis_email_finish_send(uuid,text,text,text),public.orellis_process_resend_event(text,text,text,timestamptz,text) to service_role;
notify pgrst,'reload schema';
commit;
