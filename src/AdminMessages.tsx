import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppIcon } from './AppIcon';
import { supabase } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';

const categories = { HOME_CARE: 'Home Care', FACILITY_STAFFING: 'Facility Staffing', CAREERS: 'Careers', ACCOUNT_HELP: 'Account Help', OTHER: 'General' };
const pathways = { general: 'General contact', 'home-care': 'Home Care pathway', 'facility-staffing': 'Facilities pathway', careers: 'Careers pathway' };
const workflows = { NEW: 'New', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' };
const reads = { unread: 'Unread', read: 'Read' };
const pageSize = 25;
type InboxItem = {
  id: string; request_id: string; name: string; email: string; message: string; created_at: string; is_read: boolean;
  inquiry_kind: keyof typeof categories; source_pathway: keyof typeof pathways; workflow_status: keyof typeof workflows;
};
type InboxPage = { items: InboxItem[]; unread: number; has_more: boolean };
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy';
const control = `min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy ${focus}`;
const button = `${control} inline-flex items-center justify-center gap-2 font-semibold hover:bg-slate-50 disabled:opacity-60`;
const badge = 'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold';
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const deliveryText = { PENDING: 'Not yet confirmed', ACCEPTED: 'Accepted by Resend', FAILED: 'Acceptance not confirmed' };
type EmailStatus = keyof typeof deliveryText;
type EmailHistory = { alert: EmailStatus | null; replies: { id: string; body: string; status: EmailStatus; updated_at: string; can_retry: boolean }[] };

function InquiryEmail({ inquiryId, recipient }: { inquiryId: string; recipient: string }) {
  const [history, setHistory] = useState<EmailHistory | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState<{ id: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(''), [error, setError] = useState('');
  const sending = useRef(false);
  useEffect(() => {
    const cancel = new AbortController();
    async function load() {
      const result = await supabase.rpc('orellis_admin_inquiry_email_history', { target: inquiryId }).abortSignal(cancel.signal);
      if (cancel.signal.aborted) return;
      setHistory(result.error ? null : result.data as EmailHistory);
      setHistoryError(!!result.error);
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => { cancel.abort(); window.clearInterval(timer); };
  }, [inquiryId, revision]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true; setBusy(true); setError(''); setNotice('');
    const outgoing = attempt ?? { id: crypto.randomUUID(), body: message.trim() };
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { setError('Sign in again with your administrator account and verify your authenticator.'); return; }
      const response = await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/inquiries/reply`, {
        method: 'POST', signal: AbortSignal.timeout(25000),
        headers: { 'Content-Type': 'application/json', apikey: publicAnonKey, Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ inquiryId, replyId: outgoing.id, message: outgoing.body }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.accepted === true) {
        setNotice('Resend accepted your reply. Delivery to the recipient’s inbox is not confirmed.');
        setMessage(''); setAttempt(null);
      } else {
        if (response.status >= 500 || response.status === 409 || response.ok) setAttempt(outgoing);
        setError(typeof result?.error === 'string' ? result.error : 'The reply service is unavailable. Verify your sign-in and try again.');
      }
    } catch {
      setAttempt(outgoing);
      setError('We couldn’t confirm this send. Retry the same reply or check Resend before starting another.');
    } finally {
      sending.current = false; setBusy(false); setRevision(value => value + 1);
    }
  }
  function reuse(reply: EmailHistory['replies'][number]) {
    setMessage(reply.body); setAttempt({ id: reply.id, body: reply.body }); setError(''); setNotice('');
  }
  return <section aria-labelledby="inquiry-email-title" className="space-y-4 border-t border-slate-200 pt-4">
    <h4 id="inquiry-email-title" className="text-base font-semibold">Email from Orellis</h4>
    <p className="text-sm text-slate-700">Staff alert: {historyError ? 'Status unavailable' : history ? (history.alert ? deliveryText[history.alert] : 'No alert recorded') : 'Checking…'}</p>
    <form onSubmit={send} className="space-y-3">
      <p className="break-all text-sm text-slate-700">From <strong>admin@orellis.org</strong> to <strong>{recipient}</strong>.</p>
      <label className="grid gap-1.5 text-sm font-semibold">Reply message
        <textarea required minLength={20} maxLength={2000} rows={5} className={control} value={message} onChange={e => setMessage(e.target.value)} readOnly={busy || !!attempt} aria-describedby="inquiry-reply-note" />
      </label>
      <p id="inquiry-reply-note" className="text-sm text-slate-700">The Orellis signature and logo are added automatically when you send. Do not include health information or other sensitive details. Visitor replies go to the Hostinger mailbox.</p>
      <button className={`${button} !border-navy !bg-navy !text-white`} disabled={busy || message.trim().length < 20}>{busy ? 'Sending…' : attempt ? 'Retry same reply' : 'Send email reply'}</button>
    </form>
    {notice && <p role="status" className="text-sm text-emerald-900">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-900">{error}</p>}
    {!!history?.replies.length && <div className="space-y-2">
      <h5 className="text-sm font-semibold">Recent email replies</h5>
      {history.replies.map(reply => <details className="rounded-lg border border-slate-200 px-3" key={reply.id}>
        <summary className={`min-h-11 cursor-pointer rounded py-3 text-sm ${focus}`}>{deliveryText[reply.status]} · {timestamp.format(new Date(reply.updated_at))}</summary>
        <p className="mb-3 whitespace-pre-wrap wrap-anywhere text-sm text-slate-700">{reply.body}</p>
        {reply.can_retry && reply.status !== 'ACCEPTED' && <button type="button" className={`${button} mb-3`} disabled={busy || !!attempt || !!message} onClick={() => reuse(reply)}>Load reply for retry</button>}
      </details>)}
    </div>}
  </section>;
}

function Filter({ label, all, options, value, change }: { label: string; all: string; options: Record<string, string>; value: string; change: (value: string) => void }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{label}
    <select className={control} value={value} onChange={e => change(e.target.value)}>
      <option value="">{all}</option>
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

export function AdminMessages() {
  const [category, setCategory] = useState(''), [pathway, setPathway] = useState('');
  const [workflow, setWorkflow] = useState(''), [reading, setReading] = useState('');
  const [page, setPage] = useState(0), [revision, setRevision] = useState(0);
  const [data, setData] = useState<InboxPage | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [actionError, setActionError] = useState(''), [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<InboxItem | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const inboxHeading = useRef<HTMLHeadingElement>(null);
  const selectedId = selected?.id;
  const detail = data?.items.find(item => item.id === selectedId) ?? selected;

  useEffect(() => {
    const cancel = new AbortController();
    let pending = false;
    async function load() {
      if (pending || cancel.signal.aborted) return;
      pending = true;
      try {
        const result = await supabase.rpc('orellis_admin_inquiry_inbox', {
          category: category || null, pathway: pathway || null, workflow: workflow || null, reading: reading || null,
          page_offset: page * pageSize,
        }).abortSignal(cancel.signal);
        if (cancel.signal.aborted) return;
        if (result.error || !result.data) {
          if (result.error?.code === '42501' || result.status === 401 || result.status === 403) {
            setSelected(null);
            setError('Verify your administrator sign-in and make sure you have Communications access.');
          } else {
            setError('Messages couldn’t be loaded. Refresh to try again. If this is a new installation, check that the inbox migration is applied.');
          }
          setData(null);
        } else {
          setData(result.data as InboxPage);
          setError('');
        }
      } finally {
        pending = false;
        if (!cancel.signal.aborted) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    function onVisible() { if (!document.hidden) void load(); }
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancel.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [category, pathway, workflow, reading, page, revision]);

  useEffect(() => { if (selectedId) detailHeading.current?.focus(); }, [selectedId]);

  function changeFilter(setter: (value: string) => void, current: string, value: string) {
    if (current === value) return;
    setPage(0); setter(value); setLoading(true); setSelected(null); setActionError(''); setNotice('');
  }
  function goToPage(next: number) {
    setPage(next); setLoading(true); setSelected(null); setActionError(''); setNotice('');
    inboxHeading.current?.focus();
  }
  async function update(item: InboxItem, change: { mark_read: boolean } | { next_status: InboxItem['workflow_status'] }) {
    setBusy(true); setActionError(''); setNotice('');
    try {
      const result = await supabase.rpc('orellis_admin_update_inquiry', { target: item.id, ...change });
      if (result.error) throw result.error;
      const revised = 'mark_read' in change ? { ...item, is_read: change.mark_read } : { ...item, workflow_status: change.next_status };
      setSelected(prev => prev?.id === item.id ? revised : prev);
      setData(prev => prev ? { ...prev, items: prev.items.map(row => row.id === item.id ? revised : row) } : prev);
      setRevision(value => value + 1);
      setNotice('mark_read' in change ? (change.mark_read ? 'Marked as read.' : 'Marked as unread.') : 'Status updated.');
    } catch {
      setActionError('The change couldn’t be saved. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  }
  function open(item: InboxItem, trigger: HTMLButtonElement) {
    opener.current = trigger;
    setSelected(item); setActionError(''); setNotice('');
    if (!item.is_read) void update(item, { mark_read: true });
  }
  function close() {
    setSelected(null); setActionError(''); setNotice('');
    if (opener.current?.isConnected) opener.current.focus();
    else inboxHeading.current?.focus();
  }
  async function copyAddress(email: string) {
    setNotice(''); setActionError('');
    try { await navigator.clipboard.writeText(email); setNotice('Email address copied.'); }
    catch { setActionError('Copy wasn’t available. You can select and copy the address shown above.'); }
  }

  return <section aria-labelledby="messages-title" className="min-w-0 space-y-4 text-navy">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="messages-title" ref={inboxHeading} tabIndex={-1} className={`rounded text-xl font-semibold sm:text-2xl ${focus}`}>Messages</h2>
          {data && <span className={`${badge} bg-[#eee5cd] text-[#594009]`} role="status">{data.unread} unread</span>}
        </div>
        <p className="mt-1 text-sm leading-6 text-slate-700">Website enquiries are saved here first. Staff get an email alert without the visitor’s details.</p>
      </div>
      <button type="button" className={button} disabled={busy || loading} onClick={() => { setLoading(true); setRevision(value => value + 1); }}>Refresh</button>
    </header>
    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-4">
      <Filter label="Category" all="All categories" options={categories} value={category} change={v => changeFilter(setCategory, category, v)} />
      <Filter label="Enquiry pathway" all="All pathways" options={pathways} value={pathway} change={v => changeFilter(setPathway, pathway, v)} />
      <Filter label="Status" all="All statuses" options={workflows} value={workflow} change={v => changeFilter(setWorkflow, workflow, v)} />
      <Filter label="Read state" all="Read and unread" options={reads} value={reading} change={v => changeFilter(setReading, reading, v)} />
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{error}</p>}
    <div className={detail && !error ? 'grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]' : 'grid min-w-0 gap-4'}>
      {!error && <div className="order-2 min-w-0 rounded-2xl border border-slate-200 bg-white xl:order-1">
        <h3 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">Website enquiries</h3>
        {loading ? <p role="status" className="p-4 text-sm text-slate-700">Loading messages…</p> : data?.items.length ? <ul className="divide-y divide-slate-200">
          {data.items.map(item => <li key={item.id} className="min-w-0 p-1.5">
            <button type="button" disabled={busy} aria-pressed={item.id === selectedId} onClick={e => open(item, e.currentTarget)} className={`grid min-h-11 w-full min-w-0 gap-1 rounded-lg px-3 py-3 text-left hover:bg-slate-50 aria-pressed:bg-[#f6f0e1] ${focus}`}>
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><span className="min-w-0 truncate text-sm font-semibold">{item.name}</span>{!item.is_read && <span className={`${badge} bg-[#e8eef6] text-[#0d3b66]`}>Unread</span>}</span>
              <span className="text-sm text-slate-700">{categories[item.inquiry_kind]} · {workflows[item.workflow_status]}</span>
              <span className="truncate text-sm text-slate-700">{item.message}</span>
              <time dateTime={item.created_at} className="text-sm text-slate-600">{timestamp.format(new Date(item.created_at))}</time>
            </button>
          </li>)}
        </ul> : <p className="p-4 text-sm text-slate-700">No enquiries match this view.</p>}
        {!loading && (page > 0 || data?.has_more) && <nav aria-label="Message pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-3">
          <button type="button" className={button} disabled={busy || page === 0} onClick={() => goToPage(page - 1)}>Previous</button>
          <span className="text-sm">Page {page + 1}</span>
          <button type="button" className={button} disabled={busy || !data?.has_more} onClick={() => goToPage(page + 1)}>Next</button>
        </nav>}
      </div>}
      {detail && !error && <article aria-labelledby="inquiry-detail-title" className="order-1 min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 xl:order-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-700">{categories[detail.inquiry_kind]} · {detail.is_read ? 'Read' : 'Unread'}</p>
            <h3 id="inquiry-detail-title" ref={detailHeading} tabIndex={-1} className={`mt-1 break-words rounded text-lg font-semibold ${focus}`}>{detail.name}</h3>
          </div>
          <button type="button" className={button} disabled={busy} onClick={close}>Close message</button>
        </div>
        <dl className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm">
          <div><dt className="font-semibold">Source</dt><dd>Website enquiry · {pathways[detail.source_pathway]}</dd></div>
          <div><dt className="font-semibold">Reply address</dt><dd className="break-all">{detail.email}</dd></div>
          <div><dt className="font-semibold">Received</dt><dd><time dateTime={detail.created_at}>{timestamp.format(new Date(detail.created_at))}</time></dd></div>
          <div><dt className="font-semibold">Reference</dt><dd className="break-all">{detail.request_id}</dd></div>
        </dl>
        <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-7">{detail.message}</p>
        <label className="grid gap-1.5 text-sm font-semibold">Shared status
          <select className={control} disabled={busy} value={detail.workflow_status} onChange={e => void update(detail, { next_status: e.target.value as InboxItem['workflow_status'] })}>
            {Object.entries(workflows).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => void update(detail, { mark_read: !detail.is_read })}>Mark as {detail.is_read ? 'unread' : 'read'}</button>
          <button type="button" className={button} onClick={() => void copyAddress(detail.email)}>Copy email</button>
          <a className={button} href={`mailto:${encodeURIComponent(detail.email).replace('%40', '@')}?subject=${encodeURIComponent('Re: Your Orellis enquiry')}`}><AppIcon name="mail" className="!h-4 !w-4" />Open email draft</a>
        </div>
        <p className="text-sm text-slate-700">Opening a draft in your email app doesn’t send anything or change the status.</p>
        {actionError && <p role="alert" className="text-sm text-red-900">{actionError}</p>}
        {notice && <p role="status" className="text-sm text-emerald-900">{notice}</p>}
        <InquiryEmail key={detail.id} inquiryId={detail.id} recipient={detail.email} />
      </article>}
    </div>
  </section>;
}
