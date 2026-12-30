-- Authenticated, profile-bound SMS consent. Apply after SMS governance.
-- This does not enable messaging, clear STOP, register A2P, or represent legal approval.
begin;

create or replace function public.orellis_self_sms_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); p public.profiles; normalized text;
begin
 if actor is null then raise exception 'Authenticated profile required'; end if;
 select * into p from public.profiles where id=actor and access_status='ACTIVE' and role<>'admin';
 if not found then raise exception 'Active non-administrator profile required'; end if;
 normalized:=trim(coalesce(p.phone,''));
 if normalized!~'^\+[1-9][0-9]{7,14}$' then raise exception 'Add a valid E.164 phone to your profile before managing SMS consent'; end if;
 return jsonb_build_object(
  'name',p.full_name,
  'phone_e164',normalized,
  'consents',coalesce((select jsonb_agg(jsonb_build_object('purpose',c.purpose,'status',c.status) order by c.purpose)
   from public.orellis_sms_consents c where c.profile_id=actor),'[]'::jsonb),
  'suppressed',exists(select 1 from public.orellis_sms_suppressions s where s.phone_e164=normalized),
  'suppression_reason',(select s.reason from public.orellis_sms_suppressions s where s.phone_e164=normalized)
 );
end $$;

create or replace function public.orellis_self_save_sms_consent(consent_purpose text,granted boolean) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.orellis_v2_me(); p public.profiles; normalized text; prior jsonb;
begin
 if actor is null or consent_purpose not in('ACCOUNT','SCHEDULE') then raise exception 'Authenticated profile and valid purpose required'; end if;
 select * into p from public.profiles where id=actor and access_status='ACTIVE' and role<>'admin' for update;
 if not found then raise exception 'Active non-administrator profile required'; end if;
 normalized:=trim(coalesce(p.phone,''));
 if normalized!~'^\+[1-9][0-9]{7,14}$' then raise exception 'Add a valid E.164 phone to your profile before managing SMS consent'; end if;
 select coalesce(jsonb_build_object('purpose',purpose,'status',status),'{}'::jsonb) into prior
 from public.orellis_sms_consents where profile_id=actor and purpose=consent_purpose;
 prior:=coalesce(prior,'{}'::jsonb);
 insert into public.orellis_sms_consents(profile_id,phone_e164,purpose,status,source,evidence,consented_at,revoked_at,recorded_by)
 values(actor,normalized,consent_purpose,case when granted then 'GRANTED' else 'REVOKED' end,'WEB_FORM',
  'Authenticated self-service web form; purpose-specific disclosure accepted',
  case when granted then now() end,case when granted then null else now() end,actor)
 on conflict(profile_id,purpose) do update set phone_e164=excluded.phone_e164,status=excluded.status,source=excluded.source,
  evidence=excluded.evidence,consented_at=excluded.consented_at,revoked_at=excluded.revoked_at,recorded_by=excluded.recorded_by,updated_at=now();
 if granted then
  delete from public.orellis_sms_suppressions where phone_e164=normalized and reason='CONSENT_REVOKED';
 else
  insert into public.orellis_sms_suppressions(phone_e164,reason,source) values(normalized,'CONSENT_REVOKED','AUTHENTICATED_WEB_FORM')
  on conflict(phone_e164) do update set reason=excluded.reason,source=excluded.source,updated_at=now()
   where public.orellis_sms_suppressions.reason='CONSENT_REVOKED';
 end if;
 insert into public.admin_audit(actor_auth_id,target_profile_id,action,before_state,after_state)
 values(auth.uid(),actor,'SMS_SELF_SERVICE_CONSENT',prior,
  jsonb_build_object('purpose',consent_purpose,'status',case when granted then 'GRANTED' else 'REVOKED' end,'source','WEB_FORM'));
end $$;

revoke all on function public.orellis_self_sms_workspace(),public.orellis_self_save_sms_consent(text,boolean) from public,anon,authenticated;
grant execute on function public.orellis_self_sms_workspace(),public.orellis_self_save_sms_consent(text,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
