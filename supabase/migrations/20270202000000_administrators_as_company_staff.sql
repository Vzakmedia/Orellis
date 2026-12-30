-- Classify administrators as company staff for provider-managed payroll and W-2 delivery.
-- Orellis clinical payroll CSV remains approved-shift-only and calculates no admin compensation.
begin;

update public.orellis_admin_role_definitions
set label='Super Administrator',
 description='Company security owner with administrator grants, integrations, and full legacy administration access.'
where role_key='platform_admin';

-- Preserve the original confirmed administrator as the current Super Administrator.
insert into public.orellis_admin_role_assignments(profile_id,role_key,active,assigned_by,assignment_note)
select p.id,'platform_admin',true,p.id,'Confirmed as the current Orellis Super Administrator'
from public.profiles p
join auth.users u on u.id=p.auth_user_id
where lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null
 and p.role='admin' and p.access_status='ACTIVE'
on conflict(profile_id,role_key) do update
set active=true,assignment_note=excluded.assignment_note,updated_at=now();

drop policy if exists orellis_tax_document_admin_insert on storage.objects;
create policy orellis_tax_document_admin_insert on storage.objects for insert to authenticated with check(
 bucket_id='tax-documents' and public.orellis_has_admin_permission('finance.manage')
 and (storage.foldername(name))[1] in (
  select id::text from public.profiles
  where role in('caregiver_cna','clinician_rn','admin') and access_status='ACTIVE'
 )
 and lower(storage.extension(name))='pdf'
);

create or replace function public.orellis_record_tax_document(
 staff uuid,tax_year integer,provider_name text,provider_document_ref text,
 storage_path text,issued_at date
) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid; result uuid; at_time timestamptz:=clock_timestamp();
begin
 if not public.orellis_has_admin_permission('finance.manage') or not public.orellis_mfa_satisfied()
 then raise exception 'Finance Administrator authorization and MFA required' using errcode='42501';end if;
 select id into actor from public.profiles where auth_user_id=auth.uid();
 if not exists(
   select 1 from public.profiles
   where id=staff and role in('caregiver_cna','clinician_rn','admin') and access_status='ACTIVE'
  )
  or tax_year not between 2020 and extract(year from current_date)::integer
  or length(trim(coalesce(provider_name,''))) not between 2 and 150
  or length(trim(coalesce(provider_document_ref,''))) not between 2 and 200
  or issued_at is null or issued_at>current_date
  or storage_path is null or split_part(storage_path,'/',1)<>staff::text
  or lower(storage.extension(storage_path))<>'pdf'
  or not exists(select 1 from storage.objects where bucket_id='tax-documents' and name=storage_path)
 then raise exception 'Valid active company staff, tax year, issuer, provider reference, issue date, and private PDF are required';end if;
 insert into public.tax_documents(staff_id,tax_year,provider_name,provider_document_ref,storage_path,issued_at,created_by,available_at)
 values(staff,tax_year,trim(provider_name),trim(provider_document_ref),storage_path,issued_at,actor,at_time)
 returning id into result;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),staff,'W2_DOCUMENT_RECORDED','{}'::jsonb,
  jsonb_build_object('document_id',result,'tax_year',tax_year,'provider',trim(provider_name),'issued_at',issued_at));
 return result;
end $$;

revoke all on function public.orellis_record_tax_document(uuid,integer,text,text,text,date)
from public,anon,authenticated;
grant execute on function public.orellis_record_tax_document(uuid,integer,text,text,text,date)
to authenticated;

notify pgrst,'reload schema';
commit;
