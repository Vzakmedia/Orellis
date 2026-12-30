-- Structured editorial CMS. Apply after 20261210000000_payroll_exports.sql.
begin;

create table public.orellis_cms_documents (
 document_key text primary key check(document_key in ('website.home','website.about','app.welcome')),
 draft jsonb not null,
 draft_revision integer not null default 1 check(draft_revision>0),
 published jsonb,
 published_revision integer not null default 0 check(published_revision>=0),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 updated_by uuid references auth.users(id)
);
create table public.orellis_cms_revisions (
 id uuid primary key default gen_random_uuid(),
 document_key text not null references public.orellis_cms_documents(document_key),
 revision integer not null,
 content jsonb not null,
 published_at timestamptz not null default now(),
 published_by uuid references auth.users(id),
 unique(document_key,revision)
);
create table public.orellis_cms_media (
 id uuid primary key default gen_random_uuid(),
 path text unique not null,
 alt text not null,
 mime_type text not null,
 size_bytes integer not null,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id)
);
alter table public.orellis_cms_documents enable row level security;
alter table public.orellis_cms_revisions enable row level security;
alter table public.orellis_cms_media enable row level security;
revoke all on public.orellis_cms_documents,public.orellis_cms_revisions,public.orellis_cms_media from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('orellis-cms-media','orellis-cms-media',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists orellis_cms_media_admin_insert on storage.objects;
create policy orellis_cms_media_admin_insert on storage.objects for insert to authenticated
 with check(bucket_id='orellis-cms-media' and public.orellis_is_admin()
  and name ~ '^editorial/[a-f0-9-]+\.(jpg|jpeg|png|webp)$'
  and lower(coalesce(metadata->>'mimetype','')) in ('image/jpeg','image/png','image/webp')
  and coalesce((metadata->>'size')::bigint,0) between 1 and 5242880);
drop policy if exists orellis_cms_media_public_read on storage.objects;
create policy orellis_cms_media_public_read on storage.objects for select to anon,authenticated
 using(bucket_id='orellis-cms-media');

create or replace function public.orellis_validate_cms_document(document_name text,content jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare section jsonb; fields jsonb; section_key text; allowed text[]; expected_type text;
begin
 if document_name not in ('website.home','website.about','app.welcome') or jsonb_typeof(content) is distinct from 'object'
 or content-(array['sections'])<>'{}'::jsonb or jsonb_typeof(content->'sections') is distinct from 'array'
 or jsonb_array_length(content->'sections') not between 1 and 12 then return false; end if;
 for section in select value from jsonb_array_elements(content->'sections') loop
  if jsonb_typeof(section) is distinct from 'object' or section-(array['key','type','visible','order','fields'])<>'{}'::jsonb
   or jsonb_typeof(section->'key') is distinct from 'string' or jsonb_typeof(section->'type') is distinct from 'string'
   or jsonb_typeof(section->'visible') is distinct from 'boolean' or jsonb_typeof(section->'order') is distinct from 'number'
   or (section->>'order')::integer not between 0 and 100 or jsonb_typeof(section->'fields') is distinct from 'object'
  then return false; end if;
  section_key:=section->>'key'; fields:=section->'fields';
  if document_name='website.home' and section_key in ('hero','services_intro','approach','coverage','workspace') then
   expected_type:=case when section_key='hero' then 'hero' when section_key='services_intro' then 'text' else 'text_cta' end;
  elsif document_name='website.about' and section_key in ('hero','story','final_cta') then
   expected_type:=case when section_key='hero' then 'hero' when section_key='story' then 'text' else 'text_cta' end;
  elsif document_name='app.welcome' and section_key='welcome' then expected_type:='message';
  else return false; end if;
  if section->>'type'<>expected_type then return false; end if;
  allowed:=array['eyebrow','title','accent','body','body_secondary','quote','note','primary_label','primary_href','secondary_label','secondary_href','cta_label','cta_href','image_id','image_alt'];
  if exists(select 1 from jsonb_object_keys(fields) k where not(k=any(allowed)))
   or exists(select 1 from jsonb_each(fields) e where jsonb_typeof(e.value) is distinct from 'string' or length(e.value#>>'{}')>5000)
   or exists(select 1 from jsonb_each_text(fields) e where e.key like '%href' and e.value !~ '^(#[a-zA-Z0-9_-]+|/(website(/about)?|workspace|agencies)([/?#][^[:space:]]*)?)$')
   or (coalesce(fields->>'image_id','')<>'' and (fields->>'image_id') !~ '^[a-f0-9-]{36}$')
   or (coalesce(fields->>'image_id','')<>'' and length(trim(coalesce(fields->>'image_alt',''))) not between 3 and 300)
  then return false; end if;
 end loop;
 if (select count(*) from jsonb_array_elements(content->'sections'))<>(select count(distinct value->>'key') from jsonb_array_elements(content->'sections')) then return false; end if;
 return true;
exception when others then return false;
end $$;
revoke all on function public.orellis_validate_cms_document(text,jsonb) from public,anon,authenticated;

insert into public.orellis_cms_documents(document_key,draft) values
('website.home','{"sections":[]}'::jsonb),('website.about','{"sections":[]}'::jsonb),('app.welcome','{"sections":[]}'::jsonb)
on conflict(document_key) do nothing;

create or replace function public.orellis_admin_cms() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 return jsonb_build_object(
  'documents',coalesce((select jsonb_agg(jsonb_build_object('document_key',d.document_key,'draft',d.draft,'draft_revision',d.draft_revision,
   'published',d.published,'published_revision',d.published_revision,'live_version',md5(coalesce(d.published,'null'::jsonb)::text),
   'updated_at',d.updated_at,'published_at',d.published_at) order by d.document_key) from public.orellis_cms_documents d),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'document_key',r.document_key,'revision',r.revision,'published_at',r.published_at)
   order by r.published_at desc) from (select * from public.orellis_cms_revisions order by published_at desc limit 100) r),'[]'::jsonb),
  'media',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'path',m.path,'alt',m.alt,'mime_type',m.mime_type,'size_bytes',m.size_bytes)
   order by m.created_at desc) from public.orellis_cms_media m),'[]'::jsonb));
end $$;

create or replace function public.orellis_admin_save_cms(document_name text,content jsonb,expected_revision integer,expected_live_version text,publish_now boolean)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.orellis_cms_documents; next_publication integer; image_value text; actor_profile uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 select id into actor_profile from public.profiles where auth_user_id=auth.uid() and role='admin' and access_status='ACTIVE' limit 1;
 if not public.orellis_validate_cms_document(document_name,content) then raise exception 'Content does not match the approved page structure'; end if;
 perform pg_advisory_xact_lock(hashtext('orellis_cms_'||document_name));
 select * into current_row from public.orellis_cms_documents where document_key=document_name for update;
 if not found then raise exception 'CMS page not initialized'; end if;
 if expected_revision is distinct from current_row.draft_revision
  or expected_live_version is distinct from md5(coalesce(current_row.published,'null'::jsonb)::text)
 then raise exception 'This page changed. Reload before saving'; end if;
 for image_value in select e.value#>>'{}' from jsonb_array_elements(content->'sections') s cross join lateral jsonb_each(s.value->'fields') e(key,value)
  where e.key='image_id' and value#>>'{}'<>''
 loop
  if not exists(select 1 from public.orellis_cms_media where id=image_value::uuid) then raise exception 'Choose a registered CMS image'; end if;
 end loop;
 update public.orellis_cms_documents set draft=content,draft_revision=draft_revision+1,updated_at=now(),updated_by=auth.uid()
  where document_key=document_name;
 if publish_now then
  next_publication:=current_row.published_revision+1;
  update public.orellis_cms_documents set published=content,published_revision=next_publication,published_at=now() where document_key=document_name;
  insert into public.orellis_cms_revisions(document_key,revision,content,published_by) values(document_name,next_publication,content,auth.uid());
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor_profile,case when publish_now then 'CMS_CONTENT_PUBLISHED' else 'CMS_DRAFT_SAVED' end,
  jsonb_build_object('document_key',document_name,'draft_revision',current_row.draft_revision,'published_revision',current_row.published_revision),
  jsonb_build_object('document_key',document_name,'draft_revision',current_row.draft_revision+1,'published_revision',case when publish_now then current_row.published_revision+1 else current_row.published_revision end));
end $$;

create or replace function public.orellis_admin_restore_cms(document_name text,revision_id uuid,expected_revision integer,expected_live_version text)
returns void language plpgsql security definer set search_path='' as $$
declare current_row public.orellis_cms_documents; historical public.orellis_cms_revisions; actor_profile uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 select id into actor_profile from public.profiles where auth_user_id=auth.uid() and role='admin' and access_status='ACTIVE' limit 1;
 perform pg_advisory_xact_lock(hashtext('orellis_cms_'||document_name));
 select * into current_row from public.orellis_cms_documents where document_key=document_name for update;
 if expected_revision is distinct from current_row.draft_revision or expected_live_version is distinct from md5(coalesce(current_row.published,'null'::jsonb)::text)
 then raise exception 'This page changed. Reload before restoring'; end if;
 select * into historical from public.orellis_cms_revisions where id=revision_id and document_key=document_name;
 if not found then raise exception 'Published revision not found'; end if;
 update public.orellis_cms_documents set draft=historical.content,draft_revision=draft_revision+1,updated_at=now(),updated_by=auth.uid() where document_key=document_name;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor_profile,'CMS_REVISION_RESTORED_TO_DRAFT',jsonb_build_object('document_key',document_name,'draft_revision',current_row.draft_revision),
  jsonb_build_object('document_key',document_name,'draft_revision',current_row.draft_revision+1,'source_revision',historical.revision));
end $$;

create or replace function public.orellis_admin_register_cms_media(object_path text,image_alt text,image_mime text,image_size integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare media_id uuid; actor_profile uuid;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator required'; end if;
 select id into actor_profile from public.profiles where auth_user_id=auth.uid() and role='admin' and access_status='ACTIVE' limit 1;
 if object_path !~ '^editorial/[a-f0-9-]+\.(jpg|jpeg|png|webp)$' or image_mime not in ('image/jpeg','image/png','image/webp')
  or image_size not between 1 and 5242880 or length(trim(image_alt)) not between 3 and 300
  or not exists(select 1 from storage.objects where bucket_id='orellis-cms-media' and name=object_path)
 then raise exception 'Image must be JPEG, PNG, or WebP, no larger than 5 MB, with descriptive alt text'; end if;
 insert into public.orellis_cms_media(path,alt,mime_type,size_bytes,created_by)
 values(object_path,trim(image_alt),image_mime,image_size,auth.uid()) returning id into media_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor_profile,'CMS_MEDIA_REGISTERED','{}'::jsonb,jsonb_build_object('media_id',media_id,'path',object_path,'mime_type',image_mime,'size_bytes',image_size));
 return media_id;
end $$;

create or replace function public.orellis_public_cms() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'documents',coalesce((select jsonb_agg(jsonb_build_object('document_key',document_key,'content',published,'revision',published_revision,'published_at',published_at))
   from public.orellis_cms_documents where published is not null),'[]'::jsonb),
  'media',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'path',m.path,'alt',m.alt)) from public.orellis_cms_media m
   where exists(select 1 from public.orellis_cms_documents d cross join lateral jsonb_array_elements(d.published->'sections') s
    where d.published is not null and s.value->'fields'->>'image_id'=m.id::text)),'[]'::jsonb))
$$;
revoke all on function public.orellis_admin_cms(),public.orellis_admin_save_cms(text,jsonb,integer,text,boolean),
 public.orellis_admin_restore_cms(text,uuid,integer,text),public.orellis_admin_register_cms_media(text,text,text,integer),
 public.orellis_public_cms() from public,anon,authenticated;
grant execute on function public.orellis_admin_cms(),public.orellis_admin_save_cms(text,jsonb,integer,text,boolean),
 public.orellis_admin_restore_cms(text,uuid,integer,text),public.orellis_admin_register_cms_media(text,text,text,integer) to authenticated;
grant execute on function public.orellis_public_cms() to anon,authenticated;
notify pgrst,'reload schema';
commit;
