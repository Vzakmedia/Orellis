begin;
create table public.care_coordinator_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id),
  client_id uuid not null references public.clients(id),
  request_id uuid not null,
  kind text not null check (kind in ('MESSAGE', 'CARE_REQUEST')),
  body text not null check (char_length(btrim(body)) between 1 and 1600),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  unique (sender_id, request_id)
);
create index care_coordinator_sender_recent on public.care_coordinator_messages(sender_id, created_at desc);
create index care_coordinator_inbox_recent on public.care_coordinator_messages(created_at desc);
alter table public.care_coordinator_messages enable row level security;
revoke all on public.care_coordinator_messages from public, anon, authenticated;

create function public.orellis_send_care_coordinator_message(target_client uuid, request_key uuid, message_kind text, message_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := public.orellis_v2_me(); existing public.care_coordinator_messages; saved uuid;
begin
  if actor is null or public.orellis_v2_role() is distinct from 'family' or not exists (
    select 1 from public.clients c where c.id=target_client and (c.guardian_id=actor or c.care_recipient_profile_id=actor)
  ) then raise exception 'An active family account linked to this care recipient is required.' using errcode='42501'; end if;
  if request_key is null or message_kind is null or message_kind not in ('MESSAGE','CARE_REQUEST')
    or coalesce(char_length(btrim(message_body)),0) not between 1 and 1600
  then raise exception 'Enter a message between 1 and 1,600 characters.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('care-coordinator:' || actor::text,0));
  select * into existing from public.care_coordinator_messages m where m.sender_id=actor and m.request_id=request_key;
  if found then
    if existing.client_id=target_client and existing.kind=message_kind and existing.body=btrim(message_body) then return existing.id; end if;
    raise exception 'This submission ID is already in use.' using errcode='22023';
  end if;
  if (select count(*) from public.care_coordinator_messages m where m.sender_id=actor and m.created_at > now() - interval '1 hour') >= 30
  then raise exception 'Too many messages. Try again later or call your agency directly.'; end if;
  insert into public.care_coordinator_messages(sender_id, client_id, request_id, kind, body)
    values(actor, target_client, request_key, message_kind, btrim(message_body)) returning id into saved;
  return saved;
end;
$$;

create function public.orellis_family_care_coordinator_history(target_client uuid)
returns table(id uuid, kind text, body text, created_at timestamptz, reviewed_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := public.orellis_v2_me();
begin
  if actor is null or public.orellis_v2_role() is distinct from 'family' or not exists (
    select 1 from public.clients c where c.id=target_client and (c.guardian_id=actor or c.care_recipient_profile_id=actor)
  ) then raise exception 'An active family account linked to this care recipient is required.' using errcode='42501'; end if;
  return query select m.id,m.kind,m.body,m.created_at,m.reviewed_at from public.care_coordinator_messages m
    where m.sender_id=actor and m.client_id=target_client order by m.created_at desc,m.id desc limit 50;
end;
$$;

create function public.orellis_admin_care_coordinator_inbox(show_reviewed boolean default false)
returns table(id uuid, kind text, body text, created_at timestamptz, reviewed_at timestamptz, sender_name text, recipient_name text)
language plpgsql stable security definer set search_path='' as $$
begin
  if public.orellis_v2_me() is null or public.orellis_has_admin_permission('communications.manage') is not true
  then raise exception 'Authorized communications administrator required.' using errcode='42501'; end if;
  return query select m.id,m.kind,m.body,m.created_at,m.reviewed_at,p.full_name::text,c.client_name::text
    from public.care_coordinator_messages m join public.profiles p on p.id=m.sender_id join public.clients c on c.id=m.client_id
    where (m.reviewed_at is not null)=coalesce(show_reviewed,false) order by m.created_at desc,m.id desc limit 50;
end;
$$;

create function public.orellis_admin_review_care_coordinator_message(target uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid := public.orellis_v2_me();
begin
  if actor is null or public.orellis_has_admin_permission('communications.manage') is not true
  then raise exception 'Authorized communications administrator required.' using errcode='42501'; end if;
  update public.care_coordinator_messages set reviewed_at=now(), reviewed_by=actor where id=target and reviewed_at is null;
end;
$$;

revoke all on function public.orellis_send_care_coordinator_message(uuid,uuid,text,text),
  public.orellis_family_care_coordinator_history(uuid), public.orellis_admin_care_coordinator_inbox(boolean),
  public.orellis_admin_review_care_coordinator_message(uuid) from public, anon, authenticated;
grant execute on function public.orellis_send_care_coordinator_message(uuid,uuid,text,text),
  public.orellis_family_care_coordinator_history(uuid), public.orellis_admin_care_coordinator_inbox(boolean),
  public.orellis_admin_review_care_coordinator_message(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
