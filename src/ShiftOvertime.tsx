import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from './lib/backend';

type Request = { shift_id: string; minutes: number; reason: string; status: 'PENDING' | 'APPROVED' | 'DENIED'; posted_end: string; shift_date: string; unit: string; staff_name: string };
const statusLabel = { PENDING: 'Pending', APPROVED: 'Approved', DENIED: 'Declined' };
const button = 'min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60';
const field = 'min-h-11 w-full rounded-lg border border-slate-400 bg-white p-2 text-base focus-visible:outline-2 focus-visible:outline-navy';

export function ShiftOvertime({ shiftId, facilityId, postedEnd, now }: { shiftId?: string; facilityId?: string; postedEnd?: string; now?: number }) {
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [error, setError] = useState(''), [actionError, setActionError] = useState(''), [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [composer, setComposer] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      const result = await supabase.rpc('orellis_shift_overtime_workspace', { target: shiftId ?? null, facility: facilityId ?? null }).abortSignal(abort.signal);
      if (abort.signal.aborted) return;
      if (result.error) { setError('Overtime requests aren’t available. Contact your Orellis supervisor.'); return; }
      setRequests((result.data ?? []) as Request[]); setError('');
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, [shiftId, facilityId, revision]);

  async function save(rpc: string, payload: Record<string, unknown>) {
    setBusy(true); setActionError('');
    try {
      const result = await supabase.rpc(rpc, payload);
      if (result.error) { setActionError(result.error.message); return; }
      setComposer(false); setRevision(value => value + 1);
    } finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save('orellis_request_shift_overtime', { target: shiftId, extra_minutes: Number(form.get('minutes')), explanation: String(form.get('reason') || '').trim() });
  }
  const visible = shiftId ? requests : requests?.filter(item => item.status === 'PENDING');
  const beforeEnd = !!postedEnd && (now ?? Date.now()) < Date.parse(postedEnd);
  return <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-navy">
    <h2 className="text-base font-semibold">{shiftId ? 'Need more time on this shift?' : 'Overtime requests'}</h2>
    <p className="text-sm leading-6 text-slate-700">{shiftId ? 'You have five minutes after the scheduled end (or approved overtime end) to sign and clock out before the system can close the visit. The grace period does not add paid time. Report any additional work or missed time to your supervisor.' : 'Approve overtime before the posted end. The five-minute manual clock-out grace period does not extend the approval deadline or add paid time.'}</p>
    {error ? <p role="alert" className="text-sm text-red-900">{error}</p> : !requests ? <p role="status" className="text-sm">Checking requests…</p> : visible?.length ? (
      <ul className="space-y-2">{visible.map(item => <li key={item.shift_id} className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
        {!shiftId && <p className="font-semibold">{item.staff_name} · {item.unit} · {item.shift_date}</p>}
        <p>{item.minutes} extra minutes · {statusLabel[item.status]}</p>
        <p className="wrap-anywhere text-slate-700">{item.reason}</p>
        {!shiftId && <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy || Date.now() >= Date.parse(item.posted_end)} onClick={() => void save('orellis_review_shift_overtime', { target: item.shift_id, approve: true })}>Approve overtime</button>
          <button type="button" className={button} disabled={busy} onClick={() => void save('orellis_review_shift_overtime', { target: item.shift_id, approve: false })}>Decline request</button>
        </div>}
      </li>)}</ul>
    ) : shiftId && beforeEnd ? composer ? <form onSubmit={submit} className="grid gap-3">
      <label className="grid gap-1.5 text-sm font-semibold">Extra minutes (1–240)<input className={field} type="number" name="minutes" min={1} max={240} step={1} required /></label>
      <label className="grid gap-1.5 text-sm font-semibold">Reason (no clinical or patient details)<textarea className={field} name="reason" minLength={5} maxLength={300} required /></label>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={busy}>Submit overtime request</button><button type="button" className={button} disabled={busy} onClick={() => setComposer(false)}>Cancel</button></div>
    </form> : <button type="button" className={button} onClick={() => setComposer(true)}>Request overtime</button> : <p className="text-sm text-slate-700">{shiftId ? 'The posted shift end has passed.' : 'No pending requests in this view.'}</p>}
    {actionError && <p role="alert" className="text-sm text-red-900">{actionError}</p>}
  </section>;
}
