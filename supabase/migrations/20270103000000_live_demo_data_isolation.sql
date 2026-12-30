-- Keep persisted sample relationships out of every live shift workflow.
begin;

alter table public.shifts add column if not exists is_demo boolean not null default false;
update public.shifts set is_demo=true where
 client_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid
 or facility_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid
 or assigned_staff_id in(
  '22222222-2222-2222-2222-222222222222'::uuid,
  '33333333-3333-3333-3333-333333333333'::uuid,
  '44444444-4444-4444-4444-444444444444'::uuid,
  '55555555-5555-5555-5555-555555555555'::uuid
 );

notify pgrst,'reload schema';
commit;
