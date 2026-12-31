import { useEffect, useRef, useState, type FormEvent } from 'react';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { integrationCatalog, isIntegrationId, type IntegrationId } from '../supabase/functions/_shared/provider-integration-catalog';
import { supabase } from './lib/backend';

type ProviderState = { id: IntegrationId; source: 'vault' | 'server' | 'none'; savedAt: string | null };
const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:opacity-60';
const input = 'min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-navy focus-visible:outline-2 focus-visible:outline-navy';

async function integrationRequest(body: object, signal?: AbortSignal) {
  const session = (await supabase.auth.getSession()).data.session;
  if (!session) throw new Error('Sign in again with your Platform Administrator account.');
  const response = await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/provider-integrations`, {
    method: 'POST', cache: 'no-store', signal,
    headers: { 'Content-Type': 'application/json', apikey: publicAnonKey, Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  if (response.status === 404) throw new Error('The Integrations server route is not deployed yet.');
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Integration request failed.');
  return payload;
}

export function AdminIntegrations({ onPayroll }: { onPayroll: () => void }) {
  const [providers, setProviders] = useState<ProviderState[] | null>(null);
  const [editing, setEditing] = useState<IntegrationId | null>(null);
  const [busy, setBusy] = useState<'status' | IntegrationId | ''>('status');
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const firstField = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);

  async function load(signal?: AbortSignal) {
    setBusy('status');setError('');
    try {
      const result = await integrationRequest({ action: 'status' }, signal);
      if (!Array.isArray(result.providers)) throw new Error('Integration status is unavailable.');
      if (!signal?.aborted) setProviders(result.providers);
    } catch (cause) {
      if (!signal?.aborted) { setProviders(null);setError(cause instanceof Error ? cause.message : 'Integration status is unavailable.'); }
    } finally {
      if (!signal?.aborted) setBusy('');
    }
  }

  useEffect(() => { const abort = new AbortController();void load(abort.signal);return () => abort.abort(); }, []);
  useEffect(() => { if (editing) firstField.current?.focus(); }, [editing]);

  async function save(event: FormEvent<HTMLFormElement>, provider: IntegrationId, oauth: boolean) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const credentials = oauth
      ? { clientId: String(fields.get('clientId') || '').trim(), clientSecret: String(fields.get('clientSecret') || '').trim() }
      : { apiKey: String(fields.get('apiKey') || '').trim() };
    form.reset();
    setBusy(provider);setError('');setNotice('');
    try {
      const result = await integrationRequest({ action: 'save', provider, credentials });
      setEditing(null);setNotice(result.message);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Credentials could not be saved.');
      firstField.current?.focus();
      setBusy('');
    }
  }

  async function checkCheckr() {
    setBusy('checkr');setError('');setNotice('');
    try { setNotice((await integrationRequest({action:'check',provider:'checkr'})).message); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Checkr verification failed.'); }
    finally { setBusy(''); }
  }

  return <section className="space-y-5 font-sans" aria-label="Provider credentials">
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#ddcfaa] bg-[#fcf9ef] p-5">
      <div className="max-w-2xl"><p className="text-sm font-semibold text-[#795b0c]">Platform Administrator · Recent MFA required</p><h2 className="mt-1 font-serif text-xl font-semibold">Connect external services</h2><p className="mt-2 text-sm leading-6 text-slate-700">Add credentials here once the integration backend is installed. Secret values are encrypted in Supabase Vault and are never shown again. This page adds new credentials; it does not replace existing server settings.</p></div>
      <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void load()}>{busy === 'status' ? 'Refreshing…' : 'Refresh status'}</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">{notice}</p>}
    {!providers && busy === 'status' && <p role="status" className="text-sm text-slate-700">Checking authorized integration status…</p>}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {Object.keys(integrationCatalog).filter(isIntegrationId).map(id => {
        const provider = integrationCatalog[id], state = providers?.find(row => row.id === id);
        const oauth = id === 'gusto_sandbox' || id === 'gusto_production';
        const status = !state ? 'Status unavailable' : state.source === 'none' ? 'Not configured' : state.source === 'server' ? 'Server credentials present' : oauth ? 'OAuth credentials saved' : 'Verified at setup';
        return <article key={id} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-serif text-lg font-semibold">{provider.name} <span className="font-sans text-sm text-slate-700">· {provider.mode}</span></h3><span className="rounded-md bg-slate-100 px-2 py-1 text-sm font-semibold text-navy">{status}</span></div>
          <p className="text-sm leading-6 text-slate-700">{provider.detail}</p>
          {state?.savedAt && <p className="text-sm text-slate-600">Saved {new Date(state.savedAt).toLocaleDateString()}</p>}
          {state?.source === 'none' && editing !== id && <button type="button" className={button} disabled={Boolean(busy)} aria-label={`Add credentials for ${provider.name} ${provider.mode}`} onClick={event => {trigger.current=event.currentTarget;setNotice('');setError('');setEditing(id);}}>Add credentials</button>}
          {state?.source === 'none' && editing === id && <form autoComplete="off" className="space-y-3 border-t border-slate-200 pt-3" onSubmit={event => void save(event,id,oauth)}>
            <label className="grid gap-1.5 text-sm font-semibold">{oauth ? 'OAuth client ID' : 'API key'}
              <input ref={firstField} name={oauth ? 'clientId' : 'apiKey'} required minLength={oauth ? 4 : 16} maxLength={oauth ? 256 : 1024} type={oauth ? 'text' : 'password'} autoComplete={oauth ? 'off' : 'new-password'} spellCheck={false} className={input} />
            </label>
            {oauth && <label className="grid gap-1.5 text-sm font-semibold">OAuth client secret<input name="clientSecret" type="password" autoComplete="new-password" required minLength={16} maxLength={1024} className={input} /></label>}
            {id === 'resend' && <p className="text-sm leading-6 text-slate-700">Saving makes this key available to existing authorized email workflows. It does not send a test email.</p>}
            <div className="flex flex-wrap gap-2"><button type="submit" disabled={Boolean(busy)} className={`${button} border-navy bg-navy text-white`}>{busy === id ? 'Saving…' : oauth ? 'Save credentials' : 'Verify & save'}</button><button type="button" className={button} disabled={Boolean(busy)} onClick={() => {setEditing(null);requestAnimationFrame(() => trigger.current?.focus());}}>Cancel</button></div>
          </form>}
          {state && state.source !== 'none' && oauth && <button type="button" className={button} onClick={onPayroll}>Open Gusto in Payroll</button>}
          {state && state.source !== 'none' && id === 'checkr' && <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void checkCheckr()}>{busy === id ? 'Verifying…' : 'Verify account access'}</button>}
        </article>;
      })}
    </div>
    <p className="text-sm leading-6 text-slate-700">Only supported integrations appear here. Adding a credential does not authorize payroll runs, screening orders, live payments, SMS, or native push.</p>
  </section>;
}
