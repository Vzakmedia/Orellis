-- Apply after all earlier Orellis migrations, as postgres. Deploy the Edge function afterward.
begin;
create table public.orellis_password_onboarding (
 profile_id uuid primary key references public.profiles(id),
 auth_user_id uuid unique not null references auth.users(id),
 must_change boolean not null default true,
 issued_at timestamptz not null default now(),
 changed_at timestamptz
);
alter table public.orellis_password_onboarding enable row level security;
revoke all on public.orellis_password_onboarding from public,anon,authenticated;
grant all on public.orellis_password_onboarding to service_role;

-- Authoritative state is not user-editable user_metadata. Missing state fails closed
-- for identities marked by the provisioning endpoint.
create or replace function public.orellis_password_setup_required() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.orellis_password_onboarding where auth_user_id=auth.uid() and must_change)
 or (exists(select 1 from auth.users where id=auth.uid() and raw_app_meta_data->>'orellis_onboarding'='true')
     and not exists(select 1 from public.orellis_password_onboarding where auth_user_id=auth.uid()))
$$;
revoke all on function public.orellis_password_setup_required() from public,anon;
grant execute on function public.orellis_password_setup_required() to authenticated;

create or replace function public.orellis_finish_password_setup() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password,'')<>'' then
  update public.orellis_password_onboarding set must_change=false,changed_at=now()
   where auth_user_id=new.id and must_change;
 end if;
 return new;
end $$;
revoke all on function public.orellis_finish_password_setup() from public,anon,authenticated;
create trigger orellis_password_changed after update of encrypted_password on auth.users
 for each row execute function public.orellis_finish_password_setup();

-- Existing clinical RLS, agency membership and admin authorization use this helper.
create or replace function public.orellis_mfa_satisfied() returns boolean
language sql stable security definer set search_path='' as $$
 select not public.orellis_password_setup_required() and
 (coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(
  select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified'))
$$;

create or replace function public.orellis_admin_onboard_profile(person_name text,person_email text,requested_role text,person_phone text,person_city text)
returns uuid language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 if person_phone is null or length(trim(person_phone)) not between 7 and 40 or person_phone !~ '^[+0-9 ()-]+$'
 or length(regexp_replace(person_phone,'[^0-9]','','g')) not between 7 and 15
 or person_city is null or length(trim(person_city)) not between 2 and 100 then raise exception 'Valid phone and city required'; end if;
 target:=public.orellis_admin_create_profile(person_name,person_email,requested_role);
 update public.profiles set phone=trim(person_phone),city=trim(person_city) where id=target;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),target,'ONBOARDING_CONTACT_SAVED','{}',jsonb_build_object('phone',trim(person_phone),'city',trim(person_city)));
 return target;
end $$;
revoke all on function public.orellis_admin_onboard_profile(text,text,text,text,text) from public,anon;
grant execute on function public.orellis_admin_onboard_profile(text,text,text,text,text) to authenticated;

alter table public.auth_admin_activity drop constraint auth_admin_activity_action_check;
alter table public.auth_admin_activity add constraint auth_admin_activity_action_check
 check(action in ('invite','temporary_password','password_reset','list_factors','remove_factor'));
create or replace function public.orellis_reserve_auth_action(request_id uuid,actor uuid,target uuid,requested_action text,request_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles p join auth.users u on u.id=p.auth_user_id
 where u.id=actor and lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null
 and p.role='admin' and p.access_status='ACTIVE') then raise exception 'Administrator required'; end if;
 if requested_action not in ('invite','temporary_password','password_reset','list_factors','remove_factor')
 or length(trim(request_reason)) not between 10 and 500 then raise exception 'Valid action and reason required'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from public.auth_admin_activity where actor_auth_id=actor and created_at>now()-interval '10 minutes')>=30
 then raise exception 'Too many authentication actions. Wait ten minutes.'; end if;
 insert into public.auth_admin_activity(id,actor_auth_id,target_profile_id,action,reason)
 values(request_id,actor,target,requested_action,trim(request_reason));
end $$;

-- Safe, non-secret onboarding summary alongside existing account data.
create or replace function public.orellis_admin_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 return jsonb_build_object(
 'profiles',coalesce((select jsonb_agg(jsonb_build_object(
  'id',p.id,'full_name',p.full_name,'email',p.email,'phone',p.phone,'role',p.role,
  'auth_user_id',p.auth_user_id,'city',p.city,'access_status',p.access_status,
  'email_confirmed',u.email_confirmed_at is not null,'last_sign_in_at',u.last_sign_in_at,
  'password_setup_required',coalesce(o.must_change,false),'password_changed_at',o.changed_at
 ) order by p.created_at desc) from public.profiles p left join auth.users u on u.id=p.auth_user_id
 left join public.orellis_password_onboarding o on o.profile_id=p.id),'[]'::jsonb),
 'auth_users',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'confirmed',u.email_confirmed_at is not null))
 from auth.users u where not exists(select 1 from public.profiles p where p.auth_user_id=u.id)),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from
 (select id,target_profile_id,action,before_state,after_state,created_at from public.admin_audit order by created_at desc limit 100) a),'[]'::jsonb));
end $$;

create table public.orellis_publication_drafts (
 channel text primary key references public.agency_content(channel),
 content jsonb not null,
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
alter table public.orellis_publication_drafts enable row level security;
revoke all on public.orellis_publication_drafts from public,anon,authenticated;
create or replace function public.orellis_admin_publications() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('channel',c.channel,'published',c.published,
 'live',jsonb_build_object('title',c.title,'body',c.body,'phone',c.phone,'email',c.email),
 'draft',d.content,'revision',coalesce(d.revision,0),'live_version',md5(to_jsonb(c)::text),'updated_at',c.updated_at))
 from public.agency_content c left join public.orellis_publication_drafts d using(channel)),'[]'::jsonb);
end $$;
create or replace function public.orellis_admin_save_publication(channels text[],content jsonb,expected jsonb,publish_now boolean)
returns void language plpgsql security definer set search_path='' as $$
declare channel_name text; current_row public.agency_content; draft_revision integer; current_draft public.orellis_publication_drafts;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 if channels is null or cardinality(channels) not between 1 and 2
 or exists(select 1 from unnest(channels) x where x not in ('website','mobile') or x is null)
 or (select count(distinct x) from unnest(channels) x)<>cardinality(channels)
 then raise exception 'Choose website, mobile, or both'; end if;
 if jsonb_typeof(content) is distinct from 'object'
 or exists(select 1 from jsonb_object_keys(content) k where k not in ('title','body','phone','email'))
 or exists(select 1 from unnest(array['title','body','phone','email']) k where jsonb_typeof(content->k) is distinct from 'string')
 or length(trim(content->>'title')) not between 2 and 150
 or length(trim(content->>'body')) not between 1 and 5000
 or length(content->>'phone')>60 or length(content->>'email')>254
 or ((content->>'email')<>'' and content->>'email' !~ '^[^[:space:]@?]+@[^[:space:]@?]+\.[^[:space:]@?]+$')
 or ((content->>'phone')<>'' and content->>'phone' !~ '^[+0-9 ()-]{7,60}$')
 then raise exception 'Review heading, message, phone and email'; end if;
 perform pg_advisory_xact_lock(hashtext('orellis_agency_operations'));
 foreach channel_name in array channels loop
  select * into current_row from public.agency_content where channel=channel_name for update;
  if not found then raise exception 'Publication channel not initialized'; end if;
  select * into current_draft from public.orellis_publication_drafts where channel=channel_name for update;
  draft_revision:=coalesce(current_draft.revision,0);
  if (expected->channel_name->>'revision')::integer is distinct from draft_revision
   or expected->channel_name->>'live_version' is distinct from md5(to_jsonb(current_row)::text)
  then raise exception 'Publication changed. Reload before saving'; end if;
  insert into public.orellis_publication_drafts(channel,content,revision) values(channel_name,content,draft_revision+1)
   on conflict(channel) do update set content=excluded.content,revision=excluded.revision,updated_at=now();
  if publish_now then
   update public.agency_content set title=content->>'title',body=content->>'body',phone=content->>'phone',
   email=content->>'email',published=true,updated_at=now() where channel=channel_name;
  end if;
  insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
  values(auth.uid(),current_row.id,case when publish_now then 'CONTENT_PUBLISHED' else 'CONTENT_DRAFT_SAVED' end,
   jsonb_build_object('channel',channel_name,'title',current_row.title,'published',current_row.published),
   content||jsonb_build_object('channel',channel_name,'published',case when publish_now then true else current_row.published end));
 end loop;
end $$;
revoke all on function public.orellis_admin_publications(),public.orellis_admin_save_publication(text[],jsonb,jsonb,boolean) from public,anon;
grant execute on function public.orellis_admin_publications(),public.orellis_admin_save_publication(text[],jsonb,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
