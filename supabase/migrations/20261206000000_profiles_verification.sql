-- Run as postgres after all four earlier migrations. No screening vendor is connected.
begin;
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists profile_revision integer not null default 0;
create or replace function public.orellis_profile_revision() returns trigger
language plpgsql set search_path='' as $$
begin new.profile_revision := old.profile_revision+1; return new; end $$;
drop trigger if exists orellis_profile_revision on public.profiles;
create trigger orellis_profile_revision before update on public.profiles for each row execute function public.orellis_profile_revision();
revoke all on function public.orellis_profile_revision() from public,anon,authenticated;

create or replace function public.orellis_self_profile() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.profiles; begin
 select * into p from public.profiles where id=public.orellis_v2_me();
 if p.id is null then raise exception 'Active account and completed MFA required' using errcode='42501'; end if;
 return jsonb_build_object('id',p.id,'full_name',p.full_name,'email',p.email,'role',p.role,'city',p.city,'phone',p.phone,
 'title_badge',p.title_badge,'bio',p.bio,'avatar_path',p.avatar_path,'profile_revision',p.profile_revision);
end $$;
create or replace function public.orellis_save_self_profile(target uuid,details jsonb,expected_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.profiles; new_path text; begin
 select * into p from public.profiles where id=public.orellis_v2_me() for update;
 if p.id is null or p.id is distinct from target or p.role not in ('family','facility_don','caregiver_cna','clinician_rn') then raise exception 'Active client or provider account required' using errcode='42501'; end if;
 if p.profile_revision is distinct from expected_revision then raise exception 'Your profile changed. Reload the saved profile before trying again.'; end if;
 if jsonb_typeof(details) is distinct from 'object' or exists(select 1 from jsonb_object_keys(details) k where k not in ('full_name','city','phone','title_badge','bio','avatar_path')) then raise exception 'Unsupported profile field'; end if;
 if length(trim(coalesce(details->>'full_name',''))) not between 2 and 100
  or length(trim(coalesce(details->>'city',''))) not between 2 and 100
  or length(coalesce(details->>'phone',''))>40 or length(coalesce(details->>'title_badge',''))>100
  or length(coalesce(details->>'bio',''))>1000 then raise exception 'Valid name, city, and permitted field lengths required'; end if;
 new_path := nullif(details->>'avatar_path','');
 if new_path is not null and (split_part(new_path,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='profile-photos' and name=new_path))
 then raise exception 'Upload your own profile photo before saving'; end if;
 update public.profiles set full_name=trim(details->>'full_name'),city=trim(details->>'city'),phone=nullif(trim(details->>'phone'),''),
  title_badge=nullif(trim(details->>'title_badge'),''),bio=trim(coalesce(details->>'bio','')),avatar_path=new_path where id=p.id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),p.id,'SELF_PROFILE_UPDATED',
  jsonb_build_object('full_name',p.full_name,'city',p.city,'phone',p.phone,'title_badge',p.title_badge,'bio',p.bio,'avatar_path',p.avatar_path),
  details);
 return public.orellis_self_profile();
end $$;
revoke all on function public.orellis_self_profile(),public.orellis_save_self_profile(uuid,jsonb,integer) from public,anon;
grant execute on function public.orellis_self_profile(),public.orellis_save_self_profile(uuid,jsonb,integer) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('profile-photos','profile-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists orellis_photo_read on storage.objects;
create policy orellis_photo_read on storage.objects for select to authenticated using(bucket_id='profile-photos' and public.orellis_mfa_satisfied() and (
 (storage.foldername(name))[1]=auth.uid()::text or public.orellis_is_admin() or exists(select 1 from public.profiles where avatar_path=name)));
drop policy if exists orellis_photo_insert on storage.objects;
create policy orellis_photo_insert on storage.objects for insert to authenticated with check(bucket_id='profile-photos'
 and (storage.foldername(name))[1]=auth.uid()::text and public.orellis_v2_me() is not null);
drop policy if exists orellis_photo_cleanup on storage.objects;
create policy orellis_photo_cleanup on storage.objects for delete to authenticated using(bucket_id='profile-photos'
 and (storage.foldername(name))[1]=auth.uid()::text and public.orellis_v2_me() is not null
 and not exists(select 1 from public.profiles where avatar_path=name));

create table if not exists public.verification_requests (
 id uuid primary key default gen_random_uuid(),
 staff_id uuid not null references public.profiles(id),
 kind text not null check(kind in ('BACKGROUND_SCREENING','CREDENTIAL_REVIEW')),
 credential_id uuid references public.credentials(id),
 status text not null check(status in ('AWAITING_SERVICE','PENDING_REVIEW','NEEDS_INFO','MANUALLY_REVIEWED','REJECTED')),
 note text not null default '',
 reviewed_by uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.credential_review_evidence (
 id uuid primary key default gen_random_uuid(),credential_id uuid not null references public.credentials(id),
 reviewer_id uuid not null references public.profiles(id),decision text not null check(decision in ('VERIFIED','REJECTED','NEEDS_INFO')),
 source_name text not null,source_url text not null,note text not null,reviewed_at timestamptz not null default now()
);
alter table public.verification_requests enable row level security;
alter table public.credential_review_evidence enable row level security;
revoke all on public.verification_requests,public.credential_review_evidence from public,anon,authenticated;
grant select on public.verification_requests to authenticated;
drop policy if exists orellis_own_verification_read on public.verification_requests;
create policy orellis_own_verification_read on public.verification_requests for select to authenticated using(staff_id=public.orellis_v2_me());

create or replace function public.orellis_request_verification(request_kind text,credential uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare person uuid:=public.orellis_v2_me(); result uuid; begin
 if public.orellis_v2_role() not in ('caregiver_cna','clinician_rn') or person is null then raise exception 'Active care provider account required' using errcode='42501'; end if;
 if request_kind is null or request_kind not in ('BACKGROUND_SCREENING','CREDENTIAL_REVIEW') then raise exception 'Unsupported verification request'; end if;
 if request_kind='CREDENTIAL_REVIEW' and not exists(select 1 from public.credentials where id=credential and staff_id=person and file_url is not null) then raise exception 'Upload your own credential document first'; end if;
 if request_kind='BACKGROUND_SCREENING' and credential is not null then raise exception 'Background request cannot reference a credential'; end if;
 perform pg_advisory_xact_lock(hashtext(person::text));
 select id into result from public.verification_requests where staff_id=person and kind=request_kind and credential_id is not distinct from credential
 and status in ('PENDING_REVIEW','AWAITING_SERVICE') limit 1;
 if result is not null then return result; end if;
 insert into public.verification_requests(staff_id,kind,credential_id,status,note)
 values(person,request_kind,credential,case when request_kind='BACKGROUND_SCREENING' then 'AWAITING_SERVICE' else 'PENDING_REVIEW' end,
 case when request_kind='BACKGROUND_SCREENING' then 'No screening vendor connected. Request for agency coordination only; not legal screening consent and no report ordered.' else 'Submitted for manual agency review; not automatically verified.' end) returning id into result;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),person,'VERIFICATION_REQUESTED','{}'::jsonb,jsonb_build_object('kind',request_kind,'request_id',result));
 return result;
end $$;
create or replace function public.orellis_verification_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 return jsonb_build_object(
 'requests',coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at desc) from public.verification_requests v),'[]'::jsonb),
 'credentials',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('_version',md5(to_jsonb(c)::text)) order by c.updated_at desc) from public.credentials c),'[]'::jsonb),
 'evidence',coalesce((select jsonb_agg(to_jsonb(e) order by e.reviewed_at desc) from public.credential_review_evidence e),'[]'::jsonb));
end $$;
create or replace function public.orellis_review_credential(credential uuid,decision text,source_name text,source_url text,review_note text,expected_version text)
returns void language plpgsql security definer set search_path='' as $$
declare c public.credentials; reviewer uuid; at_time timestamptz:=clock_timestamp(); begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
 select id into reviewer from public.profiles where auth_user_id=auth.uid();
 select * into c from public.credentials where id=credential for update;
 if c.id is null then raise exception 'Credential not found'; end if;
 if md5(to_jsonb(c)::text) is distinct from expected_version then raise exception 'Credential changed. Refresh the queue before reviewing again.'; end if;
 if decision is null or decision not in ('VERIFIED','REJECTED','NEEDS_INFO') or length(trim(coalesce(review_note,''))) not between 10 and 1000
  or length(trim(coalesce(source_name,''))) not between 2 and 150 or length(coalesce(source_url,''))>1000
 then raise exception 'A decision, review source, and meaningful review note are required'; end if;
 if decision='VERIFIED' and (c.expires_at is null or c.expires_at<=current_date or coalesce(source_url,'') !~ '^https://[^[:space:]]+$'
  or c.file_url is null or c.file_url ~* '^https?:') then raise exception 'Current expiry, private document, and HTTPS primary-source reference required'; end if;
 insert into public.credential_review_evidence(credential_id,reviewer_id,decision,source_name,source_url,note,reviewed_at)
 values(c.id,reviewer,decision,trim(source_name),trim(coalesce(source_url,'')),trim(review_note),at_time);
 update public.credentials set status=case when decision='NEEDS_INFO' then 'PENDING_REVIEW' else decision end,
  verified_by=case when decision='VERIFIED' then (select full_name from public.profiles where id=reviewer) else null end,updated_at=at_time where id=c.id;
 update public.verification_requests set status=case when decision='VERIFIED' then 'MANUALLY_REVIEWED' when decision='NEEDS_INFO' then 'NEEDS_INFO' else 'REJECTED' end,
  note=trim(review_note),reviewed_by=reviewer,updated_at=at_time where credential_id=c.id and kind='CREDENTIAL_REVIEW' and status in ('PENDING_REVIEW','NEEDS_INFO');
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),c.staff_id,'CREDENTIAL_MANUAL_REVIEW',jsonb_build_object('status',c.status),jsonb_build_object('status',decision,'source',source_name,'reference',source_url,'note',review_note));
end $$;
-- Prevent the older generic credential editor from bypassing review evidence.
create or replace function public.orellis_require_credential_evidence() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='VERIFIED' and (old.status is distinct from new.status or old.file_url is distinct from new.file_url
  or old.license_number is distinct from new.license_number or old.expires_at is distinct from new.expires_at) then
  if not exists(select 1 from public.credential_review_evidence where credential_id=new.id and decision='VERIFIED' and reviewed_at=new.updated_at)
  then raise exception 'Use the verification review panel and record primary-source evidence'; end if;
 end if;
 return new;
end $$;
drop trigger if exists orellis_require_credential_evidence on public.credentials;
create trigger orellis_require_credential_evidence before update on public.credentials for each row execute function public.orellis_require_credential_evidence();
revoke all on function public.orellis_require_credential_evidence() from public,anon,authenticated;
revoke all on function public.orellis_request_verification(text,uuid),public.orellis_verification_workspace(),public.orellis_review_credential(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.orellis_request_verification(text,uuid),public.orellis_verification_workspace(),public.orellis_review_credential(uuid,text,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
