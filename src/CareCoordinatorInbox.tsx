import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';
import { listControl, PagedRecords, RecordDisclosure } from './PagedRecords';

type Message = { id: string; kind: 'MESSAGE' | 'CARE_REQUEST'; body: string; created_at: string; reviewed_at: string | null; sender_name?: string; recipient_name?: string };
const control = 'min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60';
export const careInboxUnavailable = 'The care inbox is not set up yet. Contact your agency directly.';

export function CareCoordinatorInbox({ recipientId, revision = 0, demoMessages }: { recipientId?: string; revision?: number; demoMessages?: Message[] }) {
  return <Inbox key={demoMessages ? 'demo' : recipientId ?? 'admin'} recipientId={recipientId} revision={revision} demoMessages={demoMessages} />;
}

function Inbox({ recipientId, revision, demoMessages }: { recipientId?: string; revision: number; demoMessages?: Message[] }) {
  const demo = demoMessages !== undefined;
  const admin = recipientId === undefined && !demo;
  const [reviewed, setReviewed] = useState(false);
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (demo) return;
    const cancel = new AbortController();
    setLoading(true);
    setError('');
    const query = admin
      ? supabase.rpc('orellis_admin_care_coordinator_inbox', { show_reviewed: reviewed })
      : supabase.rpc('orellis_family_care_coordinator_history', { target_client: recipientId });
    void query.abortSignal(cancel.signal).then(result => {
      if (cancel.signal.aborted) return;
      if (result.error) {
        setMessages([]);
        setError(result.error.code === 'PGRST202' ? careInboxUnavailable : 'The care inbox could not be loaded. Try refreshing.');
      } else setMessages(result.data as Message[]);
      setLoading(false);
    });
    return () => cancel.abort();
  }, [admin, demo, recipientId, reviewed, revision, refresh]);

  async function markReviewed(id: string) {
    if (saving) return;
    setSaving(id); setError(''); setNotice('');
    const result = await supabase.rpc('orellis_admin_review_care_coordinator_message', { target: id });
    if (result.error) setError('Could not mark the message reviewed. Try again.');
    else { setNotice('Marked as reviewed. No reply was sent.'); setMessages(items => items.filter(item => item.id !== id)); setRefresh(value => value + 1); }
    setSaving('');
  }

  const visible = (demoMessages ?? messages).filter(item =>
    (kind === 'all' || item.kind === kind)
    && (status === 'all' || Boolean(item.reviewed_at) === (status === 'reviewed')));
  return <section className={admin ? 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-navy sm:p-5' : 'space-y-4'}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>{admin && <h2 className="font-serif text-lg font-semibold">Care coordination inbox</h2>}<p className="text-sm text-slate-600">{admin ? 'Private family submissions, separate from website inquiries. Showing the latest 50 in each review status.' : demo ? 'Demo history is saved on this browser. Nothing was sent.' : 'Latest 50 submissions. Not monitored for emergencies; review does not confirm a schedule change.'}</p></div>
      {!demo && <button type="button" disabled={loading || !!saving} className={control} onClick={() => setRefresh(value => value + 1)}>Refresh</button>}
    </div>
    {admin && <div className="flex flex-wrap gap-2" role="group" aria-label="Care inbox status">{[false, true].map(value => <button type="button" key={String(value)} aria-pressed={reviewed === value} className={`${control} ${reviewed === value ? 'border-navy! bg-navy! text-white! hover:bg-[#173b65]!' : ''}`} disabled={!!saving} onClick={() => { if (value !== reviewed) { setLoading(true); setReviewed(value); setNotice(''); } }}>{value ? 'Reviewed' : 'Awaiting review'}</button>)}</div>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold">Message type<select className={listControl} value={kind} onChange={event => setKind(event.target.value)}><option value="all">All messages and requests</option><option value="MESSAGE">Messages</option><option value="CARE_REQUEST">Care requests</option></select></label>
      {!admin && !demo && <label className="grid gap-1 text-sm font-semibold">Review status<select className={listControl} value={status} onChange={event => setStatus(event.target.value)}><option value="all">All statuses</option><option value="awaiting">Awaiting review</option><option value="reviewed">Reviewed</option></select></label>}
    </div>
    {!demo && loading ? <p role="status" className="text-sm text-slate-600">Loading care messages…</p>
      : visible.length ? <PagedRecords key={`${reviewed}:${kind}:${status}:${revision}`} items={visible} label="messages" pageSize={5}>{page => <ul className="space-y-2">{page.map(item => <li key={item.id}>
        <RecordDisclosure summary={<><span className="block">{item.kind === 'CARE_REQUEST' ? 'Care request' : 'Message to care coordinator'}{admin && ` · ${item.sender_name} → ${item.recipient_name}`}</span><span className="mt-1 block font-normal text-slate-600">{new Date(item.created_at).toLocaleString()} · {demo ? 'Not sent' : item.reviewed_at ? 'Reviewed' : 'Awaiting review'}</span></>}>
          <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{item.body}</p>
          {admin && !item.reviewed_at && <button type="button" className={control} disabled={!!saving} onClick={() => void markReviewed(item.id)}>{saving === item.id ? 'Saving…' : 'Mark reviewed'}</button>}
        </RecordDisclosure>
      </li>)}</ul>}</PagedRecords> : !error && <p role="status" className="text-sm text-slate-600">No messages match this view.</p>}
  </section>;
}
