-- Expand the existing check with explicit internal credential types only.
-- Keep the installed predicate so existing values and renewals remain valid.
begin;
lock table public.credentials in access exclusive mode;

do $migration$
declare legacy_check text;
begin
  select pg_get_expr(c.conbin, c.conrelid)
    into legacy_check
    from pg_constraint c
    where c.conrelid = 'public.credentials'::regclass
      and c.conname = 'credentials_credential_type_check'
      and c.contype = 'c';

  if legacy_check is null then
    raise exception 'Expected credentials_credential_type_check is missing; inspect the credential schema before applying this migration.';
  end if;

  alter table public.credentials drop constraint credentials_credential_type_check;
  execute format($sql$
    alter table public.credentials add constraint credentials_credential_type_check
    check ((%s) or (credential_type::text in (
      'RN_LICENSE', 'LPN_LICENSE', 'CNA_CERTIFICATION', 'GNA_CERTIFICATION',
      'BLS_CERTIFICATION', 'CPR_CERTIFICATION', 'TB_SCREENING', 'CLINICAL_SKILLS_CHECKLIST'
    )))
  $sql$, legacy_check);
end;
$migration$;
commit;
