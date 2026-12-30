-- Outbound website enquiry email is separate from inbox workflow and Auth email.
begin;

create table if not exists public.orellis_inquiry_outbound_email(
 id uuid primary key,
 inquiry_id uuid not null references public.orellis_website_inquiries(id) on delete cascade,
 kind text not null check(kind in ('ALERT','REPLY')),
 actor uuid references auth.users(id) on delete set null,
 body text check(length(body) between 20 and 2000),
 status text not null default 'PENDING' check(status in ('PENDING','ACCEPTED','FAILED')),
 attempts integer not null default 1 check(attempts between 1 and 5),
 provider_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((kind='ALERT' and body is null) or (kind='REPLY' and body is not null))
);
create index if not exists orellis_inquiry_outbound_email_history
 on public.orellis_inquiry_outbound_email(inquiry_id,created_at desc);
create unique index if not exists orellis_inquiry_outbound_one_alert
 on public.orellis_inquiry_outbound_email(inquiry_id) where kind='ALERT';
create index if not exists orellis_inquiry_outbound_alert_rate
 on public.orellis_inquiry_outbound_email(created_at desc) where kind='ALERT';
alter table public.orellis_inquiry_outbound_email enable row level security;
revoke all on table public.orellis_inquiry_outbound_email from public,anon,authenticated;
grant select,update on table public.orellis_inquiry_outbound_email to service_role;

create or replace function public.orellis_reserve_inquiry_email(
 target uuid, dispatch uuid, email_kind text, sender_user uuid, reply_body text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m public.orellis_inquiry_outbound_email;
 enquiry public.orellis_website_inquiries;
begin
 if auth.role() is distinct from 'service_role' then
  raise exception 'Service role required' using errcode='42501';
 end if;
 if (email_kind='ALERT' and dispatch=target and sender_user is null and reply_body is null)
   or (email_kind='REPLY' and dispatch<>target and sender_user is not null and length(reply_body) between 20 and 2000) then
  select * into enquiry from public.orellis_website_inquiries where id=target;
 else
  raise exception 'Invalid outbound enquiry email' using errcode='22023';
 end if;
 if not found then return jsonb_build_object('state','NOT_FOUND'); end if;

 -- Bound notifications triggered by unauthenticated traffic even across IPs.
 if email_kind='ALERT' then
  perform pg_catalog.pg_advisory_xact_lock(70207,1);
  if (select count(*) from public.orellis_inquiry_outbound_email where kind='ALERT' and created_at>now()-interval '1 minute')>=10
     or (select count(*) from public.orellis_inquiry_outbound_email where kind='ALERT' and created_at>now()-interval '24 hours')>=150 then
   return jsonb_build_object('state','RATE_LIMITED');
  end if;
 end if;

 insert into public.orellis_inquiry_outbound_email(id,inquiry_id,kind,actor,body)
 values(dispatch,target,email_kind,sender_user,reply_body) on conflict(id) do nothing
 returning * into m;
 if not found then
  select * into m from public.orellis_inquiry_outbound_email where id=dispatch for update;
  if m.inquiry_id<>target or m.kind<>email_kind or m.actor is distinct from sender_user or m.body is distinct from reply_body then
   return jsonb_build_object('state','CONFLICT');
  end if;
  if m.status='ACCEPTED' then return jsonb_build_object('state','ACCEPTED'); end if;
  -- Resend holds idempotency keys for 24 hours. Leave a margin and never retry outside it.
  if m.attempts>=5 or m.created_at<now()-interval '23 hours' then
   return jsonb_build_object('state','EXPIRED');
  end if;
  if m.status='PENDING' and m.updated_at>now()-interval '1 minute' then
   return jsonb_build_object('state','PENDING');
  end if;
  update public.orellis_inquiry_outbound_email set status='PENDING',attempts=attempts+1,updated_at=now()
   where id=dispatch returning * into m;
 end if;
 return jsonb_build_object('state','READY','attempt',m.attempts,'recipient',case when email_kind='REPLY' then enquiry.email end,
  'category',enquiry.inquiry_kind,'body',m.body);
end;
$$;

create or replace function public.orellis_admin_inquiry_email_history(target uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'aal','')<>'aal2'
    or public.orellis_has_admin_permission('communications.manage') is not true then
  raise exception 'Verified communications administrator access is required' using errcode='42501';
 end if;
 return jsonb_build_object(
  'alert',(select status from public.orellis_inquiry_outbound_email where inquiry_id=target and kind='ALERT'),
  'replies',coalesce((select jsonb_agg(to_jsonb(row_data) order by created_at desc,id desc) from (
   select id,body,status,created_at,updated_at,actor=auth.uid() and attempts<5 and created_at>now()-interval '23 hours' as can_retry
   from public.orellis_inquiry_outbound_email where inquiry_id=target and kind='REPLY'
   order by created_at desc,id desc limit 20
  ) row_data),'[]'::jsonb)
 );
end;
$$;

revoke all on function public.orellis_reserve_inquiry_email(uuid,uuid,text,uuid,text),
 public.orellis_admin_inquiry_email_history(uuid) from public,anon,authenticated;
grant execute on function public.orellis_reserve_inquiry_email(uuid,uuid,text,uuid,text) to service_role;
grant execute on function public.orellis_admin_inquiry_email_history(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
