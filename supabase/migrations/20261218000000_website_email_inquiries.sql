-- Bounded public website inquiries for server-side SMTP submission.
-- Apply before deploying the Hostinger email endpoint. This does not prove delivery.
begin;

create table if not exists public.orellis_website_inquiries(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 name text not null check(length(name) between 2 and 100 and name!~E'[\\r\\n]'),
 email text not null check(length(email)<=254),
 inquiry_kind text not null check(inquiry_kind in('HOME_CARE','FACILITY_STAFFING','CAREERS','ACCOUNT_HELP','OTHER')),
 message text not null check(length(message) between 20 and 1500),
 status text not null default 'SAVED' check(status in('SAVED','SUBMITTED','FAILED')),
 request_fingerprint text not null check(request_fingerprint~'^[0-9a-f]{64}$'),
 submitted_at timestamptz,
 last_error text check(last_error is null or length(last_error)<=200),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists orellis_website_inquiries_rate on public.orellis_website_inquiries(request_fingerprint,created_at desc);
alter table public.orellis_website_inquiries enable row level security;
revoke all on public.orellis_website_inquiries from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
