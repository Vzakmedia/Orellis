-- Private care-recipient profiles and delegated photo management.
begin;
alter table public.clients add column if not exists preferred_name text not null default '';
alter table public.clients add column if not exists about_me text not null default '';
alter table public.clients add column if not exists avatar_path text;
alter table public.clients add column if not exists care_recipient_profile_id uuid references public.profiles(id);
alter table public.clients add column if not exists client_profile_revision integer not null default 0;
create unique index if not exists orellis_client_recipient_login_unique on public.clients(care_recipient_profile_id) where care_recipient_profile_id is not null;

create or replace function public.orellis_client_profile_editor(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(public.orellis_is_admin(),false) or exists(select 1 from public.clients c where c.id=target
  and public.orellis_v2_me() in (c.guardian_id,c.care_recipient_profile_id))
$$;
revoke all on function public.orellis_client_profile_editor(uuid) from public,anon,authenticated;

create or replace function public.orellis_client_profiles() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'client_name',c.client_name,'preferred_name',c.preferred_name,'about_me',c.about_me,
  'avatar_path',c.avatar_path,'care_recipient_profile_id',c.care_recipient_profile_id,
  'guardian_id',c.guardian_id,'client_profile_revision',c.client_profile_revision,
  '_version',md5(to_jsonb(c)::text)
 ) order by c.client_name),'[]'::jsonb)
 from public.clients c where public.orellis_client_profile_editor(c.id)
$$;

create or replace function public.orellis_save_client_profile(target uuid,details jsonb,expected_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.clients; new_path text;
begin
 if public.orellis_client_profile_editor(target) is not true then raise exception 'Care-recipient profile access required' using errcode='42501'; end if;
 select * into c from public.clients where id=target for update;
 if c.id is null then raise exception 'Care recipient not found'; end if;
 if c.client_profile_revision is distinct from expected_revision then raise exception 'This profile changed. Reload before saving again.'; end if;
 if jsonb_typeof(details) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(details) k where k not in ('preferred_name','about_me','avatar_path'))
  or length(coalesce(details->>'preferred_name',''))>100 or length(coalesce(details->>'about_me',''))>1000
 then raise exception 'Profile fields exceed the permitted length'; end if;
 new_path:=nullif(details->>'avatar_path','');
 if new_path is not null and (
  split_part(new_path,'/',1)<>auth.uid()::text
  or split_part(new_path,'/',2)<>'clients'
  or split_part(new_path,'/',3)<>target::text
  or not exists(select 1 from storage.objects where bucket_id='profile-photos' and name=new_path)
 ) then raise exception 'Upload the care-recipient photo before saving'; end if;
 update public.clients set preferred_name=trim(coalesce(details->>'preferred_name','')),
  about_me=trim(coalesce(details->>'about_me','')),avatar_path=new_path,
  client_profile_revision=client_profile_revision+1 where id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'CARE_RECIPIENT_PROFILE_UPDATED',
  jsonb_build_object('preferred_name',c.preferred_name,'about_me',c.about_me,'avatar_path',c.avatar_path),
  jsonb_build_object('preferred_name',trim(coalesce(details->>'preferred_name','')),'about_me',trim(coalesce(details->>'about_me','')),'avatar_path',new_path));
 return (select jsonb_build_object('id',x.id,'client_name',x.client_name,'preferred_name',x.preferred_name,
  'about_me',x.about_me,'avatar_path',x.avatar_path,'care_recipient_profile_id',x.care_recipient_profile_id,
  'guardian_id',x.guardian_id,'client_profile_revision',x.client_profile_revision,'_version',md5(to_jsonb(x)::text))
  from public.clients x where x.id=target);
end $$;

create or replace function public.orellis_admin_save_client(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare client_id uuid; recipient_profile uuid; base_payload jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object'
  or exists(select 1 from jsonb_object_keys(payload) k where k not in
   ('client_name','guardian_id','address','city','service_tier','payer_type','hourly_bill_rate','supervising_rn_name',
    'next_rn_supervisory_visit','home_safety_passed','archived','care_recipient_profile_id'))
 then raise exception 'Unsupported client field'; end if;
 recipient_profile:=nullif(payload->>'care_recipient_profile_id','')::uuid;
 if recipient_profile is not null and not exists(select 1 from public.profiles where id=recipient_profile and role='family' and access_status='ACTIVE')
 then raise exception 'Care-recipient login must be an active client and family account'; end if;
 base_payload:=payload-array['care_recipient_profile_id'];
 client_id:=public.orellis_admin_save_operation('clients',target,base_payload,expected_version);
 update public.clients set care_recipient_profile_id=recipient_profile where id=client_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),client_id,'CARE_RECIPIENT_LOGIN_LINKED','{}'::jsonb,jsonb_build_object('care_recipient_profile_id',recipient_profile));
 return client_id;
end $$;

-- Storage access stays private and is evaluated through a security-definer helper.
create or replace function public.orellis_can_access_client_photo(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.clients c where c.avatar_path=object_path and public.orellis_client_profile_editor(c.id))
$$;
revoke all on function public.orellis_can_access_client_photo(text) from public,anon;
grant execute on function public.orellis_can_access_client_photo(text) to authenticated;
drop policy if exists orellis_photo_read on storage.objects;
create policy orellis_photo_read on storage.objects for select to authenticated using(bucket_id='profile-photos' and public.orellis_mfa_satisfied() and (
 (storage.foldername(name))[1]=auth.uid()::text or public.orellis_is_admin()
 or exists(select 1 from public.profiles where avatar_path=name)
 or public.orellis_can_access_client_photo(name)));
drop policy if exists orellis_photo_cleanup on storage.objects;
create policy orellis_photo_cleanup on storage.objects for delete to authenticated using(bucket_id='profile-photos'
 and (storage.foldername(name))[1]=auth.uid()::text and public.orellis_v2_me() is not null
 and not exists(select 1 from public.profiles where avatar_path=name)
 and not exists(select 1 from public.clients where avatar_path=name));

revoke all on function public.orellis_client_profiles(),public.orellis_save_client_profile(uuid,jsonb,integer),
 public.orellis_admin_save_client(uuid,jsonb,text) from public,anon;
grant execute on function public.orellis_client_profiles(),public.orellis_save_client_profile(uuid,jsonb,integer),
 public.orellis_admin_save_client(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
