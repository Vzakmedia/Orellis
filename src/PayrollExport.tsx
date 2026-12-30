import { useEffect, useRef, useState } from 'react';
import { supabase } from './lib/backend';
import { payrollCsv, type PayrollExport as Batch, type PayrollRow } from './lib/payroll-csv';
import migration from '../supabase/migrations/20261210000000_payroll_exports.sql?raw';
import gustoMigration from '../supabase/migrations/20270124000000_gusto_oauth_connection.sql?raw';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { GustoEmployeeMapping } from './GustoEmployeeMapping';

const action = 'min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2 disabled:opacity-60';
const control = 'min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14]';
type History = { id: string; created_at: string; period_start: string; period_end: string; row_count: number };
type GustoStatus = { connected: boolean; environment?: 'sandbox'|'production'; connected_at?: string; token_expires_at?: string };
function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function PayrollExport() {
  const [start, setStart] = useState(() => today().slice(0, 8) + '01'), [end, setEnd] = useState(today);
  const [rows, setRows] = useState<PayrollRow[]>([]), [history, setHistory] = useState<History[]>([]);
  const [selected, setSelected] = useState<string[]>([]), [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [loadedRange, setLoadedRange] = useState('');
  const [gusto,setGusto]=useState<GustoStatus|null>(null),[gustoBusy,setGustoBusy]=useState(false),[gustoError,setGustoError]=useState(''),[gustoNotice,setGustoNotice]=useState('');
  const [gustoAuthorizeUrl,setGustoAuthorizeUrl]=useState('');
  const generation = useRef(0), request = useRef<string | null>(null);
  const currentRange = `${start}/${end}`;
  const stale = loadedRange !== currentRange;
  const chosen = rows.filter(row => selected.includes(row.shift_id));
  async function gustoAction(actionName:'status'|'connect'|'disconnect',environment:'sandbox'|'production'='sandbox') {
    setGustoBusy(true);setGustoError('');setGustoNotice('');if(actionName!=='status')setGustoAuthorizeUrl('');
    try {
      const auth=await supabase.auth.getSession();if(!auth.data.session)throw new Error('Sign in again before managing Gusto.');
      const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/gusto`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${auth.data.session.access_token}`},body:JSON.stringify({action:actionName,environment})});
      const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'Gusto connection service unavailable. Apply the migration and redeploy the Edge Function.');
      setGusto(body);
      if(body.url){setGustoAuthorizeUrl(body.url);setGustoNotice(`Authorization is ready. In the Gusto Developer Portal, register this exact redirect URI for the same client ID: ${body.redirectUri} Then continue in a new tab. Gusto requires an exact match, including https, path, and any trailing slash.`);return;}
      if(body.message)setGustoNotice(body.message);
    } catch(error){setGustoError(error instanceof Error?error.message:'Gusto connection failed.');}
    finally{setGustoBusy(false);}
  }
  async function load() {
    const token = ++generation.current;
    setBusy(true); setError(''); setRows([]); setSelected([]); setReviewed(false); setLoadedRange(''); request.current = null;
    try {
      const result = await supabase.rpc('orellis_payroll_workspace', { first_day: start, last_day: end });
      if (result.error) throw new Error(result.error.message);
      if (!Array.isArray(result.data?.candidates) || !Array.isArray(result.data?.history)) throw new Error('Unexpected payroll response.');
      if (token === generation.current) { setRows(result.data.candidates); setHistory(result.data.history); setLoadedRange(currentRange); }
    } catch (e) { if (token === generation.current) { setHistory([]); setError(e instanceof Error ? e.message : 'Unable to load payroll records.'); } }
    finally { if (token === generation.current) setBusy(false); }
  }
  useEffect(() => { void load();void gustoAction('status'); return () => { generation.current++; }; }, []);
  function saveCsv(batch: Batch) { download(payrollCsv(batch), `orellis-approved-hours-${batch.id}.csv`, 'text/csv;charset=utf-8'); }
  async function create() {
    if (busy || stale || !reviewed || !chosen.length || chosen.length > 200) return;
    setBusy(true); setError(''); setNotice('');
    request.current ??= crypto.randomUUID();
    try {
      const result = await supabase.rpc('orellis_payroll_create_export', {
        request_id: request.current, first_day: start, last_day: end,
        expected: Object.fromEntries(chosen.map(row => [row.shift_id, row.version])),
      });
      if (result.error) throw new Error(result.error.message);
      saveCsv(result.data);
      setNotice(`Export snapshot ${result.data.id} recorded. CSV download requested—not confirmation of a saved file or payroll import. Re-download from history if needed.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Export not confirmed. Reload and check history before retrying.'); }
    finally { setBusy(false); }
  }
  async function redownload(id: string) {
    setBusy(true); setError('');
    try {
      const result = await supabase.rpc('orellis_payroll_download', { export_id: id });
      if (result.error) throw new Error(result.error.message);
      saveCsv(result.data); setNotice('Existing snapshot download requested. This is the same batch: do not import it twice.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Download failed.'); }
    finally { setBusy(false); }
  }
  const invalidate = () => { setReviewed(false); setSelected([]); setNotice(''); request.current = null; };
  return <section className="space-y-5" aria-label="Approved-hours payroll export">
    <div className="rounded-2xl bg-[#0A2240] p-5 text-white sm:p-7">
      <p className="text-sm font-semibold text-[#f0d681]">PAYROLL PREPARATION</p>
      <h2 className="mt-2 font-serif text-2xl font-semibold">Approved hours. Ready for review.</h2>
      <p className="mt-3 max-w-3xl text-sm leading-7">Download a generic CSV for manual payroll mapping. No provider submission, wages, taxes, deductions, overtime calculation, or payouts are performed.</p>
    </div>
    <section className="space-y-4 rounded-2xl border border-[#dfc77f] bg-[#fcf9ef] p-5" aria-label="Gusto payroll connection">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">W-2 payroll provider</p><h3 className="mt-2 font-serif text-xl font-semibold">Gusto connection</h3><p className="mt-2 max-w-3xl text-sm leading-7 text-slate-700">Authorize Orellis with Gusto using administrator MFA. OAuth tokens are encrypted by the deployed Edge Function and are never returned to this browser.</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${gusto?.connected?'bg-emerald-100 text-emerald-900':'bg-slate-200 text-slate-700'}`}>{gusto?.connected?`Connected · ${gusto.environment}`:'Not connected'}</span></div>
      {gusto?.connected?<div className="space-y-3"><p className="text-sm leading-7 text-slate-700">Connected {gusto.connected_at?new Date(gusto.connected_at).toLocaleString():'through Gusto'}. Company selection, employee matching, approved-hours submission, payroll calculation, tax filing, payment, and W-2 import are not enabled by this connection alone.</p><div className="flex flex-wrap gap-3"><button className={action} disabled={gustoBusy} onClick={()=>void gustoAction('status')}>Refresh connection</button><button className={action} disabled={gustoBusy} onClick={()=>{if(window.confirm('Disconnect Gusto from Orellis? This removes locally stored tokens but does not revoke provider access.'))void gustoAction('disconnect');}}>Disconnect Gusto</button></div></div>:<div className="space-y-3"><p className="text-sm leading-7 text-slate-700">Start with Gusto’s demo environment and synthetic employees. Production authorization is available only for a reviewed rollout; connecting does not submit payroll or create W-2s.</p><div className="flex flex-wrap gap-3"><button className={`${action} !border-[#0A2240] !bg-[#0A2240] !text-white`} disabled={gustoBusy} onClick={()=>void gustoAction('connect','sandbox')}>{gustoBusy?'Checking…':'Prepare Gusto sandbox connection'}</button><button className={action} disabled={gustoBusy} onClick={()=>{if(window.confirm('Connect to Gusto production? Confirm provider approval, redirect registration, and synthetic end-to-end testing are complete.'))void gustoAction('connect','production');}}>Prepare Gusto production connection</button>{gustoAuthorizeUrl&&<a className={`${action} !border-emerald-700 !bg-emerald-700 !text-white`} href={gustoAuthorizeUrl} target="_blank" rel="noopener noreferrer">Continue to Gusto in a new tab</a>}</div></div>}
      {gustoError&&<div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-800"><p>{gustoError}</p><button className={action} onClick={()=>download(gustoMigration,'orellis-gusto-oauth-connection.sql','text/plain')}>Download Gusto connection SQL</button></div>}
      {gustoNotice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{gustoNotice}</p>}
    </section>
    {gusto?.connected&&<GustoEmployeeMapping/>}
    <p className="text-sm leading-7 text-slate-700">The CSV uses approved timecards with valid hours and staff pay rates: signed manual clock-outs or supervisor-approved system clock-outs. Review recorded time that falls outside the eligible export window separately; the CSV is not a determination of wages owed. Administrators can be mapped to Gusto, but their compensation remains provider-managed. Already-exported shifts are excluded.</p>
    <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); setNotice(''); void load(); }}>
      <label className="space-y-2 text-sm font-semibold">First service date<input required disabled={busy} type="date" className={control} value={start} onChange={e => { setStart(e.target.value); invalidate(); }} /></label>
      <label className="space-y-2 text-sm font-semibold">Last service date<input required disabled={busy} type="date" min={start} className={control} value={end} onChange={e => { setEnd(e.target.value); invalidate(); }} /></label>
      <button disabled={busy || !start || !end} className={`${action} self-end`} type="submit">{busy ? 'Working…' : 'Load approved hours'}</button>
      <p className="text-sm leading-6 text-slate-600 sm:col-span-3">Maximum 31-day range; select up to 200 records per batch. Requires root-administrator MFA. No additional secrets required.</p>
    </form>
    {error && <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-800"><p className="break-words">{error}</p><p>If the payroll functions are missing, apply the payroll migration after earlier migrations. Complete administrator MFA before retrying.</p><button className={action} onClick={() => download(migration, 'orellis-payroll-exports.sql', 'text/plain')}>Download payroll setup SQL</button></div>}
    {notice && <p role="status" className="break-words rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{notice}</p>}
    {stale && !busy && !error && <p role="status" className="text-sm text-amber-950">Load this date range before selecting records.</p>}
    <div className="grid gap-3 sm:grid-cols-3">{[
      ['Eligible timecards', stale ? '—' : String(rows.length)],
      ['Selected timecards', String(chosen.length)],
      ['Selected payable hours', chosen.reduce((sum, row) => sum + Number(row.payable_hours), 0).toFixed(6)],
    ].map(([label, value]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="text-sm text-slate-700">{label}</h3><p className="mt-2 break-words text-2xl font-semibold">{value}</p></article>)}</div>
    <div className="flex flex-wrap gap-3">
      <button className={action} disabled={busy || stale || !rows.length} onClick={() => { setSelected(rows.slice(0, 200).map(row => row.shift_id)); setReviewed(false); request.current = null; }}>Select first {Math.min(200, rows.length)} records</button>
      <button className={action} disabled={busy || !selected.length} onClick={invalidate}>Clear selection</button>
    </div>
    <div className="grid gap-3 xl:grid-cols-2">{!stale && rows.map(row => <label key={row.shift_id} className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[#0A2240] focus-visible:ring-2 focus-visible:ring-[#946e14]" checked={selected.includes(row.shift_id)} disabled={busy || (!selected.includes(row.shift_id) && selected.length >= 200)} onChange={e => { setSelected(ids => e.target.checked ? [...ids, row.shift_id] : ids.filter(id => id !== row.shift_id)); setReviewed(false); request.current = null; }} />
      <span className="min-w-0 space-y-2 text-sm leading-6"><span className="block break-words font-semibold">{row.staff_name}</span><span className="block">{row.service_date} · {row.role} · Approved</span><span className="block">{Number(row.payable_hours).toFixed(6)} hours · {row.unpaid_meal_minutes} unpaid meal minutes</span><span className="block">Reference staff pay: ${Number(row.reference_hourly_pay_rate_usd).toFixed(2)}/hr</span><span className="block break-all text-slate-600">Staff ID: {row.staff_id}<br />Shift ID: {row.shift_id}</span></span>
    </label>)}</div>
    {!busy && !stale && !rows.length && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm leading-7">No eligible, unexported approved timecards in this range. Completed-but-unapproved or invalid records are not included. Existing timecard approval tools remain under Billing and facility Timecards.</p>}
    <div className="space-y-4 rounded-2xl border border-[#dfc77f] bg-[#fcf9ef] p-5">
      <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input type="checkbox" disabled={busy || stale || !chosen.length} checked={reviewed} onChange={e => setReviewed(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[#0A2240] focus-visible:ring-2 focus-visible:ring-[#946e14]" /><span>I reviewed selected timecards, staff identifiers, meal deductions and reference pay rates. I will map payroll employee IDs, overtime and earnings rules separately, and prevent duplicate imports.</span></label>
      <button className={`${action} !border-[#0A2240] !bg-[#0A2240] !text-white`} disabled={busy || stale || !reviewed || !chosen.length} onClick={() => void create()}>Record batch & download CSV</button>
      <p className="text-sm leading-7 text-slate-700">Recording a batch reserves these shifts even if your browser blocks the download. Use history to recover it. This does not mark anyone as paid. Store downloaded employee data securely.</p>
    </div>
    <section className="space-y-3" aria-label="Payroll export history">
      <h3 className="font-serif text-xl font-semibold">Recorded export batches</h3>
      <p className="text-sm leading-7 text-slate-700">Latest 50 immutable snapshots across all date ranges. Re-downloads contain the same data and export ID. Reconcile corrections with payroll; do not re-import an existing batch.</p>
      {history.map(batch => <article key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"><div className="min-w-0 text-sm leading-7"><p className="font-semibold">{batch.period_start} – {batch.period_end} · {batch.row_count} timecards</p><p>{new Date(batch.created_at).toLocaleString()}</p><p className="break-all text-slate-600">{batch.id}</p></div><button disabled={busy} className={action} aria-label={`Re-download export ${batch.id}`} onClick={() => void redownload(batch.id)}>Re-download CSV</button></article>)}
    </section>
    <p className="text-sm leading-7 text-slate-700">Checkr is planned for a later integration. Credential reviews remain manual; no Checkr request is sent by this tool.</p>
  </section>;
}
