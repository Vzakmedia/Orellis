begin;
create table if not exists public.orellis_notification_sounds(
 profile_id uuid not null references public.profiles(id) on delete cascade,
 event_key text not null check(event_key in('GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL','OPERATIONS','NEW_SHIFT')),
 tone text not null check(tone in('SIGNATURE','SOFT','CLASSIC','OFF') and (tone<>'OFF' or event_key='NEW_SHIFT')),
 primary key(profile_id,event_key)
);
alter table public.orellis_notification_sounds enable row level security;
revoke all on public.orellis_notification_sounds from public,anon,authenticated;

create or replace function public.orellis_notification_sound_settings(sound_event text default null, selected_tone text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := public.orellis_v2_me(); actor_role text; allowed text[];
begin
 select role into actor_role from public.profiles where id=actor and access_status='ACTIVE';
 if actor is null or actor_role is null then raise exception 'Active account required' using errcode='42501'; end if;
 allowed := case actor_role
  when 'family' then array['GENERAL','ACCOUNT','SCHEDULE','CARE']
  when 'facility_don' then array['GENERAL','ACCOUNT','SCHEDULE','PAYROLL']
  when 'caregiver_cna' then array['GENERAL','ACCOUNT','SCHEDULE','CREDENTIAL','PAYROLL','NEW_SHIFT']
  when 'clinician_rn' then array['GENERAL','ACCOUNT','SCHEDULE','CARE','CREDENTIAL','PAYROLL','NEW_SHIFT']
  when 'admin' then array['GENERAL','ACCOUNT','OPERATIONS','SCHEDULE','CREDENTIAL','PAYROLL']
  else array['GENERAL','ACCOUNT'] end;
 if sound_event is not null or selected_tone is not null then
  if sound_event is null or not (sound_event=any(allowed)) or selected_tone is null
    or selected_tone not in('DEFAULT','SIGNATURE','SOFT','CLASSIC','OFF') or (selected_tone='OFF' and sound_event<>'NEW_SHIFT')
   then raise exception 'Unsupported notification sound choice' using errcode='22023'; end if;
  if selected_tone='DEFAULT' then
   delete from public.orellis_notification_sounds where profile_id=actor and event_key=sound_event;
  else
   insert into public.orellis_notification_sounds(profile_id,event_key,tone) values(actor,sound_event,selected_tone)
   on conflict(profile_id,event_key) do update set tone=excluded.tone;
  end if;
 end if;
 return coalesce((select jsonb_object_agg(event_key,tone) from public.orellis_notification_sounds
   where profile_id=actor and event_key=any(allowed)),'{}'::jsonb);
end;
$$;
revoke all on function public.orellis_notification_sound_settings(text,text) from public,anon,authenticated;
grant execute on function public.orellis_notification_sound_settings(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
