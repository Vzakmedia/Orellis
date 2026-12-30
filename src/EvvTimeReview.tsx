import { useState, type FormEvent } from 'react';
import { supabase } from './lib/backend';

const button = 'inline-flex min-h-11 items-center rounded-lg border border-slate-400 bg-white px-4 py-2 text-sm font-semibold text-navy focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60';
const errorText = (error: unknown) => error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Request failed.';

export function ReportEvvTime({ shiftId }: { shiftId: string }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || message.trim().length < 5) return;
    setBusy(true);
    setError('');
    try {
      const result = await supabase.rpc('orellis_report_evv_time', { target: shiftId, explanation: message.trim() });
      if (result.error) throw result.error;
      setMessage('');
      setSent(true);
    } catch (err) {
      setError(`${errorText(err)} Contact the agency if you cannot submit your report.`);
    } finally {
      setBusy(false);
    }
  }
  return <details className="rounded-xl border border-slate-300 bg-white p-4 text-navy">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-gold">Report extra work or a break discrepancy</summary>
    {sent ? <p role="status" className="text-sm leading-6">Report saved for agency review. Your EVV record was not changed.</p> : <form onSubmit={report} className="space-y-3">
      <label className="grid gap-2 text-sm leading-6">Describe the time worked or the break in question. Include times or minutes, but no patient information.
        <textarea className="min-h-11 rounded-lg border border-slate-400 px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-gold" rows={3} required minLength={5} maxLength={500} value={message} onChange={event => setMessage(event.target.value)} disabled={busy} />
      </label>
      {error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}
      <button className={button} disabled={busy || message.trim().length < 5}>{busy ? 'Saving…' : 'Send to agency review'}</button>
    </form>}
  </details>;
}

type Review = {
  shift_id: string; service_date: string; shift_status: string; recorded_end: string;
  eligible_end: string | null; recorded_meal: number; eligible_meal: number | null;
  system_closed: boolean; time_outside_window: boolean; break_discrepancy: boolean; staff_report: string | null;
};
const clock = (value: string | null) => value ? new Date(value).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'short', timeStyle: 'short' }) : 'Unavailable';

export function EvvTimeReview({ from, to }: { from: string; to: string }) {
  const [rows, setRows] = useState<Review[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    if (busy) return;
    setBusy(true);
    setRows(null);
    setError('');
    try {
      const result = await supabase.rpc('orellis_evv_time_review', { first_day: from, last_day: to });
      if (result.error) throw result.error;
      setRows(result.data ?? []);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return <section className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950" aria-label="EVV time discrepancies">
    <h3 className="font-serif text-lg font-bold">EVV time discrepancies</h3>
    <p className="text-sm leading-6">Review capped time and staff reports separately. Timecard approval does not resolve a report or determine wages owed.</p>
    <p className="text-sm leading-6">Uses the service dates below: {from || 'not set'} through {to || 'not set'} (ET).</p>
    <button className={button} onClick={() => void load()} disabled={busy || !from || !to || from > to}>{busy ? 'Loading…' : 'Load EVV discrepancies'}</button>
    {error && <p role="alert" className="text-sm leading-6">{error}</p>}
    {rows && <p role="status" className="text-sm">{rows.length > 250 ? 'More than 250 matches. Narrow the service dates for a complete list.' : rows.length ? `${rows.length} timecards with discrepancies.` : 'No discrepancies found in this period.'}</p>}
    {rows && rows.length > 0 && <ul className="space-y-3">{rows.slice(0, 250).map(row => <li key={row.shift_id} className="space-y-1 rounded-xl border border-amber-200 bg-white p-3 text-sm leading-6">
      <p className="font-semibold">{row.service_date} · {row.system_closed ? 'System clock-out' : 'Manual clock-out'} · {row.shift_status === 'APPROVED' ? 'Timecard approved' : 'Timecard pending'}</p>
      <p className="break-all">Shift {row.shift_id}</p>
      <p>{row.system_closed ? 'System end (not an observed departure)' : 'Recorded end'}: {clock(row.recorded_end)} ET · Eligible end: {clock(row.eligible_end)} ET</p>
      {row.time_outside_window && <p>Time falls outside the eligible end or the end could not be determined.</p>}
      {row.break_discrepancy && <p>Review meal record: {row.recorded_meal} recorded minutes, {row.eligible_meal ?? 'unknown'} eligible deduction.</p>}
      {row.staff_report && <p className="whitespace-pre-wrap break-words"><strong>Staff report:</strong> {row.staff_report}</p>}
    </li>)}</ul>}
  </section>;
}
