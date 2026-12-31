-- Align the legacy credentials check with the existing internal review workflow.
-- Do not change row access, review evidence, storage permissions, or existing rows.
begin;
set local lock_timeout = '5s';
lock table public.credentials in access exclusive mode;

do $migration$
declare legacy_check text;
begin
  select pg_get_expr(c.conbin, c.conrelid)
    into legacy_check
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attname = 'status' and not a.attisdropped
    where c.conrelid = 'public.credentials'::regclass
      and c.conname = 'credentials_status_check'
      and c.contype = 'c'
      and c.conkey = array[a.attnum];

  if legacy_check is null then
    raise exception 'Expected a status-only credentials_status_check; inspect the credential schema before applying this migration.';
  end if;

  alter table public.credentials drop constraint credentials_status_check;
  execute format($sql$
    alter table public.credentials add constraint credentials_status_check
    check ((%s) or (status::text in ('PENDING_REVIEW', 'VERIFIED', 'REJECTED')))
  $sql$, legacy_check);
end;
$migration$;
commit;
