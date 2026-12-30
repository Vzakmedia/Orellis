-- Orellis-owned service revenue only. No tenant billing or payroll.
-- Apply as postgres after all existing migrations. Deploy the server function too.
begin;
create table public.service_invoices (
 id uuid primary key,
 target_kind text not null check(target_kind in ('client','facility')),
 target_id uuid not null,
 payer_name text not null check(length(trim(payer_name)) between 2 and 120),
 payer_email text not null check(length(payer_email) between 3 and 254),
 payer_address jsonb not null,
 terms_days integer not null check(terms_days in (7,15,30)),
 tax_mode text not null check(tax_mode in ('reviewed_no_tax','automatic')),
 tax_code text,
 tax_review_note text not null check(length(trim(tax_review_note)) between 10 and 500),
 ach_enabled boolean not null default false,
 subtotal_cents bigint not null check(subtotal_cents between 1 and 99999999),
 stripe_total_cents bigint,
 stripe_tax_cents bigint,
 amount_paid_cents bigint not null default 0,
 amount_remaining_cents bigint,
 stage text not null default 'local_draft' check(stage in ('local_draft','preparing','stripe_draft','ready_to_send','sent','void')),
 stripe_status text,
 payment_state text not null default 'not_sent' check(payment_state in ('not_sent','awaiting_payment','processing','paid','failed','void','uncollectible')),
 stripe_customer_id text unique,
 stripe_invoice_id text unique,
 stripe_product_id text,
 hosted_invoice_url text,
 invoice_number text,
 stripe_started_at timestamptz,
 send_started_at timestamptz,
 sent_at timestamptz,
 due_at timestamptz,
 synced_at timestamptz,
 created_at timestamptz not null default now(),
 created_by uuid not null,
 lease_token uuid,
 lease_until timestamptz
);
create table public.service_invoice_lines (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references public.service_invoices(id),
 shift_id uuid not null references public.shifts(id),
 service_date date not null,
 billable_seconds numeric not null check(billable_seconds>0 and billable_seconds<=86400),
 rate_cents bigint not null check(rate_cents>0),
 amount_cents bigint not null check(amount_cents>0),
 stripe_item_id text unique,
 released_at timestamptz
);
create unique index service_shift_once on public.service_invoice_lines(shift_id) where released_at is null;
create index on public.service_invoice_lines(invoice_id);
create table public.service_billing_audit (
 id bigint generated always as identity primary key,
 invoice_id uuid references public.service_invoices(id),
 shift_id uuid references public.shifts(id),
 actor uuid,
 action text not null,
 created_at timestamptz not null default now()
);
create table public.service_billing_events (
 event_id text primary key,
 event_type text not null,
 stripe_invoice_id text not null,
 processed_at timestamptz,
 received_at timestamptz not null default now()
);
alter table public.service_invoices enable row level security;
alter table public.service_invoice_lines enable row level security;
alter table public.service_billing_audit enable row level security;
alter table public.service_billing_events enable row level security;
revoke all on public.service_invoices,public.service_invoice_lines,public.service_billing_audit,public.service_billing_events from public,anon,authenticated;
grant all on public.service_invoices,public.service_invoice_lines,public.service_billing_audit,public.service_billing_events to service_role;
grant usage,select on sequence public.service_billing_audit_id_seq to service_role;

create function public.orellis_billing_writer() returns boolean
language sql stable security definer set search_path='' as $$
 select public.orellis_is_admin() is true and coalesce(auth.jwt()->>'aal','')='aal2'
$$;
-- Private financial projection; never returns notes, vitals, signatures or GPS.
create function public.orellis_billing_sources()
returns table(id uuid,target_kind text,target_id uuid,target_name text,payer_name text,payer_email text,
 service_date date,shift_status text,billable_seconds numeric,rate_cents bigint,amount_cents bigint)
language sql stable security definer set search_path='' as $$
 select s.id,case when s.client_id is not null then 'client' else 'facility' end,
 coalesce(s.client_id,s.facility_id),coalesce(c.client_name,f.facility_name),
 p.full_name,p.email,s.shift_date,s.status,
 round(extract(epoch from(e.clock_out_at-e.clock_in_at))-coalesce(e.meal_break_minutes,0)*60,3),
 round(s.bill_rate*100)::bigint,
 round(round(extract(epoch from(e.clock_out_at-e.clock_in_at))-coalesce(e.meal_break_minutes,0)*60,3)/3600*round(s.bill_rate*100))::bigint
 from public.shifts s join public.evv_logs e on e.shift_id=s.id
 left join public.clients c on c.id=s.client_id left join public.facilities f on f.id=s.facility_id
 left join public.profiles p on p.id=coalesce(c.guardian_id,f.don_user_id)
 where s.status in ('COMPLETED','APPROVED') and e.signed_at is not null and length(trim(coalesce(e.signer_name,'')))>0
 and (s.status='COMPLETED' or s.approved_at is not null)
 and e.clock_out_at>e.clock_in_at and e.clock_out_at-e.clock_in_at<=interval '24 hours'
 and coalesce(e.meal_break_minutes,0)>=0 and extract(epoch from(e.clock_out_at-e.clock_in_at))>coalesce(e.meal_break_minutes,0)*60
 and s.bill_rate>0 and s.bill_rate<=9999
 and ((s.client_id is null)<>(s.facility_id is null))
 and not exists(select 1 from public.service_invoice_lines l where l.shift_id=s.id and l.released_at is null)
$$;
revoke all on function public.orellis_billing_sources() from public,anon,authenticated;

create function public.orellis_billing_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if public.orellis_is_admin() is not true then raise exception 'Administrator authorization required'; end if;
 return jsonb_build_object(
  'candidates',coalesce((select jsonb_agg(to_jsonb(t)) from (select * from public.orellis_billing_sources() order by service_date desc,id limit 500) t),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(to_jsonb(t)-'lease_token'-'lease_until') from (select * from public.service_invoices order by created_at desc limit 100) t),'[]'::jsonb),
  'lines',coalesce((select jsonb_agg(to_jsonb(l)) from public.service_invoice_lines l where l.invoice_id in (select id from public.service_invoices order by created_at desc limit 100)),'[]'::jsonb),
  'audit',coalesce((select jsonb_agg(to_jsonb(t)) from (select id,invoice_id,shift_id,action,created_at from public.service_billing_audit order by created_at desc limit 50) t),'[]'::jsonb)
 );
end $$;
create function public.orellis_billing_approve_shift(target uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.orellis_billing_writer() is not true then raise exception 'Administrator MFA verification required'; end if;
 perform 1 from public.shifts where id=target for update;
 if not exists(select 1 from public.orellis_billing_sources() where id=target and shift_status='COMPLETED') then
  raise exception 'A completed, signed, unreserved timecard with valid hours and rate is required'; end if;
 update public.shifts set status='APPROVED',approved_at=now(),approved_by=public.orellis_v2_me(),approval_note='Administrator reviewed timecard for billing' where id=target;
 insert into public.service_billing_audit(actor,shift_id,action) values(auth.uid(),target,'timecard_approved_for_billing');
end $$;
create function public.orellis_billing_create_draft(request_id uuid,shift_ids uuid[],details jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare source record; first_kind text; first_target uuid; item_count integer:=0; total bigint:=0;
begin
 if public.orellis_billing_writer() is not true then raise exception 'Administrator MFA verification required'; end if;
 if request_id is null or cardinality(shift_ids) not between 1 and 30 then raise exception 'Select 1–30 approved shifts'; end if;
 perform pg_advisory_xact_lock(hashtextextended('service-draft-'||request_id::text,0));
 if exists(select 1 from public.service_invoices where id=request_id) then return request_id; end if;
 if length(trim(coalesce(details->>'payer_name',''))) not between 2 and 120
 or coalesce(details->>'payer_email','') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 or length(details->>'payer_email')>254 or coalesce(details->>'terms_days','') not in ('7','15','30')
 or coalesce(details->>'tax_mode','') not in ('reviewed_no_tax','automatic')
 or length(trim(coalesce(details->>'tax_review_note',''))) not between 10 and 500
 or details->>'privacy_reviewed' is distinct from 'true'
 then raise exception 'Review billing recipient, payment terms, tax treatment, and privacy authorization'; end if;
 if details->>'tax_mode'='automatic' and coalesce(details->>'tax_code','') !~ '^txcd_[0-9]{8}$'
 then raise exception 'An accountant-reviewed Stripe tax code is required'; end if;
 if details#>>'{address,country}' is distinct from 'US'
 or length(trim(coalesce(details#>>'{address,line1}','')))<2
 or length(trim(coalesce(details#>>'{address,city}','')))<2
 or coalesce(details#>>'{address,state}','') !~ '^[A-Z]{2}$'
 or coalesce(details#>>'{address,postal_code}','') !~ '^[0-9]{5}(-[0-9]{4})?$'
 or octet_length(details::text)>5000 then raise exception 'A valid US billing address is required'; end if;
 -- Canonical lock order and a partial unique index prevent double reservation.
 perform 1 from public.shifts where id=any(shift_ids) order by id for update;
 perform 1 from public.evv_logs where shift_id=any(shift_ids) order by shift_id for update;
 for source in select * from public.orellis_billing_sources() where id=any(shift_ids) order by id loop
  if source.shift_status<>'APPROVED' or source.amount_cents<=0 then raise exception 'Only approved, positive-value timecards can be invoiced'; end if;
  if first_target is null then first_target:=source.target_id;first_kind:=source.target_kind; end if;
  if source.target_id<>first_target or source.target_kind<>first_kind then raise exception 'Group shifts for exactly one client or facility'; end if;
  item_count:=item_count+1; total:=total+source.amount_cents;
 end loop;
 if item_count<>cardinality(shift_ids) or total not between 1 and 99999999 then raise exception 'Selection changed, is duplicated, or exceeds the invoice limit. Refresh.'; end if;
 insert into public.service_invoices(id,target_kind,target_id,payer_name,payer_email,payer_address,terms_days,tax_mode,tax_code,tax_review_note,ach_enabled,subtotal_cents,created_by)
 values(request_id,first_kind,first_target,trim(details->>'payer_name'),trim(details->>'payer_email'),
  jsonb_build_object('line1',trim(details#>>'{address,line1}'),'city',trim(details#>>'{address,city}'),'state',details#>>'{address,state}','postal_code',details#>>'{address,postal_code}','country','US'),
  (details->>'terms_days')::integer,details->>'tax_mode',case when details->>'tax_mode'='automatic' then details->>'tax_code' end,
  trim(details->>'tax_review_note'),coalesce((details->>'ach_enabled')::boolean,false),total,auth.uid());
 insert into public.service_invoice_lines(invoice_id,shift_id,service_date,billable_seconds,rate_cents,amount_cents)
 select request_id,id,service_date,billable_seconds,rate_cents,amount_cents from public.orellis_billing_sources() where id=any(shift_ids);
 insert into public.service_billing_audit(invoice_id,actor,action) values(request_id,auth.uid(),'local_draft_created');
 return request_id;
end $$;
create function public.orellis_billing_discard_draft(target uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.orellis_billing_writer() is not true then raise exception 'Administrator MFA verification required'; end if;
 perform 1 from public.service_invoices where id=target for update;
 update public.service_invoices set stage='void',payment_state='void' where id=target and stage='local_draft' and stripe_started_at is null;
 if not found then raise exception 'Only untouched local drafts can be discarded. Reconcile Stripe drafts separately.'; end if;
 update public.service_invoice_lines set released_at=now() where invoice_id=target;
 insert into public.service_billing_audit(invoice_id,actor,action) values(target,auth.uid(),'local_draft_discarded');
end $$;
-- No mutable financial source may change underneath a reserved invoice snapshot.
create function public.orellis_billing_freeze_source() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if tg_table_name='shifts' then target:=old.id; else target:=old.shift_id; end if;
 if exists(select 1 from public.service_invoice_lines where shift_id=target and released_at is null) then
  if tg_op='DELETE' then raise exception 'Invoiced financial history cannot be deleted'; end if;
  if tg_table_name='shifts' then
   if (new.bill_rate,new.shift_date,new.client_id,new.facility_id,new.status) is distinct from (old.bill_rate,old.shift_date,old.client_id,old.facility_id,old.status)
   then raise exception 'Release the untouched local draft or use a billing adjustment; financial source is frozen'; end if;
  else
   if (new.clock_in_at,new.clock_out_at,new.meal_break_minutes,new.signed_at,new.shift_id) is distinct from (old.clock_in_at,old.clock_out_at,old.meal_break_minutes,old.signed_at,old.shift_id)
   then raise exception 'Reserved invoice hours are immutable'; end if;
  end if;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger orellis_billing_freeze_shift before update or delete on public.shifts for each row execute function public.orellis_billing_freeze_source();
create trigger orellis_billing_freeze_evv before update or delete on public.evv_logs for each row execute function public.orellis_billing_freeze_source();
revoke all on function public.orellis_billing_freeze_source() from public,anon,authenticated;

-- Only the authenticated server and verified webhook may acquire mutation leases.
create function public.orellis_service_invoice_lease(target uuid,token uuid,actor_id uuid,operation text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if operation not in ('prepare','send','sync','webhook') then raise exception 'Invalid operation'; end if;
 if operation<>'webhook' and not exists(select 1 from public.profiles p join auth.users u on u.id=p.auth_user_id
  where u.id=actor_id and lower(u.email)='vzakmedia@gmail.com' and u.email_confirmed_at is not null and p.role='admin' and p.access_status='ACTIVE')
 then raise exception 'Administrator required'; end if;
 update public.service_invoices set lease_token=token,lease_until=now()+interval '10 minutes',
  stage=case when operation='prepare' and stage='local_draft' then 'preparing' else stage end,
  stripe_started_at=case when operation='prepare' then coalesce(stripe_started_at,now()) else stripe_started_at end
 where id=target and (lease_until is null or lease_until<now()) and stage<>'void';
 if not found then return false; end if;
 insert into public.service_billing_audit(invoice_id,actor,action) values(target,actor_id,operation||'_requested');
 return true;
end $$;
revoke all on function public.orellis_service_invoice_lease(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.orellis_service_invoice_lease(uuid,uuid,uuid,text) to service_role;
revoke all on function public.orellis_billing_writer(),public.orellis_billing_workspace(),public.orellis_billing_approve_shift(uuid),public.orellis_billing_create_draft(uuid,uuid[],jsonb),public.orellis_billing_discard_draft(uuid) from public,anon;
grant execute on function public.orellis_billing_writer(),public.orellis_billing_workspace(),public.orellis_billing_approve_shift(uuid),public.orellis_billing_create_draft(uuid,uuid[],jsonb),public.orellis_billing_discard_draft(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
