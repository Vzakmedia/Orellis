-- Convert legacy administrative RPCs by domain without widening orellis_is_admin().
-- Apply as postgres after 20270130000000_production_email_automation.sql.
begin;

create or replace function public.orellis_admin_session()
returns jsonb
language sql
stable
security definer
set search_path=''
as $$
 select jsonb_build_object(
  'authorized',count(*)>0,
  'capabilities',coalesce(jsonb_agg(distinct rc.capability_key order by rc.capability_key),'[]'::jsonb)
 )
 from public.profiles p
 join auth.users u on u.id=p.auth_user_id
 join public.orellis_admin_role_assignments a on a.profile_id=p.id and a.active
 join public.orellis_admin_role_capabilities rc on rc.role_key=a.role_key
 where u.id=auth.uid() and u.email_confirmed_at is not null
  and p.role='admin' and p.access_status='ACTIVE'
$$;

revoke all on function public.orellis_admin_session() from public,anon,authenticated;
grant execute on function public.orellis_admin_session() to authenticated;

create or replace function public.orellis_admin_staff_directory()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
begin
 if not (
  public.orellis_has_admin_permission('clinical_compliance.manage')
  or public.orellis_has_admin_permission('finance.manage')
 ) then raise exception 'Clinical Compliance or Finance Administrator authorization required' using errcode='42501';end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name,'role',role) order by full_name,id)
  from public.profiles
  where role in('caregiver_cna','clinician_rn') and access_status='ACTIVE'
 ),'[]'::jsonb);
end
$$;
revoke all on function public.orellis_admin_staff_directory() from public,anon,authenticated;
grant execute on function public.orellis_admin_staff_directory() to authenticated;

-- Rebuild only named functions. This preserves signatures, ownership, grants,
-- volatility, SECURITY DEFINER, and search_path while replacing the legacy
-- authorization predicate in the current installed definition.
do $conversion$
declare item record; fn record; definition text; converted text;
begin
 for item in
  select * from (values
   ('operations.manage',array[
    'orellis_admin_workspace','orellis_admin_update_profile','orellis_admin_create_profile',
    'orellis_admin_onboard_profile','orellis_admin_onboarding_available',
    'orellis_admin_operations','orellis_admin_client_intake_options','orellis_client_profile_editor',
    'orellis_admin_save_operation','orellis_admin_save_shift','orellis_admin_dispatch_shift',
    'orellis_admin_report_callout','orellis_admin_set_callout_pickup_approval',
    'orellis_admin_save_client','orellis_admin_save_client_v2','orellis_admin_save_facility_v2',
    'orellis_admin_set_facility_managers'
   ]::text[]),
   ('clinical_compliance.manage',array[
    'orellis_verification_workspace','orellis_review_credential','orellis_review_credential_v2',
    'orellis_admin_save_care_plan'
   ]::text[]),
   ('finance.manage',array[
    'orellis_billing_writer','orellis_billing_workspace','orellis_payroll_authorized','orellis_tax_document_workspace',
    'orellis_record_tax_document'
   ]::text[]),
   ('communications.manage',array[
    'orellis_admin_publications','orellis_admin_save_publication','orellis_admin_cms',
    'orellis_admin_save_cms','orellis_admin_restore_cms','orellis_admin_register_cms_media',
    'orellis_admin_email_workspace','orellis_admin_email_settings',
    'orellis_admin_review_email_template','orellis_admin_queue_email'
    ,'orellis_publish_general_update'
   ]::text[])
  ) mapped(capability,names)
 loop
  for fn in
   select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname=any(item.names)
  loop
   definition:=pg_get_functiondef(fn.oid);
   converted:=replace(definition,'public.orellis_is_admin()',
    format('public.orellis_has_admin_permission(%L)',item.capability));
   -- Compatibility wrappers may intentionally contain no guard because they
   -- call a guarded versioned RPC. Convert direct legacy predicates only; the
   -- verification block below checks every security-critical entry point.
   if converted<>definition then execute converted;end if;
  end loop;
  -- Convert the domain RPCs installed in this project. Optional historical
  -- modules may be absent, and overloaded names cannot be checked reliably
  -- with to_regproc(name). Readiness checks report unavailable modules.
 end loop;
end
$conversion$;

-- Storage remains private; these additive policies allow only the matching
-- delegated review domain. Existing owner and Platform Admin policies remain.
drop policy if exists orellis_clinical_admin_credential_documents on storage.objects;
create policy orellis_clinical_admin_credential_documents on storage.objects
for select to authenticated
using(bucket_id='staff-credentials' and public.orellis_has_admin_permission('clinical_compliance.manage'));

drop policy if exists orellis_finance_admin_tax_documents on storage.objects;
create policy orellis_finance_admin_tax_documents on storage.objects
for all to authenticated
using(bucket_id='tax-documents' and public.orellis_has_admin_permission('finance.manage'))
with check(bucket_id='tax-documents' and public.orellis_has_admin_permission('finance.manage'));

drop policy if exists orellis_communications_admin_cms_media on storage.objects;
create policy orellis_communications_admin_cms_media on storage.objects
for all to authenticated
using(bucket_id='orellis-cms-media' and public.orellis_has_admin_permission('communications.manage'))
with check(bucket_id='orellis-cms-media' and public.orellis_has_admin_permission('communications.manage'));

do $verification$
declare broad_dependency text;
begin
 select p.proname into broad_dependency
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public'
  and p.proname=any(array[
   'orellis_admin_workspace','orellis_admin_operations','orellis_verification_workspace',
   'orellis_billing_writer','orellis_payroll_authorized','orellis_tax_document_workspace',
   'orellis_admin_publications','orellis_admin_cms','orellis_admin_email_workspace',
   'orellis_admin_save_client_v2','orellis_admin_save_facility_v2','orellis_admin_save_shift',
   'orellis_admin_dispatch_shift','orellis_admin_save_care_plan','orellis_review_credential_v2',
   'orellis_record_tax_document','orellis_admin_save_cms','orellis_admin_email_settings',
   'orellis_publish_general_update'
  ])
  and pg_get_functiondef(p.oid) like '%public.orellis_is_admin()%'
 limit 1;
 if broad_dependency is not null then
  raise exception 'Delegated RPC still depends on broad Platform authorization: %',broad_dependency;
 end if;
 if to_regprocedure('public.orellis_admin_save_client(uuid,jsonb,text)') is not null
  and pg_get_functiondef(to_regprocedure('public.orellis_admin_save_client(uuid,jsonb,text)'))
   not like '%orellis_admin_save_client_v2%'
 then raise exception 'Client compatibility wrapper does not delegate to the guarded versioned RPC';end if;
 if pg_get_functiondef('public.orellis_is_admin()'::regprocedure)
  not like '%orellis_has_admin_permission(''platform.full_access'')%'
 then raise exception 'Broad compatibility helper was unexpectedly widened';end if;
end
$verification$;

notify pgrst,'reload schema';
commit;
