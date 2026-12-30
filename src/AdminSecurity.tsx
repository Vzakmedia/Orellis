import { useEffect, useState, type ReactNode } from 'react';
import { supabase, useBackend } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import authSql from '../supabase/migrations/20261205000000_auth_admin.sql?raw';
import { validTemporaryPassword } from '../supabase/functions/server/onboarding-rules';

const button = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
const input = 'min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2';
const card = 'space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6';
function errorMessage(e: unknown) { return e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Unable to complete this request.'; }
type Factor = { id: string; friendly_name?: string; factor_type: string; status: string };
export type SecurityPerson = { id: string; full_name: string; email: string; role: string; auth_user_id: string | null; access_status: string };

export function OwnAuthenticator({ onVerified, challengeOnly = false }: { onVerified?: () => void; challengeOnly?: boolean }) {
  const [factors, setFactors] = useState<Factor[]>([]), [selected, setSelected] = useState('');
  const [enrollment, setEnrollment] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [level, setLevel] = useState('');
  async function load() {
    const result = await supabase.auth.mfa.listFactors();
    if (result.error) throw result.error;
    const all = result.data.totp; setFactors(all); setSelected(v => all.some(f => f.id === v) ? v : all[0]?.id || '');
    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error) throw assurance.error;
    setLevel(assurance.data.currentLevel || 'aal1');
  }
  useEffect(() => { void load().catch(e => setError(errorMessage(e))); }, []);
  async function enroll() {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Orellis authenticator ${new Date().toLocaleDateString()}` });
      if (result.error) throw result.error;
      setEnrollment({ id: result.data.id, qr: result.data.totp.qr_code, secret: result.data.totp.secret });
    } catch(e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const hasVerified=factors.some(f=>f.status==='verified');
  return <section className={card}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-lg font-semibold">Your authenticator</h2><span className={`rounded-full px-3 py-1 text-xs font-semibold ${level === 'aal2' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{level === 'aal2' ? 'MFA session verified' : hasVerified ? 'Verification required' : 'Setup required'}</span></div>
    <p className="text-sm leading-6 text-slate-600">Every Orellis account must enroll and verify its own authenticator before opening account data or settings. Enter a fresh six-digit code whenever the secure session requires AAL2.</p>
    {!enrollment && <div className="flex flex-wrap gap-3">{(!challengeOnly||!hasVerified) && <button disabled={busy} className={button} onClick={() => { void enroll(); }}>Set up an authenticator</button>}<button disabled={busy} className={button} onClick={() => { void load().catch(e => setError(errorMessage(e))); }}>Refresh MFA status</button></div>}
    {enrollment && <div className="space-y-3 rounded-lg bg-slate-50 p-4"><p className="text-sm font-semibold">Scan with your authenticator app</p><img className="h-48 w-48 max-w-full bg-white" src={enrollment.qr.startsWith('data:') ? enrollment.qr : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(enrollment.qr)}`} alt="Your private authenticator setup QR code" /><details><summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-gold">Use a manual setup key</summary><p className="break-all font-mono text-sm">{enrollment.secret}</p></details><p className="text-sm text-slate-600">Keep this key private. It is shown only during enrollment and is not stored by this interface.</p></div>}
    {(enrollment || factors.length > 0) && <form className="max-w-md space-y-3" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError(''); setNotice('');
      try {
        const result = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollment?.id || selected, code });
        if (result.error) throw result.error;
        setEnrollment(null); setCode(''); await load(); setNotice('Authenticator verified. Sensitive authentication actions are available for 15 minutes.'); onVerified?.();
      } catch(e) { setError(errorMessage(e)); } finally { setBusy(false); }
    }}>
      {!enrollment && <label className="block space-y-2 text-sm font-semibold"><span>Authenticator</span><select className={input} value={selected} onChange={e => setSelected(e.target.value)}>{factors.map(f => <option key={f.id} value={f.id}>{f.friendly_name || 'Authenticator'} · {f.status}</option>)}</select></label>}
      <label className="block space-y-2 text-sm font-semibold"><span>Six-digit authenticator code</span><input className={input} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g,''))} /></label><button disabled={busy} className={`${button} !border-navy !bg-navy !text-white`} type="submit">{busy ? 'Verifying…' : 'Verify authenticator'}</button>
    </form>}
    {error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}{notice && <p role="status" className="text-sm leading-6 text-emerald-800">{notice}</p>}
  </section>;
}

export function AdminSecurity({ people, onChanged, initialPerson }: { people: SecurityPerson[]; onChanged: () => void; initialPerson?: string }) {
  const [personId, setPersonId] = useState(initialPerson || ''), [reason, setReason] = useState(''), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [factors, setFactors] = useState<Factor[]>([]);
  const [factorOwner, setFactorOwner] = useState(''), [pendingAction, setPendingAction] = useState<{ action: string; factor?: string } | null>(null);
  const [temporaryPassword,setTemporaryPassword]=useState('');
  const [activity, setActivity] = useState<{ id: string; action: string; target_profile_id: string; outcome: string; reason: string; created_at: string }[]>([]);
  const [activityError, setActivityError] = useState('');
  async function refreshLog() {
    const result = await supabase.rpc('orellis_auth_activity');
    if (result.error) setActivityError('Authentication activity is unavailable. Apply the authentication migration and verify your MFA session.');
    else { setActivity(result.data || []); setActivityError(''); }
  }
  useEffect(() => { void refreshLog(); }, []);
  const person = people.find(p => p.id === personId);
  function choose(action: string, factor?: string) { setPendingAction({ action, factor }); setConfirmed(false); setTemporaryPassword(''); setError(''); setNotice(''); }
  async function run() {
    if (!person || !pendingAction || !confirmed || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const session = await supabase.auth.getSession(); if (!session.data.session) throw new Error('Sign in again.');
      if(pendingAction.action==='temporary_password'&&!validTemporaryPassword(temporaryPassword))throw new Error('Use 16–128 characters with uppercase, lowercase, a number and a symbol, without spaces.');
      const result = await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-auth`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: publicAnonKey, Authorization: `Bearer ${session.data.session.access_token}` }, body: JSON.stringify({ action: pendingAction.action, factorId: pendingAction.factor, profileId: person.id, reason: reason.trim(), requestId: crypto.randomUUID(),...(pendingAction.action==='temporary_password'?{temporaryPassword,emailOwnershipVerified:confirmed}:{}) }) });
      const body = await result.json().catch(() => ({}));
      if (!result.ok) throw new Error(body.error || 'Authentication endpoint unavailable. Deploy the server function from Make settings.');
      setNotice(body.message);
      if (pendingAction.action === 'list_factors') { setFactors(body.factors || []); setFactorOwner(person.id); }
      if (pendingAction.action === 'remove_factor') { setFactors([]); setFactorOwner(''); }
      setPendingAction(null); setConfirmed(false); onChanged();
    } catch(e) { setError(errorMessage(e)); } finally { setTemporaryPassword('');setBusy(false); await refreshLog(); }
  }
  return <div className="space-y-6">
    <OwnAuthenticator onVerified={() => { void refreshLog(); }} />
    <OwnPassword />
    <section className={card}><div><p className="text-xs font-semibold uppercase tracking-widest text-[#795b0c]">Super Administrator security</p><h2 className="mt-2 font-serif text-xl font-semibold">Invite and recover users</h2><p className="mt-2 text-sm leading-6 text-slate-600">Only the Super Administrator can inspect or remove another person’s lost MFA factor, including another administrator’s. Supabase generates signed account links, and every action requires your recent authenticator verification and an audit reason. Users must enroll replacement authenticators themselves.</p></div>
      <div className="grid gap-4 lg:grid-cols-2"><label className="block space-y-2 text-sm font-semibold"><span>Agency account</span><select className={input} disabled={busy} value={personId} onChange={e => { setPersonId(e.target.value); setFactors([]); setFactorOwner(''); setPendingAction(null); setNotice(''); setError(''); }}><option value="">Select an account</option>{people.map(p => <option key={p.id} value={p.id}>{p.full_name} · {p.email}{p.role==='admin'?' · Administrator':''}</option>)}</select></label><label className="block space-y-2 text-sm font-semibold"><span>Authorization / support reason</span><input className={input} disabled={busy} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} minLength={10} placeholder="Identity verified · support case reference" /></label></div>
      {person && <p className="text-sm text-slate-600">{person.access_status} · {person.auth_user_id ? 'Login linked' : 'No login linked'} · {person.email}</p>}
      <div className="grid gap-3 md:grid-cols-3">{[{ action: 'invite', title: 'Email account setup', detail: 'New pending user · signed Supabase link', disabled: !person || !!person.auth_user_id || person.access_status !== 'PENDING' }, { action: 'password_reset', title: 'Email password recovery', detail: 'Linked non-admin user · signed Supabase recovery link', disabled: !person?.auth_user_id || person.role==='admin' }, { action: 'list_factors', title: 'Authenticator recovery', detail: 'Review another user’s enrolled factors', disabled: !person?.auth_user_id }].map(item => <button key={item.action} disabled={busy || item.disabled || reason.trim().length < 10} onClick={() => choose(item.action)} className={`${button} !items-start !justify-start flex-col gap-2 p-4 text-left`}><span>{item.title}</span><span className="text-sm font-normal leading-6 text-slate-600">{item.detail}</span></button>)}</div>
      {person && person.role!=='admin' && !person.auth_user_id && person.access_status==='PENDING' && <button type="button" disabled={busy||reason.trim().length<10} className={button} onClick={()=>choose('temporary_password')}>Create temporary login for this pending profile</button>}
      {pendingAction?.action==='temporary_password'&&<div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4"><label className="grid gap-2 text-sm font-semibold">Temporary password<input type="password" autoComplete="new-password" minLength={16} maxLength={128} value={temporaryPassword} onChange={e=>setTemporaryPassword(e.target.value)} className={input}/></label><p className="text-sm leading-7">Use 16–128 characters with uppercase, lowercase, a number and a symbol, without spaces. Arrange a secure separate handoff before submitting. This value is cleared after the request; no email or SMS is sent. Password replacement is mandatory before protected data access.</p></div>}
      {personId && factorOwner === personId && <div className="space-y-3"><h3 className="font-serif text-base font-semibold">Enrolled factors</h3>{!factors.length && <p className="text-sm">No MFA factors are enrolled for this account.</p>}{factors.map(f => <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"><p className="text-sm">{f.friendly_name || f.factor_type} · {f.status}</p><button disabled={busy} className={`${button} !border-red-200 !text-red-800`} onClick={() => choose('remove_factor',f.id)}>Remove lost factor</button></div>)}</div>}
      {pendingAction && <div className="space-y-4 rounded-xl border border-amber-300 bg-amber-50 p-5"><h3 className="font-serif text-base font-semibold">Confirm {pendingAction.action.replace(/_/g,' ')}</h3><p className="text-sm leading-6">{person?.email}{pendingAction.action === 'remove_factor' ? ' — This removes a security factor. Verify the person through your approved identity-recovery procedure first. Existing tokens are not immediately revoked.' : ' — A signed Supabase link will be sent through Resend. API acceptance is not proof of inbox delivery.'}</p><label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input className="mt-1 h-5 w-5 shrink-0 accent-navy focus-visible:ring-2 focus-visible:ring-gold" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>{pendingAction.action==='temporary_password'?'I verified this person’s identity and email ownership, arranged a secure password handoff, and authorize administratively confirming this email for the temporary login.':'I verified the user’s identity and authorize this audited action.'}</span></label><div className="flex flex-wrap gap-3"><button disabled={!confirmed || reason.trim().length < 10 || busy} className={`${button} !border-navy !bg-navy !text-white`} onClick={() => { void run(); }}>{busy ? 'Processing…' : 'Confirm & submit'}</button><button disabled={busy} className={button} onClick={() => setPendingAction(null)}>Cancel</button></div></div>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm leading-6 text-red-800">{error}</p>}{notice && <p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{notice}</p>}
    </section>
    <section className={card}><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-lg font-semibold">Authentication activity</h2><button className={button} onClick={() => { void refreshLog(); }}>Refresh activity</button></div>{activityError && <p role="alert" className="text-sm leading-6 text-amber-900">{activityError}</p>}{!activityError && !activity.length && <p className="text-sm text-slate-600">No authentication administration requests recorded yet.</p>}<div className="divide-y divide-slate-200">{activity.map(a => <article key={a.id} className="grid gap-2 py-4 text-sm sm:grid-cols-[1fr_auto]"><div><p className="font-semibold">{a.action.replace(/_/g,' ')} · {people.find(p => p.id === a.target_profile_id)?.full_name || 'Agency account'}</p><p className="mt-1 break-words leading-6 text-slate-600">{a.reason}</p></div><div><p className="font-semibold">{a.outcome}</p><p className="mt-1 text-slate-600">{new Date(a.created_at).toLocaleString()}</p></div></article>)}</div></section>
    <section className={`${card} !bg-slate-50`}><h2 className="font-serif text-base font-semibold">Security boundaries</h2><p className="text-sm leading-6 text-slate-600">The Security area is restricted to Super Administrator capability. Supabase owns identities, signed links, passwords, and sessions; Resend delivers account email. Users’ chosen passwords are never readable by administrators. Factor removal does not enroll a replacement or immediately invalidate existing access tokens, and the affected user must enroll and verify their own replacement.</p><button className={button} onClick={() => { const url = URL.createObjectURL(new Blob([authSql], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = 'orellis-auth-administration.sql'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000); }}>Download authentication SQL</button></section>
  </div>;
}

export function AuthenticationGate({ children }: { children: ReactNode }) {
  const cloud = useBackend();
  const [required, setRequired] = useState(false), [enrollmentRequired,setEnrollmentRequired]=useState(false), [checking, setChecking] = useState(true), [failure, setFailure] = useState('');
  useEffect(() => {
    let active = true;
    async function check() {
      if (!cloud.session || cloud.mode === 'demo') { if (active) { setRequired(false); setChecking(false); } return; }
      const [factors,result]=await Promise.all([supabase.auth.mfa.listFactors(),supabase.auth.mfa.getAuthenticatorAssuranceLevel()]);
      const error=factors.error||result.error,hasVerified=!factors.error&&factors.data.totp.some(f=>f.status==='verified');
      if (active) { setFailure(error ? error.message : ''); setEnrollmentRequired(!error&&!hasVerified); setRequired(!error&&(!hasVerified||result.data.currentLevel!=='aal2')); setChecking(false); }
    }
    void check();
    const { data } = supabase.auth.onAuthStateChange(() => { setTimeout(() => { void check(); },0); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [cloud.session?.user.id, cloud.mode]);
  if (checking && cloud.session) return <main className="min-h-dvh bg-slate-50 p-8 text-navy"><p role="status">Checking account security…</p></main>;
  if (required || failure) return <main className="flex min-h-dvh items-center justify-center bg-slate-100 p-5 font-sans text-navy"><div className="w-full max-w-xl space-y-5"><h1 className="font-serif text-2xl font-semibold">{enrollmentRequired?'Secure your account':'Verify your identity'}</h1><p className="text-sm leading-6 text-slate-600">{enrollmentRequired?'Set up and verify an authenticator before accessing Orellis records, settings, or administrator-approved features. Password setup and agency approval do not bypass this requirement.':'Enter a fresh authenticator code to continue to protected Orellis features.'}</p>{failure && <p role="alert" className="text-sm text-red-800">{failure}</p>}<OwnAuthenticator challengeOnly onVerified={() => { setRequired(false); setEnrollmentRequired(false); setFailure(''); cloud.retryAccess(); }} /><button className={button} onClick={() => { void cloud.signOut(); }}>Sign out</button></div></main>;
  return <>{children}</>;
}

function OwnPassword() {
  const [password, setPassword] = useState(''), [repeat, setRepeat] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  return <section className={card}><h2 className="font-serif text-lg font-semibold">Change your own password</h2><p className="text-sm leading-6 text-slate-600">This updates only your signed-in account. Other users receive a reset email so that administrators never know their passwords. Verify your authenticator above first.</p><form className="grid max-w-2xl gap-4 sm:grid-cols-2" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (password !== repeat) throw new Error('Passwords do not match.');
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (level.error) throw level.error;
      if (level.data.currentLevel !== 'aal2') throw new Error('Verify your authenticator first.');
      const result = await supabase.auth.updateUser({ password });
      if (result.error) throw result.error;
      setPassword(''); setRepeat(''); setNotice('Your password was updated.');
    } catch(e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }}><label className="block space-y-2 text-sm font-semibold"><span>New password · 12+ characters</span><input type="password" autoComplete="new-password" className={input} required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label><label className="block space-y-2 text-sm font-semibold"><span>Confirm password</span><input type="password" autoComplete="new-password" className={input} required minLength={12} maxLength={128} value={repeat} onChange={e => setRepeat(e.target.value)} /></label><button type="submit" disabled={busy} className={`${button} justify-self-start`}>{busy ? 'Updating…' : 'Update my password'}</button></form>{error && <p role="alert" className="text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}</section>;
}

export function AccountSecurity() {
  const cloud = useBackend();
  return <main className="min-h-dvh bg-slate-100 p-5 font-serif text-navy sm:p-10"><div className="mx-auto max-w-3xl space-y-6"><a className={button} href="/">← Back to Orellis</a><h1 className="text-3xl font-semibold">Your account security</h1>{cloud.session ? <><OwnAuthenticator /><OwnPassword /></> : <p className="text-sm">Sign in to manage your authenticator and password.</p>}</div></main>;
}

export function CompletePassword() {
  const [password, setPassword] = useState(''), [repeat, setRepeat] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false), [ready, setReady] = useState(false), [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true;
    void (async()=>{
      try{
        const url=new URL(window.location.href),tokenHash=url.searchParams.get('token_hash'),type=url.searchParams.get('type');
        if(tokenHash&&(type==='invite'||type==='recovery')){
          const verified=await supabase.auth.verifyOtp({token_hash:tokenHash,type});
          if(verified.error)throw verified.error;
          if(active)setReady(Boolean(verified.data.session));
          history.replaceState({},'',url.pathname);
          return;
        }
        const code=url.searchParams.get('code');
        if(code){
          const exchanged=await supabase.auth.exchangeCodeForSession(code);
          if(exchanged.error)throw exchanged.error;
          if(active)setReady(Boolean(exchanged.data.session));
          history.replaceState({},'',url.pathname);
          return;
        }
        const hash=new URLSearchParams(url.hash.replace(/^#/,''));
        const accessToken=hash.get('access_token'),refreshToken=hash.get('refresh_token');
        if(accessToken&&refreshToken){
          const restored=await supabase.auth.setSession({access_token:accessToken,refresh_token:refreshToken});
          if(restored.error)throw restored.error;
          if(active)setReady(Boolean(restored.data.session));
          history.replaceState({},'',url.pathname);
          return;
        }
        const current=await supabase.auth.getSession();
        if(current.error)throw current.error;
        if(active)setReady(Boolean(current.data.session));
      }catch(cause){if(active)setError(`${errorMessage(cause)} Ask your administrator for a new link if this one expired or was already used.`);}
      finally{if(active)setChecking(false);}
    })();
    return () => { active = false; };
  }, []);
  return <main className="flex min-h-dvh items-center justify-center bg-slate-100 p-5 font-sans text-navy"><section className={`${card} w-full max-w-lg`}><p className="text-sm font-semibold uppercase tracking-widest">Orellis Care Partners</p><h1 className="font-serif text-2xl font-semibold">{done ? 'Your password is saved.' : 'Set your secure password'}</h1>{done ? <><p className="text-sm leading-6 text-slate-600">Your agency access still depends on account approval and assigned role.</p><a className={button} href="/workspace">Continue to the app</a></> : checking ? <p role="status" className="text-sm leading-6 text-slate-600">Verifying your secure link…</p> : !ready ? <p role="status" className="text-sm leading-6 text-slate-600">This link could not open a password session. Ask your administrator to send a new link.</p> : <form className="space-y-4" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { if (password !== repeat) throw new Error('Passwords do not match.'); const result = await supabase.auth.updateUser({ password }); if (result.error) throw result.error; setPassword(''); setRepeat(''); setDone(true); history.replaceState({},'',location.pathname); } catch(e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }}><label className="block space-y-2 text-sm font-semibold"><span>New password · at least 12 characters</span><input autoComplete="new-password" type="password" required minLength={12} maxLength={128} className={input} value={password} onChange={e => setPassword(e.target.value)} /></label><label className="block space-y-2 text-sm font-semibold"><span>Confirm new password</span><input autoComplete="new-password" type="password" required minLength={12} maxLength={128} className={input} value={repeat} onChange={e => setRepeat(e.target.value)} /></label><button className={`${button} !bg-navy !text-white`} type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button></form>}{error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}</section></main>;
}
