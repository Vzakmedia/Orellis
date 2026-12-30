-- Apply as postgres AFTER earlier migrations. No provider credentials required.
begin;
create table public.payroll_exports (
 id uuid primary key,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 period_start date not null,
 period_end date not null,
 shift_ids uuid[] not null,
 rows jsonb not null,
 check(period_end >= period_start and period_end-period_start <= 30)
);
create table public.payroll_export_shifts (
 shift_id uuid primary key references public.shifts(id),
 export_id uuid not null references public.payroll_exports(id)
);
alter table public.payroll_exports enable row level security;
alter table public.payroll_export_shifts enable row level security;
revoke all on public.payroll_exports,public.payroll_export_shifts from public,anon,authenticated;

create function public.orellis_payroll_authorized() returns boolean
language sql stable security definer set search_path='' as $$
 select public.orellis_is_admin() is true and coalesce(auth.jwt()->>'aal','')='aal2'
$$;

-- Deliberately omits patient/facility names, notes, signatures, vitals and addresses.
create function public.orellis_payroll_sources(first_day date,last_day date) returns setof jsonb
language sql stable security definer set search_path='' as $$
 select payload || jsonb_build_object('version',md5(payload::text))
 from (
  select jsonb_build_object(
   'shift_id',s.id,'staff_id',p.id,'staff_name',p.full_name,
   'service_date',s.shift_date,'role',s.role_required,
   'clock_in_utc',to_char(e.clock_in_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'clock_out_utc',to_char(e.clock_out_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'unpaid_meal_minutes',coalesce(e.meal_break_minutes,0),
   'paid_seconds',round(extract(epoch from(e.clock_out_at-e.clock_in_at))-coalesce(e.meal_break_minutes,0)*60,6),
   'payable_hours',round((extract(epoch from(e.clock_out_at-e.clock_in_at))-coalesce(e.meal_break_minutes,0)*60)/3600,6),
   'reference_hourly_pay_rate_usd',round(s.pay_rate::numeric,2),
   'approved_at',s.approved_at,'approved_by',s.approved_by
  ) as payload
  from public.shifts s join public.evv_logs e on e.shift_id=s.id
  join public.profiles p on p.id=s.assigned_staff_id
  where s.shift_date between first_day and last_day
   and s.status='APPROVED' and s.approved_at is not null and s.approved_by is not null
   and e.signed_at is not null and length(trim(coalesce(e.signer_name,'')))>0
   and length(trim(coalesce(p.full_name,'')))>0
   and e.clock_out_at>e.clock_in_at and e.clock_out_at-e.clock_in_at<=interval '24 hours'
   and coalesce(e.meal_break_minutes,0)>=0
   and extract(epoch from(e.clock_out_at-e.clock_in_at))>coalesce(e.meal_break_minutes,0)*60
   and s.pay_rate>0 and s.pay_rate<=9999
   and not exists(select 1 from public.payroll_export_shifts x where x.shift_id=s.id)
 ) q
$$;
revoke all on function public.orellis_payroll_sources(date,date) from public,anon,authenticated;

create function public.orellis_payroll_workspace(first_day date,last_day date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare candidates jsonb;
begin
 if public.orellis_payroll_authorized() is not true then raise exception 'Active root administrator and MFA required' using errcode='42501'; end if;
 if first_day is null or last_day is null or last_day<first_day or last_day-first_day>30 then raise exception 'Choose a date range of at most 31 days'; end if;
 select coalesce(jsonb_agg(r order by r->>'service_date',r->>'shift_id'),'[]'::jsonb) into candidates
 from (select r from public.orellis_payroll_sources(first_day,last_day) r limit 501) q;
 if jsonb_array_length(candidates)>500 then raise exception 'More than 500 eligible records. Narrow the date range'; end if;
 return jsonb_build_object('candidates',candidates,'history',coalesce((
  select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (
   select id,created_at,period_start,period_end,jsonb_array_length(rows) as row_count
   from public.payroll_exports order by created_at desc,id limit 50
  ) h),'[]'::jsonb));
end $$;

create function public.orellis_payroll_create_export(request_id uuid,first_day date,last_day date,expected jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; snapshot jsonb; previous public.payroll_exports;
begin
 if public.orellis_payroll_authorized() is not true then raise exception 'Active root administrator and MFA required' using errcode='42501'; end if;
 if request_id is null or first_day is null or last_day is null or last_day<first_day or last_day-first_day>30
  or jsonb_typeof(expected) is distinct from 'object' then raise exception 'Valid request, date range and reviewed versions required'; end if;
 select array_agg(key::uuid order by key::uuid) into ids from jsonb_object_keys(expected) key;
 if coalesce(cardinality(ids),0) not between 1 and 200 then raise exception 'Select 1–200 approved timecards'; end if;
 -- Serializes duplicate requests and overlapping batches before checking reservations.
 perform pg_advisory_xact_lock(hashtextextended('orellis-payroll-exports',0));
 select * into previous from public.payroll_exports where id=request_id;
 if found then
  if previous.created_by<>auth.uid() or previous.shift_ids<>ids or previous.period_start<>first_day or previous.period_end<>last_day then
   raise exception 'Request ID already used for another export';
  end if;
  return jsonb_build_object('id',previous.id,'created_at',previous.created_at,'rows',previous.rows);
 end if;
 -- Lock source rows so the reviewed versions cannot change during snapshot creation.
 perform 1 from public.shifts where id=any(ids) order by id for update;
 perform 1 from public.evv_logs where shift_id=any(ids) order by shift_id for update;
 perform 1 from public.profiles where id in(select assigned_staff_id from public.shifts where id=any(ids)) order by id for share;
 select coalesce(jsonb_agg(r-'version' order by r->>'service_date',r->>'shift_id'),'[]'::jsonb) into snapshot
 from public.orellis_payroll_sources(first_day,last_day) r
 where (r->>'shift_id')::uuid=any(ids) and expected->>(r->>'shift_id')=r->>'version';
 if jsonb_array_length(snapshot)<>cardinality(ids) then
  raise exception 'Timecards changed, are invalid, or were already exported. Reload and review again';
 end if;
 insert into public.payroll_exports(id,created_by,period_start,period_end,shift_ids,rows)
 values(request_id,auth.uid(),first_day,last_day,ids,snapshot);
 insert into public.payroll_export_shifts(shift_id,export_id) select unnest(ids),request_id;
 return jsonb_build_object('id',request_id,'created_at',now(),'rows',snapshot);
end $$;

create function public.orellis_payroll_download(export_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if public.orellis_payroll_authorized() is not true then raise exception 'Active root administrator and MFA required' using errcode='42501'; end if;
 select jsonb_build_object('id',id,'created_at',created_at,'rows',rows) into result from public.payroll_exports where id=export_id;
 if result is null then raise exception 'Export not found'; end if;
 return result;
end $$;
revoke all on function public.orellis_payroll_authorized(),public.orellis_payroll_workspace(date,date),
 public.orellis_payroll_create_export(uuid,date,date,jsonb),public.orellis_payroll_download(uuid) from public,anon,authenticated;
grant execute on function public.orellis_payroll_workspace(date,date),
 public.orellis_payroll_create_export(uuid,date,date,jsonb),public.orellis_payroll_download(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
