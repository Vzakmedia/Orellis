begin;

create table if not exists public.orellis_service_tiers(
 code text primary key check(length(code) between 2 and 80),
 label text not null check(length(label) between 2 and 100),
 active boolean not null default true,
 sort_order integer not null default 100
);
create table if not exists public.orellis_payer_types(
 code text primary key check(length(code) between 2 and 80),
 label text not null check(length(label) between 2 and 100),
 active boolean not null default true,
 sort_order integer not null default 100
);
insert into public.orellis_service_tiers(code,label,sort_order) values
 ('COMPANION_CARE','Companion care',10),('PERSONAL_CARE','Personal care',20),
 ('RESPITE_CARE','Respite care',30),('COMPLEX_HOME_CARE','Complex home care',40)
on conflict(code) do nothing;
insert into public.orellis_payer_types(code,label,sort_order) values
 ('PRIVATE_PAY','Private pay',10),('LONG_TERM_CARE_INSURANCE','Long-term care insurance',20),
 ('MEDICAID_WAIVER','Medicaid waiver',30),('FACILITY_CONTRACT','Facility contract',40)
on conflict(code) do nothing;
-- Preserve any existing intake values as selectable options before enforcing future saves.
insert into public.orellis_service_tiers(code,label,sort_order)
 select distinct service_tier,service_tier,90 from public.clients where length(trim(service_tier)) between 2 and 80
on conflict(code) do nothing;
insert into public.orellis_payer_types(code,label,sort_order)
 select distinct payer_type,payer_type,90 from public.clients where length(trim(payer_type)) between 2 and 80
on conflict(code) do nothing;

alter table public.orellis_service_tiers enable row level security;
alter table public.orellis_payer_types enable row level security;
revoke all on public.orellis_service_tiers,public.orellis_payer_types from public,anon,authenticated;

alter table public.clients add column if not exists supervising_rn_id uuid references public.profiles(id);
update public.clients c set supervising_rn_id=p.id
from public.profiles p
where c.supervising_rn_id is null and p.role='clinician_rn' and lower(p.full_name)=lower(c.supervising_rn_name);

create or replace function public.orellis_admin_client_intake_options() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 return jsonb_build_object(
  'service_tiers',coalesce((select jsonb_agg(jsonb_build_object('value',code,'label',label) order by sort_order,label) from public.orellis_service_tiers where active),'[]'::jsonb),
  'payer_types',coalesce((select jsonb_agg(jsonb_build_object('value',code,'label',label) order by sort_order,label) from public.orellis_payer_types where active),'[]'::jsonb),
  'supervising_rns',coalesce((select jsonb_agg(jsonb_build_object('value',id,'label',full_name) order by full_name) from public.profiles
    where role='clinician_rn' and access_status='ACTIVE'),'[]'::jsonb)
 );
end $$;

create or replace function public.orellis_admin_save_client(target uuid,payload jsonb,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare client_id uuid;recipient_profile uuid;rn_id uuid;rn public.profiles;base_payload jsonb;
begin
 if not public.orellis_is_admin() then raise exception 'Administrator authorization required' using errcode='42501';end if;
 if jsonb_typeof(payload) is distinct from 'object' or exists(select 1 from jsonb_object_keys(payload) k where k not in
  ('client_name','guardian_id','address','city','service_tier','payer_type','hourly_bill_rate','supervising_rn_id',
   'next_rn_supervisory_visit','home_safety_passed','archived','care_recipient_profile_id'))
 then raise exception 'Unsupported client field';end if;
 if not exists(select 1 from public.orellis_service_tiers where code=payload->>'service_tier' and active)
  or not exists(select 1 from public.orellis_payer_types where code=payload->>'payer_type' and active)
 then raise exception 'Choose an active service tier and payer type';end if;
 recipient_profile:=nullif(payload->>'care_recipient_profile_id','')::uuid;
 if recipient_profile is not null and not exists(select 1 from public.profiles where id=recipient_profile and role='family' and access_status='ACTIVE')
 then raise exception 'Care-recipient login must be an active client and family account';end if;
 rn_id:=nullif(payload->>'supervising_rn_id','')::uuid;
 select * into rn from public.profiles where id=rn_id and role='clinician_rn' and access_status='ACTIVE';
 if rn.id is null then raise exception 'Choose an active supervising RN';end if;
 base_payload:=(payload-array['care_recipient_profile_id','supervising_rn_id'])||jsonb_build_object('supervising_rn_name',rn.full_name);
 client_id:=public.orellis_admin_save_operation('clients',target,base_payload,expected_version);
 update public.clients set care_recipient_profile_id=recipient_profile,supervising_rn_id=rn.id where id=client_id;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),client_id,'CLIENT_INTAKE_OPTIONS_SAVED','{}'::jsonb,
  jsonb_build_object('care_recipient_profile_id',recipient_profile,'supervising_rn_id',rn.id,'service_tier',payload->>'service_tier','payer_type',payload->>'payer_type'));
 return client_id;
end $$;

revoke all on function public.orellis_admin_client_intake_options(),public.orellis_admin_save_client(uuid,jsonb,text) from public,anon;
grant execute on function public.orellis_admin_client_intake_options(),public.orellis_admin_save_client(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
