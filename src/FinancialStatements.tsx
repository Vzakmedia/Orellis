import { useMemo, useState } from 'react';
import { AppIcon } from './AppIcon';
import { addOrellisDocumentHeader } from './lib/document-branding';

export type FinancialEntry = {
  id: string;
  date: string;
  label: string;
  detail: string;
  hours: number;
  rate: number;
  amount: number;
};

type Period = { start: Date; end: Date; key: string; label: string };
const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parseDate = (value: string) => new Date(`${value}T12:00:00`);
const addDays = (date: Date, days: number) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
const total = (entries: FinancialEntry[]) => entries.reduce((sum, entry) => sum + entry.amount, 0);
const hours = (entries: FinancialEntry[]) => entries.reduce((sum, entry) => sum + entry.hours, 0);
export function employeeSafeFinancialEntries(entries: FinancialEntry[]): FinancialEntry[] {
  return entries.map(entry=>({...entry,label:'Approved care shift',detail:'Recorded work time'}));
}

export function payPeriodFor(value = new Date()): Period {
  const anchor = new Date(2024, 0, 1, 12);
  const day = Math.floor((new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12).getTime() - anchor.getTime()) / 86400000);
  const start = addDays(anchor, Math.floor(day / 14) * 14);
  const end = addDays(start, 13);
  return { start, end, key: iso(start), label: `${start.toLocaleDateString()} – ${end.toLocaleDateString()}` };
}

export function inPeriod(entry: FinancialEntry, period: Period) {
  return entry.date >= iso(period.start) && entry.date <= iso(period.end);
}

function weekStart(value: string) {
  const date = parseDate(value);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return iso(date);
}

function groupEntries(entries: FinancialEntry[], mode: 'visit' | 'day' | 'week' | 'month') {
  if (mode === 'visit') return entries.map(entry => ({ key: entry.id, label: `${parseDate(entry.date).toLocaleDateString()} · ${entry.label}`, entries: [entry] }));
  const groups = new Map<string, FinancialEntry[]>();
  for (const entry of entries) {
    const key = mode === 'day' ? entry.date : mode === 'week' ? weekStart(entry.date) : entry.date.slice(0, 7);
    groups.set(key, [...(groups.get(key) || []), entry]);
  }
  return [...groups].sort(([left], [right]) => right.localeCompare(left)).map(([key, rows]) => {
    const date = parseDate(`${key}${mode === 'month' ? '-01' : ''}`);
    const label = mode === 'day' ? date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
      : mode === 'week' ? `Week of ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    return { key, label, entries: rows };
  });
}

async function saveStatement(title: string, subtitle: string, entries: FinancialEntry[], filename: string, footer: string) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  await addOrellisDocumentHeader(pdf);
  pdf.setTextColor(10, 34, 64);
  pdf.setFontSize(15); pdf.text(title, 18, 57);
  pdf.setFontSize(10); pdf.text(subtitle, 18, 65);
  let y = 76;
  const write = async (text: string, bold = false) => {
    const lines = pdf.splitTextToSize(text, 174);
    if (y + lines.length * 6 > 275) { pdf.addPage(); await addOrellisDocumentHeader(pdf); y = 55; }
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.text(lines, 18, y); y += lines.length * 6 + 2;
  };
  for (const entry of entries) await write(`${entry.date} | ${entry.label} | ${entry.hours.toFixed(2)} hrs × ${money(entry.rate)} = ${money(entry.amount)}`);
  await write(`Total hours: ${hours(entries).toFixed(2)}`, true);
  await write(`Total: ${money(total(entries))}`, true);
  y += 4; await write(footer);
  pdf.save(filename);
}

const button = 'min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C59B27] disabled:opacity-60';

export function AccountFinancialStatement({ entries, accountName, kind }: { entries: FinancialEntry[]; accountName: string; kind: 'client' | 'facility' }) {
  const [mode, setMode] = useState<'visit' | 'day' | 'week' | 'month'>('month');
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => groupEntries(entries.slice().sort((a, b) => b.date.localeCompare(a.date)), mode), [entries, mode]);
  const descriptor = kind === 'client' ? 'care services' : 'staffing services';
  async function download() {
    setBusy(true);
    try {
      await saveStatement(
        `Orellis ${kind === 'client' ? 'Client' : 'Facility'} Financial Statement`,
        `${accountName} · ${entries.length} completed ${descriptor} record${entries.length === 1 ? '' : 's'} · Generated ${new Date().toLocaleString()}`,
        entries,
        `orellis-${kind}-financial-statement-${iso(new Date())}.pdf`,
        `Authorized account statement based on recorded EVV hours and saved contract bill rates. Payment processing, credits, taxes, and reconciliation are not represented. Contact Orellis for a finalized invoice.`
      );
    } finally { setBusy(false); }
  }
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4" aria-label={`${kind} financial history`}>
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">Financial summary</p><h2 className="mt-2 font-serif text-xl font-semibold">{money(total(entries))}</h2><p className="mt-1 text-sm text-slate-600">{hours(entries).toFixed(2)} completed hours · authorized history</p></div><span className="rounded-xl bg-[#f8f1dd] p-3 text-[#795b0c]"><AppIcon name="file"/></span></div>
    <div role="group" aria-label="Financial summary interval" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(['visit','day','week','month'] as const).map(value=><button type="button" key={value} aria-pressed={mode===value} onClick={()=>setMode(value)} className={`${button} capitalize ${mode===value?'!border-[#0A2240] !bg-[#0A2240] !text-white':''}`}>{value === 'day' ? 'Daily' : value === 'week' ? 'Weekly' : value === 'month' ? 'Monthly' : 'Per visit'}</button>)}</div>
    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">{groups.map(group=><article key={group.key} className="py-3"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold">{group.label}</p><p className="mt-1 text-sm text-slate-600">{hours(group.entries).toFixed(2)} hrs · {group.entries.length} record{group.entries.length===1?'':'s'}</p></div><strong className="whitespace-nowrap text-sm">{money(total(group.entries))}</strong></div>{mode==='visit'&&<p className="mt-1 text-xs text-slate-500">{group.entries[0].detail}</p>}</article>)}</div>
    {!entries.length&&<p className="text-sm leading-6 text-slate-600">No completed, signed financial records are available yet.</p>}
    <button type="button" disabled={busy||!entries.length} onClick={()=>void download()} className={`${button} flex w-full items-center justify-center gap-2 !border-[#0A2240] !bg-[#0A2240] !text-white`}>{busy?'Preparing statement…':'Download financial statement PDF'}<AppIcon name="file"/></button>
    <p className="text-xs leading-5 text-slate-500">Totals are based on completed EVV time and saved contract bill rates. A statement is not proof of payment or a finalized invoice.</p>
  </section>;
}

export function StaffEarningsPanel({ entries, staffName, demo = false }: { entries: FinancialEntry[]; staffName: string; demo?: boolean }) {
  const [view, setView] = useState<'period' | 'month' | 'year' | 'all'>('period');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState('');
  const safeEntries = useMemo(()=>employeeSafeFinancialEntries(entries),[entries]);
  const current = payPeriodFor();
  const currentEntries = safeEntries.filter(entry => inPeriod(entry, current));
  const monthKey = iso(new Date()).slice(0, 7);
  const years = [...new Set(safeEntries.map(entry => entry.date.slice(0, 4)))].sort().reverse();
  const visible = view === 'period' ? currentEntries : view === 'month' ? safeEntries.filter(entry => entry.date.startsWith(monthKey)) : view === 'year' ? safeEntries.filter(entry => entry.date.startsWith(year)) : safeEntries;
  const previous = useMemo(() => {
    const periods = new Map<string, { period: Period; entries: FinancialEntry[] }>();
    for (const entry of safeEntries) {
      const period = payPeriodFor(parseDate(entry.date));
      if (period.key === current.key) continue;
      const existing = periods.get(period.key);
      periods.set(period.key, { period, entries: [...(existing?.entries || []), entry] });
    }
    return [...periods.values()].sort((a, b) => b.period.key.localeCompare(a.period.key));
  }, [safeEntries, current.key]);
  async function statement(period: Period, rows: FinancialEntry[]) {
    setBusy(period.key);
    try {
      await saveStatement(
        demo ? 'Orellis Sample Pay Statement' : 'Orellis Earnings Statement',
        `${staffName} · Pay period ${period.label} · Generated ${new Date().toLocaleString()}`,
        rows,
        `orellis-${demo?'sample-':''}pay-statement-${period.key}.pdf`,
        `${demo?'DEMO ONLY. ':''}Gross earnings estimate based on recorded EVV hours and saved staff rates. This document does not confirm payroll processing and does not include withholding, deductions, overtime adjustments, direct-deposit confirmation, or tax filing data.`
      );
    } finally { setBusy(''); }
  }
  return <section className="my-5 space-y-4 overflow-hidden rounded-[20px] border border-slate-200 bg-white p-5" aria-label="Staff earnings and pay statements">
    <div className="flex items-start justify-between gap-3"><div><p className="font-serif text-sm font-medium text-slate-600">Current pay period</p><h2 className="mt-2 font-serif text-3xl font-semibold tracking-tight">{money(total(currentEntries))}</h2><p className="mt-2 text-sm text-slate-600">{currentEntries.length} shift{currentEntries.length===1?'':'s'} · {hours(currentEntries).toFixed(2)} hours</p><p className="mt-1 text-xs text-slate-500">{current.label}</p></div><span className="rounded-xl bg-[#f8f1dd] p-3 text-[#795b0c]"><AppIcon name="file"/></span></div>
    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm"><div><span className="block text-slate-600">This month</span><strong className="mt-1 block">{money(total(safeEntries.filter(entry=>entry.date.startsWith(monthKey))))}</strong></div><div><span className="block text-slate-600">Since joining</span><strong className="mt-1 block">{money(total(safeEntries))}</strong></div></div>
    <p className="text-sm leading-6 text-slate-600">The current-period amount resets automatically at the start of each 14-day pay period. Earlier earnings remain available below.</p>
    <div role="group" aria-label="Earnings history filter" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(['period','month','year','all'] as const).map(value=><button type="button" key={value} aria-pressed={view===value} onClick={()=>setView(value)} className={`${button} ${view===value?'!border-[#0A2240] !bg-[#0A2240] !text-white':''}`}>{value==='period'?'Current pay':value==='month'?'This month':value==='year'?'By year':'All time'}</button>)}</div>
    {view==='year'&&<label className="grid gap-2 text-sm font-semibold">Year<select value={year} onChange={event=>setYear(event.target.value)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3">{(years.length?years:[year]).map(value=><option key={value}>{value}</option>)}</select></label>}
    <div className="rounded-xl border border-slate-100 p-3"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold">{view==='period'?'Current pay period':view==='month'?'This month':view==='year'?year:'All recorded earnings'}</p><p className="mt-1 text-sm text-slate-600">{hours(visible).toFixed(2)} hours · {visible.length} shift{visible.length===1?'':'s'}</p></div><strong>{money(total(visible))}</strong></div></div>
    <button type="button" disabled={Boolean(busy)||!currentEntries.length} onClick={()=>void statement(current,currentEntries)} className={`${button} flex w-full items-center justify-center gap-2 !border-[#0A2240] !bg-[#0A2240] !text-white`}>{busy===current.key?'Preparing PDF…':'Download current pay statement'}<AppIcon name="file"/></button>
    <div className="border-t border-slate-100 pt-4"><h3 className="font-serif text-lg font-semibold">Previous pay periods</h3><div className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">{previous.map(item=><article key={item.period.key} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-semibold">{item.period.label}</p><p className="mt-1 text-xs text-slate-500">{hours(item.entries).toFixed(2)} hrs · {money(total(item.entries))}</p></div><button type="button" disabled={Boolean(busy)} onClick={()=>void statement(item.period,item.entries)} className={button}>{busy===item.period.key?'Preparing…':'PDF'}</button></article>)}</div>{!previous.length&&<p className="mt-3 text-sm text-slate-600">No previous pay periods are available yet.</p>}</div>
    <p className="text-xs leading-5 text-slate-500">These branded statements are earnings estimates, not official paystubs or tax forms. Official deductions, net pay, W-2s, and payment confirmation must come from the agency payroll provider.</p>
  </section>;
}
