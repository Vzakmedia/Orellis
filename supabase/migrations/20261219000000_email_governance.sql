-- Governed operational email. Apply after profiles, admin audit, and website email setup.
-- Authentication verification/invite/reset email remains owned by Supabase Auth custom SMTP.
begin;

create table if not exists public.orellis_email_settings(
 id boolean primary key default true check(id),
 enabled boolean not null default false,
 privacy_status text not null default 'PENDING' check(privacy_status in('PENDING','APPROVED')),
 review_note text not null default '' check(length(review_note)<=1000),
 per_minute integer not null default 10 check(per_minute between 1 and 100),
 per_day integer not null default 500 check(per_day between 1 and 5000),
 reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz,
 updated_at timestamptz not null default now()
);
insert into public.orellis_email_settings(id) values(true) on conflict(id) do nothing;

create table if not exists public.orellis_email_templates(
 template_key text primary key check(template_key in('ACCOUNT_NOTICE','SCHEDULE_NOTICE')),
 purpose text not null check(purpose in('ACCOUNT','SCHEDULE')),
 subject text not null check(length(subject) between 3 and 150),
 body text not null check(length(body) between 20 and 2000),
 active boolean not null default false,
 review_status text not null default 'PENDING' check(review_status in('PENDING','APPROVED','REJECTED')),
 review_note text not null default '' check(length(review_note)<=1000),
 reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz,
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
insert into public.orellis_email_templates(template_key,purpose,subject,body) values
 ('ACCOUNT_NOTICE','ACCOUNT','An Orellis account update is available',E'Orellis Care Partners\\n\\nAn account update is available. Sign in securely to review it.\\n\\nThis email does not contain medical information. Do not reply with diagnoses, medications, or care details. For emergencies, call 911.'),
 ('SCHEDULE_NOTICE','SCHEDULE','An Orellis schedule update is available',E'Orellis Care Partners\\n\\nA schedule update is available. Sign in securely to review it.\\n\\nThis email does not confirm staffing or replace direct emergency procedures. Do not reply with medical information. For emergencies, call 911.')
on conflict(template_key) do nothing;

create table if not exists public.orellis_email_preferences(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id),
 email text not null check(length(email)<=254),
 purpose text not null check(purpose in('ACCOUNT','SCHEDULE')),
 status text not null check(status in('GRANTED','REVOKED')),
 source text not null check(source in('AUTHENTICATED_WEB_FORM','ADMIN_REVOCATION')),
 evidence text not null check(length(evidence) between 10 and 500),
 consented_at timestamptz,
 revoked_at timestamptz,
 updated_at timestamptz not null default now(),
 unique(profile_id,purpose)
);
create index if not exists orellis_email_preferences_email on public.orellis_email_preferences(email);

create table if not exists public.orellis_email_messages(
 id uuid primary key default gen_random_uuid(),
 preference_id uuid not null references public.orellis_email_preferences(id),
 template_key text not null references public.orellis_email_templates(template_key),
 idempotency_key uuid not null unique,
 subject_snapshot text not null check(length(subject_snapshot) between 3 and 150),
 body_snapshot text not null check(length(body_snapshot) between 20 and 2000),
 status text not null default 'QUEUED' check(status in('QUEUED','RESERVED','SUBMITTED','FAILED','SUPPRESSED','CANCELED')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 submitted_at timestamptz,
 error_code text check(error_code is null or length(error_code)<=200),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists orellis_email_messages_rate on public.orellis_email_messages(submitted_at) where submitted_at is not null;

alter table public.orellis_email_settings enable row level security;
alter table public.orellis_email_templates enable row level security;
alter table public.orellis_email_preferences enable row level security;
alter table public.orellis_email_messages enable row level security;
revoke all on public.orellis_email_settings,public.orellis_email_templates,public.orellis_email_preferences,public.orellis_email_messages from public,anon,authenticated;

create or replace function public.orellis_self_email_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); p public.profiles;
begin
 select * into p from public.profiles where id=actor and access_status='ACTIVE' and role<>'admin';
 if not found or p.email!~*'^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$' then raise exception 'Active profile with a valid login email required'; end if;
 return jsonb_build_object('email',lower(p.email),'preferences',coalesce((select jsonb_agg(jsonb_build_object('purpose',e.purpose,'status',e.status) order by e.purpose) from public.orellis_email_preferences e where e.profile_id=actor),'[]'::jsonb));
end $$;

create or replace function public.orellis_self_save_email_preference(email_purpose text,granted boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); p public.profiles; prior jsonb;
begin
 if actor is null or email_purpose not in('ACCOUNT','SCHEDULE') then raise exception 'Authenticated profile and valid purpose required'; end if;
 select * into p from public.profiles where id=actor and access_status='ACTIVE' and role<>'admin' for update;
 if not found or p.email!~*'^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$' then raise exception 'Active profile with a valid login email required'; end if;
 select jsonb_build_object('purpose',purpose,'status',status) into prior from public.orellis_email_preferences where profile_id=actor and purpose=email_purpose;
 insert into public.orellis_email_preferences(profile_id,email,purpose,status,source,evidence,consented_at,revoked_at)
 values(actor,lower(p.email),email_purpose,case when granted then 'GRANTED' else 'REVOKED' end,'AUTHENTICATED_WEB_FORM',
  'Authenticated self-service purpose-specific email preference',
  case when granted then now() end,case when granted then null else now() end)
 on conflict(profile_id,purpose) do update set email=excluded.email,status=excluded.status,source=excluded.source,evidence=excluded.evidence,
  consented_at=excluded.consented_at,revoked_at=excluded.revoked_at,updated_at=now();
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'EMAIL_SELF_SERVICE_PREFERENCE',coalesce(prior,'{}'::jsonb),jsonb_build_object('purpose',email_purpose,'status',case when granted then 'GRANTED' else 'REVOKED' end));
end $$;

create or replace function public.orellis_admin_email_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 return jsonb_build_object(
  'settings',(select to_jsonb(s)-'id' from public.orellis_email_settings s where id),
  'templates',coalesce((select jsonb_agg(to_jsonb(t) order by template_key) from public.orellis_email_templates t),'[]'::jsonb),
  'preferences',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',p.full_name,'email',e.email,'purpose',e.purpose,'status',e.status,'updated_at',e.updated_at) order by e.updated_at desc) from public.orellis_email_preferences e join public.profiles p on p.id=e.profile_id),'[]'::jsonb),
  'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',p.full_name,'template_key',m.template_key,'status',m.status,'error_code',m.error_code,'updated_at',m.updated_at) order by m.created_at desc)
   from (select * from public.orellis_email_messages order by created_at desc limit 100) m join public.orellis_email_preferences e on e.id=m.preference_id join public.profiles p on p.id=e.profile_id),'[]'::jsonb)
 );
end $$;

create or replace function public.orellis_admin_email_settings(privacy text,note text,turn_on boolean,minute_limit integer,day_limit integer) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();
begin
 if not public.orellis_is_admin() or privacy not in('PENDING','APPROVED') or length(trim(note)) not between 10 and 1000
  or minute_limit not between 1 and 100 or day_limit not between 1 and 5000 or (turn_on and privacy<>'APPROVED')
 then raise exception 'Valid privacy review, note and rate limits required'; end if;
 update public.orellis_email_settings set enabled=turn_on,privacy_status=privacy,review_note=trim(note),per_minute=minute_limit,per_day=day_limit,reviewed_by=actor,reviewed_at=now(),updated_at=now() where id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state) values(auth.uid(),actor,'EMAIL_GOVERNANCE_REVIEWED','{}',jsonb_build_object('enabled',turn_on,'privacy_status',privacy));
end $$;

create or replace function public.orellis_admin_review_email_template(template_name text,approved boolean,note text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();
begin
 if not public.orellis_is_admin() or length(trim(note)) not between 10 and 1000 then raise exception 'Administrator review note required'; end if;
 update public.orellis_email_templates set active=approved,review_status=case when approved then 'APPROVED' else 'REJECTED' end,review_note=trim(note),reviewed_by=actor,reviewed_at=now(),revision=revision+1,updated_at=now() where template_key=template_name;
 if not found then raise exception 'Template not found'; end if;
end $$;

create or replace function public.orellis_admin_queue_email(preference uuid,template_name text,request_key uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); e public.orellis_email_preferences;t public.orellis_email_templates;s public.orellis_email_settings;result uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 select * into s from public.orellis_email_settings where id;
 select * into e from public.orellis_email_preferences where id=preference;
 if not found then raise exception 'Email preference not found'; end if;
 select * into t from public.orellis_email_templates where template_key=template_name;
 if not found then raise exception 'Email template not found'; end if;
 if not s.enabled or s.privacy_status<>'APPROVED' or e.status<>'GRANTED' or e.purpose<>t.purpose or not t.active or t.review_status<>'APPROVED' then raise exception 'Enabled governance, granted preference, purpose match and approved template required'; end if;
 insert into public.orellis_email_messages(preference_id,template_key,idempotency_key,subject_snapshot,body_snapshot,created_by)
 values(e.id,t.template_key,request_key,t.subject,t.body,actor) on conflict(idempotency_key) do update set idempotency_key=excluded.idempotency_key returning id into result;
 return result;
end $$;

create or replace function public.orellis_email_reserve_send(target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.orellis_email_messages;e public.orellis_email_preferences;s public.orellis_email_settings;minute_count integer;day_count integer;
begin
 select * into m from public.orellis_email_messages where id=target for update;
 if not found then raise exception 'Email not found'; end if;
 select * into e from public.orellis_email_preferences where id=m.preference_id;
 select * into s from public.orellis_email_settings where id;
 if m.status<>'QUEUED' or m.attempts>=5 then raise exception 'Email is not sendable'; end if;
 if not s.enabled or s.privacy_status<>'APPROVED' or e.status<>'GRANTED' then update public.orellis_email_messages set status='SUPPRESSED',updated_at=now() where id=target;return jsonb_build_object('ready',false,'reason','suppressed');end if;
 select count(*) into minute_count from public.orellis_email_messages where submitted_at>now()-interval '1 minute';
 select count(*) into day_count from public.orellis_email_messages where submitted_at>now()-interval '24 hours';
 if minute_count>=s.per_minute or day_count>=s.per_day then raise exception 'Email rate limit reached'; end if;
 update public.orellis_email_messages set status='RESERVED',attempts=attempts+1,updated_at=now() where id=target;
 return jsonb_build_object('ready',true,'email',e.email,'subject',m.subject_snapshot,'body',m.body_snapshot,'idempotency_key',m.idempotency_key);
end $$;

create or replace function public.orellis_email_finish_send(target uuid,new_status text,error text default null) returns void
language plpgsql security definer set search_path='' as $$
begin
 if new_status not in('SUBMITTED','FAILED') or length(coalesce(error,''))>200 then raise exception 'Invalid email result'; end if;
 update public.orellis_email_messages set status=new_status,submitted_at=case when new_status='SUBMITTED' then now() else submitted_at end,error_code=error,updated_at=now() where id=target and status='RESERVED';
 if not found then raise exception 'Reserved email not found'; end if;
end $$;

revoke all on function public.orellis_self_email_workspace(),public.orellis_self_save_email_preference(text,boolean),
 public.orellis_admin_email_workspace(),public.orellis_admin_email_settings(text,text,boolean,integer,integer),
 public.orellis_admin_review_email_template(text,boolean,text),public.orellis_admin_queue_email(uuid,text,uuid),
 public.orellis_email_reserve_send(uuid),public.orellis_email_finish_send(uuid,text,text) from public,anon,authenticated;
grant execute on function public.orellis_self_email_workspace(),public.orellis_self_save_email_preference(text,boolean),
 public.orellis_admin_email_workspace(),public.orellis_admin_email_settings(text,text,boolean,integer,integer),
 public.orellis_admin_review_email_template(text,boolean,text),public.orellis_admin_queue_email(uuid,text,uuid) to authenticated;
grant execute on function public.orellis_email_reserve_send(uuid),public.orellis_email_finish_send(uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
