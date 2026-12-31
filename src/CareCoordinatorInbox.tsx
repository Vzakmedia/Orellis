import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';

type Message = { id: string; kind: 'MESSAGE' | 'CARE_REQUEST'; body: string; created_at: string; reviewed_at: string | null; sender_name?: string; recipient_name?: string };
const control = 'min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60';
export const careInboxUnavailable = 'The care inbox is not set up yet. Contact your agency directly.';

export function CareCoordinatorInbox({ recipientId, revision = 0 }: { recipientId?: string; revision?: number }) {
  return <Inbox key={recipientId ?? 'admin'} recipientId={recipientId} revision={revision} />;
}

function Inbox({ recipientId, revision }: { recipientId?: string; revision: number }) {
  const admin = recipientId === undefined;
  const [reviewed, setReviewed] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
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
  }, [admin, recipientId, reviewed, revision, refresh]);

  async function markReviewed(id: string) {
    if (saving) return;
    setSaving(id); setError(''); setNotice('');
    const result = await supabase.rpc('orellis_admin_review_care_coordinator_message', { target: id });
    if (result.error) setError('Could not mark the message reviewed. Try again.');
    else { setNotice('Marked as reviewed. No reply was sent.'); setMessages(items => items.filter(item => item.id !== id)); setRefresh(value => value + 1); }
    setSaving('');
  }

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-navy sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-serif text-lg font-semibold">{admin ? 'Care coordination inbox' : 'Your care messages and requests'}</h2><p className="mt-1 text-sm text-slate-600">{admin ? 'Private family submissions. This inbox is separate from public website inquiries.' : 'Messages here are not monitored for emergencies. A reviewed message does not confirm a schedule change.'}</p></div>
      <button type="button" disabled={loading || !!saving} className={control} onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </div>
    {admin && <div className="flex flex-wrap gap-2" role="group" aria-label="Care inbox status">{[false, true].map(value => <button type="button" key={String(value)} aria-pressed={reviewed === value} className={`${control} ${reviewed === value ? 'border-navy! bg-navy! text-white! hover:bg-[#173b65]!' : ''}`} disabled={!!saving} onClick={() => { if (value !== reviewed) { setLoading(true); setReviewed(value); setNotice(''); } }}>{value ? 'Reviewed' : 'Awaiting review'}</button>)}</div>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {loading ? <p role="status" className="text-sm text-slate-600">Loading care messages…</p>
      : !error && (messages.length ? <ul className="space-y-3">{messages.map(item => <li key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-4">
        <h3 className="text-sm font-semibold">{item.kind === 'CARE_REQUEST' ? 'Care request' : 'Message to care coordinator'}</h3>
        {admin && <p className="break-words text-sm text-slate-700">{item.sender_name} · For {item.recipient_name}</p>}
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{item.body}</p>
        <p className="text-sm text-slate-600">{new Date(item.created_at).toLocaleString()} · {item.reviewed_at ? 'Reviewed' : 'Awaiting review'}</p>
        {admin && !item.reviewed_at && <button type="button" className={control} disabled={!!saving} onClick={() => void markReviewed(item.id)}>{saving === item.id ? 'Saving…' : 'Mark reviewed'}</button>}
      </li>)}</ul> : <p className="text-sm text-slate-600">{admin ? 'No messages in this view.' : 'No care messages or requests sent yet.'}</p>)}
  </section>;
}
