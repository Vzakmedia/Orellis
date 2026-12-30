begin;

-- The edge function reads, inserts, and updates inquiries using the server-only
-- role. Do not depend on project-specific default grants or expose the table.
alter table public.orellis_website_inquiries enable row level security;
revoke all on table public.orellis_website_inquiries from public, anon, authenticated;
grant select, insert, update on table public.orellis_website_inquiries to service_role;

commit;
