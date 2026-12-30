-- Requires the website inquiries table and the administrative role foundation.
begin;

alter table public.orellis_website_inquiries
 add column if not exists source_pathway text not null default 'general'
  check (source_pathway in ('general','home-care','facility-staffing','careers')),
 add column if not exists workflow_status text not null default 'NEW'
  check (workflow_status in ('NEW','IN_PROGRESS','RESOLVED'));

create index if not exists orellis_website_inquiries_inbox
 on public.orellis_website_inquiries(created_at desc,id desc);

create table if not exists public.orellis_website_inquiry_reads(
 inquiry_id uuid not null references public.orellis_website_inquiries(id) on delete cascade,
 reader_id uuid not null references auth.users(id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(inquiry_id,reader_id)
);
alter table public.orellis_website_inquiry_reads enable row level security;
revoke all on table public.orellis_website_inquiry_reads from public,anon,authenticated;
alter table public.orellis_website_inquiries enable row level security;
revoke all on table public.orellis_website_inquiries from public,anon,authenticated;
grant select,insert,update on table public.orellis_website_inquiries to service_role;

create or replace function public.orellis_admin_inquiry_inbox(
 category text default null, pathway text default null,
 workflow text default null, reading text default null, page_offset integer default 0
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'aal','') <> 'aal2'
    or public.orellis_has_admin_permission('communications.manage') is not true then
  raise exception 'Verified communications administrator access is required' using errcode='42501';
 end if;

 with filtered as (
  select i.id,i.request_id,i.name,i.email,i.inquiry_kind,i.message,i.source_pathway,i.workflow_status,i.created_at,
   r.read_at is not null as is_read
  from public.orellis_website_inquiries i
  left join public.orellis_website_inquiry_reads r on r.inquiry_id=i.id and r.reader_id=auth.uid()
  where (category is null or i.inquiry_kind=category)
    and (pathway is null or i.source_pathway=pathway)
    and (workflow is null or i.workflow_status=workflow)
    and (reading is null or (reading='read' and r.read_at is not null) or (reading='unread' and r.read_at is null))
  order by i.created_at desc,i.id desc
  limit 26 offset greatest(page_offset,0)
 )
 select jsonb_build_object(
  'items',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id desc)
   from (select * from filtered order by created_at desc,id desc limit 25) p),'[]'::jsonb),
  'has_more',(select count(*)>25 from filtered),
  'unread',(select count(*) from public.orellis_website_inquiries i
    where not exists(select 1 from public.orellis_website_inquiry_reads r where r.inquiry_id=i.id and r.reader_id=auth.uid()))
 ) into result;
 return result;
end;
$$;

create or replace function public.orellis_admin_update_inquiry(
 target uuid, mark_read boolean default null, next_status text default null
) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->>'aal','') <> 'aal2'
    or public.orellis_has_admin_permission('communications.manage') is not true then
  raise exception 'Verified communications administrator access is required' using errcode='42501';
 end if;
 if (mark_read is null) = (next_status is null)
    or (next_status is not null and next_status not in ('NEW','IN_PROGRESS','RESOLVED')) then
  raise exception 'Choose one valid inbox update' using errcode='22023';
 end if;
 if next_status is not null then
  update public.orellis_website_inquiries set workflow_status=next_status,updated_at=now() where id=target;
  if not found then raise exception 'Inquiry not found' using errcode='P0002'; end if;
 elsif mark_read then
  insert into public.orellis_website_inquiry_reads(inquiry_id,reader_id) values(target,auth.uid())
  on conflict(inquiry_id,reader_id) do nothing;
 else
  delete from public.orellis_website_inquiry_reads where inquiry_id=target and reader_id=auth.uid();
 end if;
end;
$$;

revoke all on function public.orellis_admin_inquiry_inbox(text,text,text,text,integer),
 public.orellis_admin_update_inquiry(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.orellis_admin_inquiry_inbox(text,text,text,text,integer),
 public.orellis_admin_update_inquiry(uuid,boolean,text) to authenticated;
notify pgrst,'reload schema';
commit;
