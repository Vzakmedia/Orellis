-- Provider-neutral W-2 delivery and structured license evidence.
-- No SSN, tax identifier, withholding data, or payroll-provider secret is stored here.
begin;

alter table public.credential_review_evidence
  add column if not exists jurisdiction text not null default '',
  add column if not exists verification_method text not null default 'MANUAL_PRIMARY_SOURCE',
  add column if not exists provider_name text not null default '',
  add column if not exists provider_reference text not null default '';

alter table public.credential_review_evidence
  drop constraint if exists credential_review_evidence_verification_method_check;
alter table public.credential_review_evidence
  add constraint credential_review_evidence_verification_method_check
  check (verification_method in ('MANUAL_PRIMARY_SOURCE','API_PRIMARY_SOURCE'));

create table if not exists public.tax_documents (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles(id),
  tax_year integer not null check (tax_year between 2020 and 2100),
  form_type text not null default 'W-2' check (form_type in ('W-2')),
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE','CORRECTED','VOID')),
  provider_name text not null,
  provider_document_ref text not null,
  storage_path text,
  issued_at date not null,
  available_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(staff_id,tax_year,form_type,provider_document_ref)
);
alter table public.tax_documents enable row level security;
revoke all on public.tax_documents from public,anon,authenticated;
grant select on public.tax_documents to authenticated;
drop policy if exists orellis_own_tax_documents_read on public.tax_documents;
create policy orellis_own_tax_documents_read on public.tax_documents for select to authenticated
using(staff_id=public.orellis_v2_me());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('tax-documents','tax-documents',false,15728640,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists orellis_tax_document_read on storage.objects;
create policy orellis_tax_document_read on storage.objects for select to authenticated using(
  bucket_id='tax-documents' and public.orellis_mfa_satisfied() and (
    public.orellis_is_admin() or exists(
    select 1 from public.tax_documents d where d.storage_path=name
    and d.staff_id=public.orellis_v2_me()
    )
  )
);
drop policy if exists orellis_tax_document_admin_insert on storage.objects;
create policy orellis_tax_document_admin_insert on storage.objects for insert to authenticated with check(
  bucket_id='tax-documents' and public.orellis_is_admin()
  and (storage.foldername(name))[1] in (
    select id::text from public.profiles where role in ('caregiver_cna','clinician_rn')
  )
  and lower(storage.extension(name))='pdf'
);
drop policy if exists orellis_tax_document_admin_cleanup on storage.objects;
create policy orellis_tax_document_admin_cleanup on storage.objects for delete to authenticated using(
  bucket_id='tax-documents' and public.orellis_is_admin()
);

create or replace function public.orellis_my_tax_documents() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',d.id,'tax_year',d.tax_year,'form_type',d.form_type,'status',d.status,
      'provider_name',d.provider_name,'issued_at',d.issued_at,
      'available_at',d.available_at,'storage_path',d.storage_path
    ) order by d.tax_year desc,d.available_at desc
  ),'[]'::jsonb)
  from public.tax_documents d
  where d.staff_id=public.orellis_v2_me() and d.status in ('AVAILABLE','CORRECTED')
$$;

create or replace function public.orellis_tax_document_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(d)||jsonb_build_object('_version',md5(to_jsonb(d)::text))
      order by d.tax_year desc,d.available_at desc)
    from public.tax_documents d
  ),'[]'::jsonb);
end $$;

create or replace function public.orellis_record_tax_document(
  staff uuid,tax_year integer,provider_name text,provider_document_ref text,
  storage_path text,issued_at date
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid; result uuid; at_time timestamptz:=clock_timestamp();
begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
  select id into actor from public.profiles where auth_user_id=auth.uid();
  if not exists(select 1 from public.profiles where id=staff and role in ('caregiver_cna','clinician_rn'))
    or tax_year not between 2020 and extract(year from current_date)::integer
    or length(trim(coalesce(provider_name,''))) not between 2 and 150
    or length(trim(coalesce(provider_document_ref,''))) not between 2 and 200
    or issued_at is null or issued_at>current_date
    or storage_path is null or split_part(storage_path,'/',1)<>staff::text
    or lower(storage.extension(storage_path))<>'pdf'
    or not exists(select 1 from storage.objects where bucket_id='tax-documents' and name=storage_path)
  then raise exception 'Valid staff, tax year, issuer, provider reference, issue date, and private PDF are required'; end if;
  insert into public.tax_documents(staff_id,tax_year,provider_name,provider_document_ref,storage_path,issued_at,created_by,available_at)
  values(staff,tax_year,trim(provider_name),trim(provider_document_ref),storage_path,issued_at,actor,at_time)
  returning id into result;
  insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
  values(auth.uid(),staff,'W2_DOCUMENT_RECORDED','{}'::jsonb,
    jsonb_build_object('document_id',result,'tax_year',tax_year,'provider',trim(provider_name),'issued_at',issued_at));
  return result;
end $$;

create or replace function public.orellis_review_credential_v2(
  credential uuid,decision text,source_name text,source_url text,review_note text,
  expected_version text,jurisdiction text,verification_method text,
  provider_name text default '',provider_reference text default ''
) returns void language plpgsql security definer set search_path='' as $$
declare c public.credentials; reviewer uuid; at_time timestamptz:=clock_timestamp();
begin
  if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501'; end if;
  select id into reviewer from public.profiles where auth_user_id=auth.uid();
  select * into c from public.credentials where id=credential for update;
  if c.id is null then raise exception 'Credential not found'; end if;
  if md5(to_jsonb(c)::text) is distinct from expected_version then raise exception 'Credential changed. Refresh the queue before reviewing again.'; end if;
  if decision not in ('VERIFIED','REJECTED','NEEDS_INFO')
    or length(trim(coalesce(review_note,''))) not between 10 and 1000
    or length(trim(coalesce(source_name,''))) not between 2 and 150
    or length(trim(coalesce(jurisdiction,''))) not between 2 and 100
    or verification_method not in ('MANUAL_PRIMARY_SOURCE','API_PRIMARY_SOURCE')
    or length(coalesce(source_url,''))>1000 or length(coalesce(provider_name,''))>150
    or length(coalesce(provider_reference,''))>200
  then raise exception 'Complete source, jurisdiction, method, decision, and review findings are required'; end if;
  if verification_method='API_PRIMARY_SOURCE'
    and (length(trim(coalesce(provider_name,'')))<2 or length(trim(coalesce(provider_reference,'')))<2)
  then raise exception 'API verification requires provider name and provider reference'; end if;
  if decision='VERIFIED' and (c.expires_at is null or c.expires_at<=current_date
    or coalesce(source_url,'') !~ '^https://[^[:space:]]+$' or c.file_url is null or c.file_url ~* '^https?:')
  then raise exception 'Current expiry, private document, and HTTPS primary-source reference required'; end if;
  insert into public.credential_review_evidence(
    credential_id,reviewer_id,decision,source_name,source_url,note,reviewed_at,
    jurisdiction,verification_method,provider_name,provider_reference
  ) values(
    c.id,reviewer,decision,trim(source_name),trim(coalesce(source_url,'')),trim(review_note),at_time,
    trim(jurisdiction),verification_method,trim(coalesce(provider_name,'')),trim(coalesce(provider_reference,''))
  );
  update public.credentials set status=case when decision='NEEDS_INFO' then 'PENDING_REVIEW' else decision end,
    verified_by=case when decision='VERIFIED' then (select full_name from public.profiles where id=reviewer) else null end,
    updated_at=at_time where id=c.id;
  update public.verification_requests set status=case when decision='VERIFIED' then 'MANUALLY_REVIEWED'
    when decision='NEEDS_INFO' then 'NEEDS_INFO' else 'REJECTED' end,
    note=trim(review_note),reviewed_by=reviewer,updated_at=at_time
    where credential_id=c.id and kind='CREDENTIAL_REVIEW' and status in ('PENDING_REVIEW','NEEDS_INFO');
  insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
  values(auth.uid(),c.staff_id,'CREDENTIAL_SOURCE_REVIEW','{}'::jsonb,
    jsonb_build_object('credential_id',c.id,'decision',decision,'source',source_name,
      'jurisdiction',jurisdiction,'method',verification_method,'provider',provider_name));
end $$;

revoke all on function public.orellis_my_tax_documents(),public.orellis_tax_document_workspace(),
  public.orellis_record_tax_document(uuid,integer,text,text,text,date),
  public.orellis_review_credential_v2(uuid,text,text,text,text,text,text,text,text,text)
from public,anon;
grant execute on function public.orellis_my_tax_documents(),public.orellis_tax_document_workspace(),
  public.orellis_record_tax_document(uuid,integer,text,text,text,date),
  public.orellis_review_credential_v2(uuid,text,text,text,text,text,text,text,text,text)
to authenticated;
notify pgrst,'reload schema';
commit;
