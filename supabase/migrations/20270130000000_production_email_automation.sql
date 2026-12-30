-- Production email retry leases, scheduler health, and operator recovery.
-- SMS remains deferred and is not required by this migration.
begin;

alter table public.orellis_email_messages add column if not exists reserved_at timestamptz;
alter table public.orellis_email_messages add column if not exists next_attempt_at timestamptz not null default now();
alter table public.orellis_email_messages add column if not exists last_attempt_at timestamptz;
create index if not exists orellis_email_messages_due
 on public.orellis_email_messages(next_attempt_at,created_at)
 where status in('QUEUED','FAILED','RESERVED');

create table if not exists public.orellis_automation_runs(
 id uuid primary key default gen_random_uuid(),
 component text not null check(component in('NOTIFICATION_EMAIL_SCHEDULER')),
 status text not null check(status in('RUNNING','SUCCEEDED','FAILED')),
 detail jsonb not null default '{}'::jsonb check(jsonb_typeof(detail)='object'),
 started_at timestamptz not null default now(),
 finished_at timestamptz
);
create index if not exists orellis_automation_runs_recent
 on public.orellis_automation_runs(component,started_at desc);
alter table public.orellis_automation_runs enable row level security;
revoke all on public.orellis_automation_runs from public,anon,authenticated;

create or replace function public.orellis_begin_automation_run(component_name text)
returns uuid
language plpgsql security definer set search_path=''
as $$
declare result uuid;
begin
 if auth.role()<>'service_role' or component_name<>'NOTIFICATION_EMAIL_SCHEDULER'
 then raise exception 'Service role and valid automation component required' using errcode='42501';end if;
 insert into public.orellis_automation_runs(component,status) values(component_name,'RUNNING') returning id into result;
 return result;
end
$$;

create or replace function public.orellis_finish_automation_run(run_id uuid,run_status text,run_detail jsonb)
returns void
language plpgsql security definer set search_path=''
as $$
begin
 if auth.role()<>'service_role' or run_status not in('SUCCEEDED','FAILED')
  or jsonb_typeof(run_detail)<>'object'
 then raise exception 'Service role and valid automation result required' using errcode='42501';end if;
 update public.orellis_automation_runs set status=run_status,detail=run_detail,finished_at=now()
 where id=run_id and status='RUNNING';
 if not found then raise exception 'Running automation record not found';end if;
end
$$;

create or replace function public.orellis_email_due_batch(maximum integer default 100)
returns uuid[]
language plpgsql security definer set search_path=''
as $$
declare result uuid[];
begin
 if auth.role()<>'service_role' or maximum not between 1 and 100
 then raise exception 'Service role and valid batch size required' using errcode='42501';end if;
 update public.orellis_email_messages
 set status='FAILED',error_code='STALE_SEND_LEASE',next_attempt_at=now(),reserved_at=null,updated_at=now()
 where status='RESERVED' and coalesce(reserved_at,updated_at)<now()-interval '20 minutes';
 select coalesce(array_agg(id order by created_at),'{}'::uuid[]) into result
 from (
  select id,created_at from public.orellis_email_messages
  where status in('QUEUED','FAILED') and attempts<5 and next_attempt_at<=now()
  order by next_attempt_at,created_at limit maximum
 ) due;
 return result;
end
$$;

create or replace function public.orellis_email_reserve_send(target uuid)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare m public.orellis_email_messages;e public.orellis_email_preferences;s public.orellis_email_settings;minute_count integer;day_count integer;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required' using errcode='42501';end if;
 select * into m from public.orellis_email_messages where id=target for update;
 if not found then raise exception 'Email not found';end if;
 if m.status not in('QUEUED','FAILED') or m.attempts>=5 or m.next_attempt_at>now()
 then return jsonb_build_object('ready',false,'reason',case when m.attempts>=5 then 'attempts exhausted' else 'not due' end);end if;
 select * into e from public.orellis_email_preferences where id=m.preference_id;
 select * into s from public.orellis_email_settings where id;
 if not s.enabled or s.privacy_status<>'APPROVED' or e.status<>'GRANTED'
  or exists(select 1 from public.orellis_email_suppressions x where x.preference_id=e.id)
 then update public.orellis_email_messages set status='SUPPRESSED',reserved_at=null,updated_at=now() where id=target;
  return jsonb_build_object('ready',false,'reason','suppressed');end if;
 select count(*) into minute_count from public.orellis_email_messages where submitted_at>now()-interval '1 minute';
 select count(*) into day_count from public.orellis_email_messages where submitted_at>now()-interval '24 hours';
 if minute_count>=s.per_minute or day_count>=s.per_day
 then return jsonb_build_object('ready',false,'reason','rate limited');end if;
 update public.orellis_email_messages set status='RESERVED',attempts=attempts+1,reserved_at=now(),
  last_attempt_at=now(),error_code=null,updated_at=now() where id=target;
 return jsonb_build_object('ready',true,'email',e.email,'subject',m.subject_snapshot,
  'body',m.body_snapshot,'idempotency_key',m.idempotency_key);
end
$$;

create or replace function public.orellis_email_finish_send(
 target uuid,new_status text,error text default null,provider_message_id text default null
) returns void
language plpgsql security definer set search_path=''
as $$
declare current_attempts integer;
begin
 if auth.role()<>'service_role' or new_status not in('SUBMITTED','FAILED') or length(coalesce(error,''))>200
  or (new_status='SUBMITTED' and (provider_message_id is null or length(provider_message_id) not between 6 and 200))
 then raise exception 'Invalid email result';end if;
 select attempts into current_attempts from public.orellis_email_messages where id=target and status='RESERVED' for update;
 if not found then raise exception 'Reserved email not found';end if;
 update public.orellis_email_messages set status=new_status,
  provider_id=case when new_status='SUBMITTED' then provider_message_id else provider_id end,
  submitted_at=case when new_status='SUBMITTED' then now() else submitted_at end,
  next_attempt_at=case when new_status='FAILED'
   then now()+make_interval(mins=>least(60,(2^greatest(current_attempts-1,0))::integer*5))
   else next_attempt_at end,
  reserved_at=null,error_code=error,updated_at=now()
 where id=target;
end
$$;

create or replace function public.orellis_admin_retry_email(target uuid)
returns void
language plpgsql security definer set search_path=''
as $$
begin
 if not public.orellis_has_admin_permission('communications.manage') or not public.orellis_mfa_satisfied()
 then raise exception 'Communications Administrator with MFA required' using errcode='42501';end if;
 update public.orellis_email_messages set next_attempt_at=now(),updated_at=now()
 where id=target and status='FAILED' and attempts<5;
 if not found then raise exception 'Failed retryable email not found';end if;
end
$$;

-- Include operational health without exposing message bodies.
create or replace function public.orellis_admin_email_workspace()
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
begin
 if not public.orellis_has_admin_permission('communications.manage') then raise exception 'Communications Administrator required';end if;
 return jsonb_build_object(
  'settings',(select to_jsonb(s)-'id' from public.orellis_email_settings s where id),
  'templates',coalesce((select jsonb_agg(to_jsonb(t) order by template_key) from public.orellis_email_templates t),'[]'::jsonb),
  'preferences',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',p.full_name,'email',e.email,'purpose',e.purpose,'status',e.status,'updated_at',e.updated_at) order by e.updated_at desc) from public.orellis_email_preferences e join public.profiles p on p.id=e.profile_id),'[]'::jsonb),
  'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',p.full_name,'template_key',m.template_key,'status',m.status,'attempts',m.attempts,'next_attempt_at',m.next_attempt_at,'error_code',m.error_code,'updated_at',m.updated_at) order by m.created_at desc)
   from (select * from public.orellis_email_messages order by created_at desc limit 100) m join public.orellis_email_preferences e on e.id=m.preference_id join public.profiles p on p.id=e.profile_id),'[]'::jsonb),
  'health',jsonb_build_object(
   'queued',(select count(*) from public.orellis_email_messages where status in('QUEUED','FAILED','RESERVED')),
   'failed',(select count(*) from public.orellis_email_messages where status='FAILED'),
   'suppressed',(select count(*) from public.orellis_email_messages where status='SUPPRESSED'),
   'last_run',(select jsonb_build_object('status',r.status,'started_at',r.started_at,'finished_at',r.finished_at,'detail',r.detail)
    from public.orellis_automation_runs r where r.component='NOTIFICATION_EMAIL_SCHEDULER' order by r.started_at desc limit 1)
  )
 );
end
$$;

revoke all on function public.orellis_begin_automation_run(text),
 public.orellis_finish_automation_run(uuid,text,jsonb),public.orellis_email_due_batch(integer),
 public.orellis_email_reserve_send(uuid),public.orellis_email_finish_send(uuid,text,text,text)
 from public,anon,authenticated;
grant execute on function public.orellis_begin_automation_run(text),
 public.orellis_finish_automation_run(uuid,text,jsonb),public.orellis_email_due_batch(integer),
 public.orellis_email_reserve_send(uuid),public.orellis_email_finish_send(uuid,text,text,text)
 to service_role;
revoke all on function public.orellis_admin_retry_email(uuid) from public,anon,authenticated;
grant execute on function public.orellis_admin_retry_email(uuid) to authenticated;

do $$
begin
 if to_regprocedure('public.orellis_email_due_batch(integer)') is null
  or to_regclass('public.orellis_automation_runs') is null
 then raise exception 'Production email automation verification failed';end if;
end $$;

notify pgrst,'reload schema';
commit;
