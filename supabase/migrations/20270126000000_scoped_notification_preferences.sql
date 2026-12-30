-- Account-scoped notification streams, dashboard context isolation, and per-category preferences.
-- General updates remain central; operational notices remain attached to the recipient and workspace context.
begin;

alter table public.orellis_notification_rules
 drop constraint if exists orellis_notification_rules_key_check;
alter table public.orellis_notification_rules
 add constraint orellis_notification_rules_key_check check(key in(
  'SHIFT_24H','SHIFT_2H','CLOCK_IN_15M','RN_VISIT_72H','RN_VISIT_24H',
  'CREDENTIAL_30D','CREDENTIAL_14D','CREDENTIAL_7D','CREDENTIAL_1D',
  'UNCOVERED_24H','UNCOVERED_4H','UNCOVERED_1H',
  'NEW_SHIFT_POSTED','SHIFT_ASSIGNED','SHIFT_START','SHIFT_CALLOUT',
  'CLOCK_IN_RECORDED','CLOCK_OUT_RECORDED','TIMECARD_APPROVED','GENERAL_UPDATE'
 ));
alter table public.orellis_notification_rules
 drop constraint if exists orellis_notification_rules_kind_check;
alter table public.orellis_notification_rules
 add constraint orellis_notification_rules_kind_check check(kind in(
  'SHIFT','CLOCK_IN','RN_VISIT','CREDENTIAL','UNCOVERED_SHIFT',
  'NEW_SHIFT','SHIFT_ASSIGNMENT','SHIFT_START','SHIFT_CALLOUT',
  'CLOCK_IN_EVENT','CLOCK_OUT_EVENT','TIMECARD','GENERAL'
 ));
insert into public.orellis_notification_rules(key,kind,lead_minutes,email_enabled,sms_enabled)
values('GENERAL_UPDATE','GENERAL',1,false,false)
on conflict(key) do update set kind='GENERAL',email_enabled=false,sms_enabled=false,enabled=true,updated_at=now();

alter table public.orellis_notifications
 add column if not exists stream text not null default 'WORKSPACE',
 add column if not exists category text not null default 'SCHEDULE',
 add column if not exists context_type text,
 add column if not exists context_id uuid;
alter table public.orellis_notifications
 drop constraint if exists orellis_notifications_stream_check;
alter table public.orellis_notifications
 add constraint orellis_notifications_stream_check check(stream in('WORKSPACE','GENERAL'));
alter table public.orellis_notifications
 drop constraint if exists orellis_notifications_category_check;
alter table public.orellis_notifications
 add constraint orellis_notifications_category_check check(category in(
  'GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL','OPERATIONS'
 ));
alter table public.orellis_notifications
 drop constraint if exists orellis_notifications_context_type_check;
alter table public.orellis_notifications
 add constraint orellis_notifications_context_type_check check(
  context_type is null or context_type in('AGENCY','FACILITY','CLIENT','STAFF')
 );
create index if not exists orellis_notifications_context_inbox
 on public.orellis_notifications(profile_id,stream,context_type,context_id,scheduled_for desc);

create table if not exists public.orellis_notification_preferences(
 profile_id uuid not null references public.profiles(id) on delete cascade,
 category text not null check(category in('GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL','OPERATIONS')),
 in_app_enabled boolean not null default true,
 sound_enabled boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(profile_id,category),
 constraint orellis_general_updates_central check(category<>'GENERAL' or in_app_enabled)
);
alter table public.orellis_notification_preferences enable row level security;
revoke all on public.orellis_notification_preferences from public,anon,authenticated;

create or replace function public.orellis_classify_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare notification_kind text;recipient_role text;shift_context public.shifts;
begin
 select kind into notification_kind from public.orellis_notification_rules where key=new.rule_key;
 select role into recipient_role from public.profiles where id=new.profile_id;
 new.category:=case
  when notification_kind='GENERAL' then 'GENERAL'
  when notification_kind='CREDENTIAL' then 'CREDENTIAL'
  when notification_kind='RN_VISIT' then 'CARE'
  when notification_kind='TIMECARD' then 'PAYROLL'
  when notification_kind='UNCOVERED_SHIFT' then 'OPERATIONS'
  else 'SCHEDULE' end;
 new.stream:=case when notification_kind='GENERAL' then 'GENERAL' else 'WORKSPACE' end;
 if notification_kind='GENERAL' then
  new.context_type:=null;new.context_id:=null;
 elsif notification_kind='RN_VISIT' then
  new.context_type:='CLIENT';new.context_id:=new.source_id;
 elsif notification_kind='CREDENTIAL' then
  new.context_type:='STAFF';new.context_id:=new.profile_id;
 elsif recipient_role='admin' then
  new.context_type:='AGENCY';new.context_id:=null;
 elsif recipient_role in('caregiver_cna','clinician_rn') then
  new.context_type:='STAFF';new.context_id:=new.profile_id;
 else
  select * into shift_context from public.shifts where id=new.source_id;
  if recipient_role='facility_don' then
   new.context_type:='FACILITY';new.context_id:=shift_context.facility_id;
  elsif recipient_role='family' then
   new.context_type:='CLIENT';new.context_id:=shift_context.client_id;
  else
   new.context_type:=null;new.context_id:=null;
  end if;
 end if;
 return new;
end $$;
drop trigger if exists orellis_classify_notification on public.orellis_notifications;
create trigger orellis_classify_notification
before insert or update of rule_key,profile_id,source_id on public.orellis_notifications
for each row execute function public.orellis_classify_notification();

-- Classify existing rows without changing their recipient, content, status, or delivery timestamps.
update public.orellis_notifications set rule_key=rule_key;

create or replace function public.orellis_notification_workspace(active_context uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();actor_role text;categories text[];
begin
 select role into actor_role from public.profiles where id=actor and access_status='ACTIVE';
 if actor is null or actor_role is null then raise exception 'Active account required' using errcode='42501';end if;
 if active_context is not null and (
  actor_role<>'facility_don' or not public.orellis_v2_facility(active_context)
 ) then raise exception 'Selected notification context is not assigned to this account' using errcode='42501';end if;
 categories:=case actor_role
  when 'family' then array['GENERAL','ACCOUNT','SCHEDULE','CARE']
  when 'facility_don' then array['GENERAL','ACCOUNT','SCHEDULE','PAYROLL']
  when 'caregiver_cna' then array['GENERAL','ACCOUNT','SCHEDULE','CREDENTIAL','PAYROLL']
  when 'clinician_rn' then array['GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL']
  when 'admin' then array['GENERAL','ACCOUNT','OPERATIONS','SCHEDULE','CREDENTIAL','PAYROLL']
  else array['GENERAL','ACCOUNT'] end;
 return jsonb_build_object(
  'notifications',coalesce((
   select jsonb_agg(jsonb_build_object(
    'id',n.id,'kind',r.kind,'title',n.title,'scheduled_for',n.scheduled_for,
    'read',n.read_at is not null,'action_path',n.action_path,'stream',n.stream,
    'category',n.category,'context_type',n.context_type
   ) order by n.scheduled_for desc)
   from (
    select item.* from public.orellis_notifications item
    left join public.orellis_notification_preferences preference
     on preference.profile_id=item.profile_id and preference.category=item.category
    where item.profile_id=actor and item.scheduled_for<=now()
     and item.status in('SCHEDULED','DELIVERED','READ')
     and coalesce(preference.in_app_enabled,true)
     and (
      item.stream='GENERAL' or active_context is null
      or item.context_type<>'FACILITY' or item.context_id=active_context
     )
    order by item.scheduled_for desc limit 100
   ) n join public.orellis_notification_rules r on r.key=n.rule_key
  ),'[]'::jsonb),
  'preferences',coalesce((
   select jsonb_agg(jsonb_build_object(
    'category',allowed.category,
    'in_app_enabled',coalesce(preference.in_app_enabled,true),
    'sound_enabled',coalesce(preference.sound_enabled,false)
   ) order by array_position(categories,allowed.category))
   from unnest(categories) allowed(category)
   left join public.orellis_notification_preferences preference
    on preference.profile_id=actor and preference.category=allowed.category
  ),'[]'::jsonb)
 );
end $$;

create or replace function public.orellis_save_notification_preference(
 notification_category text,show_in_app boolean,play_sound boolean
) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();actor_role text;allowed boolean;
begin
 select role into actor_role from public.profiles where id=actor and access_status='ACTIVE';
 allowed:=case actor_role
  when 'family' then notification_category=any(array['GENERAL','ACCOUNT','SCHEDULE','CARE'])
  when 'facility_don' then notification_category=any(array['GENERAL','ACCOUNT','SCHEDULE','PAYROLL'])
  when 'caregiver_cna' then notification_category=any(array['GENERAL','ACCOUNT','SCHEDULE','CREDENTIAL','PAYROLL'])
  when 'clinician_rn' then notification_category=any(array['GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL'])
  when 'admin' then notification_category=any(array['GENERAL','ACCOUNT','OPERATIONS','SCHEDULE','CREDENTIAL','PAYROLL'])
  else false end;
 if actor is null or not coalesce(allowed,false) or (notification_category='GENERAL' and not show_in_app)
 then raise exception 'Valid account notification preference required' using errcode='42501';end if;
 insert into public.orellis_notification_preferences(profile_id,category,in_app_enabled,sound_enabled)
 values(actor,notification_category,show_in_app,play_sound)
 on conflict(profile_id,category) do update set
  in_app_enabled=excluded.in_app_enabled,sound_enabled=excluded.sound_enabled,updated_at=now();
end $$;

create or replace function public.orellis_publish_general_update(update_title text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();source uuid:=gen_random_uuid();clean_title text:=trim(update_title);
begin
 if not public.orellis_is_admin() or not public.orellis_mfa_satisfied()
 then raise exception 'Administrator with recent MFA required' using errcode='42501';end if;
 if length(clean_title) not between 10 and 180
  or clean_title~*'(diagnos|medicat|patient|social security|date of birth|medical record)'
 then raise exception 'Use a 10–180 character general update without private or medical details';end if;
 insert into public.orellis_notifications(profile_id,rule_key,source_id,title,action_path,scheduled_for,status,delivered_at)
 select p.id,'GENERAL_UPDATE',source,clean_title,
  case when p.role='admin' then '/admin' else '/workspace' end,now(),'DELIVERED',now()
 from public.profiles p where p.access_status='ACTIVE';
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'GENERAL_NOTIFICATION_PUBLISHED','{}'::jsonb,jsonb_build_object('source_id',source,'title',clean_title));
 return source;
end $$;

revoke all on function public.orellis_classify_notification(),
 public.orellis_notification_workspace(uuid),
 public.orellis_save_notification_preference(text,boolean,boolean),
 public.orellis_publish_general_update(text) from public,anon,authenticated;
grant execute on function public.orellis_notification_workspace(uuid),
 public.orellis_save_notification_preference(text,boolean,boolean),
 public.orellis_publish_general_update(text) to authenticated;

notify pgrst,'reload schema';
commit;
