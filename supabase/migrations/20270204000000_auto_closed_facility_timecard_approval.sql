-- Permit an authorized facility supervisor to explicitly approve a system
-- auto-closed timecard without misrepresenting it as clinician-signed.
begin;

create or replace function public.orellis_v2_approve_shift(target uuid,review_note text default '')
returns void language plpgsql security definer set search_path='' as $$
declare
 s public.shifts;
 auto_closed boolean;
begin
 select * into s from public.shifts where id=target for update;
 select coalesce(bool_or(e.auto_clocked_out),false) into auto_closed
 from public.evv_logs e
 where e.shift_id=target and e.clock_out_at is not null;

 if s.id is null or public.orellis_v2_role()<>'facility_don'
  or not public.orellis_v2_facility(s.facility_id)
  or s.status<>'COMPLETED'
  or not exists(
   select 1 from public.evv_logs e
   where e.shift_id=target and e.clock_out_at is not null
    and (e.signed_at is not null or e.auto_clocked_out)
  )
 then
  raise exception 'An authorized DON can approve only a completed signed or system auto-closed facility timecard';
 end if;
 if length(review_note)>500 then raise exception 'Note too long';end if;

 update public.shifts
 set status='APPROVED',approved_at=now(),approved_by=public.orellis_v2_me(),
  approval_note=case
   when auto_closed then concat_ws(E'\n',
    'System auto-closed at scheduled end; supervisor reviewed the unsigned EVV record.',
    nullif(trim(review_note),''))
   else review_note
  end
 where id=target;
end $$;

revoke all on function public.orellis_v2_approve_shift(uuid,text) from public,anon;
grant execute on function public.orellis_v2_approve_shift(uuid,text) to authenticated;

notify pgrst,'reload schema';
commit;
