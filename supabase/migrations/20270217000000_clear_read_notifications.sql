-- Remove read notices from the account inbox without removing delivery
-- history or the unique recipient/rule/source key used to prevent duplicates.
begin;

alter table public.orellis_notifications add column if not exists dismissed_at timestamptz;

create or replace function public.orellis_clear_read_notifications() returns integer
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); cleared integer;
begin
 if auth.uid() is null or actor is null or not exists (
  select 1 from public.profiles where id=actor and access_status='ACTIVE'
 ) then raise exception 'Active account required' using errcode='42501';end if;
 update public.orellis_notifications
 set dismissed_at=now()
 where profile_id=actor and read_at is not null and dismissed_at is null
  and scheduled_for<=now() and status in('SCHEDULED','DELIVERED','READ');
 get diagnostics cleared = row_count;
 return cleared;
end $$;

create or replace function public.orellis_my_notifications() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',n.id,'kind',r.kind,'title',n.title,'scheduled_for',n.scheduled_for,
  'read',n.read_at is not null,'action_path',n.action_path
 ) order by n.scheduled_for desc),'[]'::jsonb)
 from (select * from public.orellis_notifications
  where profile_id=public.orellis_v2_me() and scheduled_for<=now()
   and dismissed_at is null and status in('SCHEDULED','DELIVERED','READ')
  order by scheduled_for desc limit 100) n
 join public.orellis_notification_rules r on r.key=n.rule_key
$$;

create or replace function public.orellis_notification_workspace(active_context uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me();actor_role text;categories text[];
begin
 select role into actor_role from public.profiles where id=actor and access_status='ACTIVE';
 if actor is null or actor_role is null then raise exception 'Active account required' using errcode='42501';end if;
 if active_context is not null and (
  actor_role<>'facility_don' or public.orellis_v2_facility(active_context) is not true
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
     and item.dismissed_at is null and item.status in('SCHEDULED','DELIVERED','READ')
     and coalesce(preference.in_app_enabled,true)
     and (item.stream='GENERAL' or active_context is null
      or item.context_type<>'FACILITY' or item.context_id=active_context)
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

revoke all on function public.orellis_clear_read_notifications() from public,anon,authenticated;
grant execute on function public.orellis_clear_read_notifications() to authenticated;
notify pgrst,'reload schema';
commit;
