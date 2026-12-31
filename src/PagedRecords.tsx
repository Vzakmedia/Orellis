import { useRef, useState, type ReactNode } from 'react';

export const listControl = 'min-h-11 min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-not-allowed disabled:text-slate-600';

export function PagedRecords<T>({ items, label, pageSize = 6, children }: {
  items: readonly T[]; label: string; pageSize?: number; children: (page: readonly T[]) => ReactNode;
}) {
  const [requestedPage, setPage] = useState(0);
  const range = useRef<HTMLParagraphElement>(null);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, totalPages - 1);
  const start = page * pageSize;
  function go(next: number) {
    setPage(next);
    range.current?.focus({ preventScroll: true });
    range.current?.scrollIntoView({ block: 'nearest' });
  }
  return <>
    {totalPages > 1 && <p ref={range} tabIndex={-1} aria-live="polite" className="text-sm text-slate-600">Showing {start + 1}–{Math.min(start + pageSize, items.length)} of {items.length} {label}</p>}
    {children(items.slice(start, start + pageSize))}
    {totalPages > 1 && <nav aria-label={`${label} pages`} className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" className={`${listControl} font-semibold enabled:hover:bg-slate-50`} disabled={page === 0} onClick={() => go(page - 1)}>Previous</button>
      <span className="text-sm text-slate-600">Page {page + 1} of {totalPages}</span>
      <button type="button" className={`${listControl} font-semibold enabled:hover:bg-slate-50`} disabled={page + 1 === totalPages} onClick={() => go(page + 1)}>Next</button>
    </nav>}
  </>;
}

export function RecordDisclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return <details className="group min-w-0 rounded-xl border border-slate-200 bg-white text-navy">
    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 flex-1 break-words">{summary}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2"><path d="m5 8 5 5 5-5" /></svg>
    </summary>
    <div className="space-y-3 border-t border-slate-100 p-3 sm:p-4">{children}</div>
  </details>;
}
