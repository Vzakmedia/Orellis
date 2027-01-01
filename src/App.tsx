import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import qrcode from 'qrcode-generator';
import { AppIcon } from './AppIcon';
import { AnimatedBrandMark } from './BrandMark';
import { CardWatermark, WorkspaceMotionControls } from './WorkspaceCardMotion';
import { AgencyWorkspace } from './AgencyWorkspace';
import { ServiceBilling } from './ServiceBilling';
import { PublicLogin } from './PublicLogin';
import { ShiftOvertime } from './ShiftOvertime';
import { AdminOnboarding } from './AdminOnboarding';
import { AdminPublishing } from './AdminPublishing';
import { AdminMessages } from './AdminMessages';
import { CareCoordinatorInbox } from './CareCoordinatorInbox';
import { NativeNotificationSetup } from './NativeNotificationSetup';
import { listControl, PagedRecords, RecordDisclosure } from './PagedRecords';
import { createNotificationSoundTracker, notificationTones, playNotificationTone, unlockNotificationAudio, type NotificationTone, type SoundChoice, type SoundChoices } from './lib/notification-audio';
import { AdminReadiness } from './AdminReadiness';
import { AdminIntegrations } from './AdminIntegrations';
import { AdminSqlSetup } from './AdminSqlSetup';
import { PayrollExport } from './PayrollExport';
import { InstallBanner } from './WebAppInstall';
import { FirstSignInGate } from './FirstSignInGate';
import { AdminSecurity, AuthenticationGate, CompletePassword, AccountSecurity } from './AdminSecurity';
import { AgencyManagement, AgencyWebsite, AgencyDispatchContact, MobileWelcome } from './AgencyManagement';
import { MarylandLocations, MarylandLocationFilters } from './MarylandLocations';
import { LiveVisitMap, type VisitMapPoint } from './LiveVisitMap';
import { marylandCommunities, matchesMarylandLocation } from '../supabase/functions/server/maryland-locations';
import { WorkspaceNavigation, WorkspacePageHeading } from './website/WorkspaceNavigation';
import { PublicWebsiteLink } from './website/PublicWebsiteLink';
import { ProfileSettings, ProviderVerification, VerificationAdmin, photoBlob } from './ProfileSettings';
import { StaffTaxDocuments, TaxDocumentAdmin } from './TaxDocuments';
import { ClientProfile } from './ClientProfile';
import { FacilityProfileEditor } from './FacilityProfileEditor';
import { useBackend, supabase, downloadMigration, downloadAdminMigration, liveWorkspaceActive, readRemoteWorkspace, persistRemoteWorkspace, visitFromRow, timecardHours, seededAccounts, type AccountRole, type ShiftRow } from './lib/backend';
import { dispatchPhone } from './lib/dispatch-phone';
import { facilityOpeningCount, facilityPostingLimits, includedFacilityShiftDays, lastFacilityShiftDay, shiftDateRange } from './lib/facility-shift-posting';
import { credentialTypeLabel } from './lib/credential-submission';
import { ReportEvvTime } from './EvvTimeReview';
import { addOrellisDocumentHeader } from './lib/document-branding';
import { publicEmail } from './website/public-content';
import { AccountFinancialStatement, StaffEarningsPanel, inPeriod, payPeriodFor, type FinancialEntry } from './FinancialStatements';

type Role = 'cna' | 'rn';
type Tab = 'Home' | 'Shifts' | 'EVV' | 'Credentials' | 'Profile';
type VitalReadings = { systolic: number; diastolic: number; pulse: number; temp: number; spo2: number; pain: number; at: string; alertedAt?: string };
type GpsVerification = { method: 'gps' | 'override'; at: number; accuracy: number | null };
type GpsOverride = { requestedAt: string; reason: string; status: 'Pending supervisor review' | 'Approved in demo' };
type Visit = { start: number; end: number; tasks: string[]; note: string; meal: boolean; signature: string; signatureImage?: string; vitals?: VitalReadings; mealStartedAt?: number; mealEndedAt?: number; recordedMealMinutes?: number; gps?: GpsVerification; gpsOverride?: GpsOverride };
type Store = { claims: (number | string)[]; availability: string[]; renewals: Record<string, string>; visit: Visit; packetOutbox?: { to: string; created: string; fileName: string }[] };
const empty: Store = { claims: [], availability: ['Mon-Day', 'Tue-Day', 'Wed-Day', 'Thu-Day', 'Fri-Day'], renewals: {}, visit: { start: 0, end: 0, tasks: [], note: '', meal: false, signature: '' } };
const people = {
  cna: { name: 'Amara Okafor', short: 'Amara', role: 'CNA / HHA', city: 'Bowie', initials: 'AO', id: 'OCP-1042', rate: 19.5, client: 'Arthur Vance', location: 'Bowie, MD · 2.4 mi away', time: '8:00 AM – 4:00 PM', unit: 'Personal care & companionship', hours: [8, 8, 8, 0, 0], credential: 'Maryland CNA Certification' },
  rn: { name: 'David Mensah', short: 'David', role: 'BSN, RN', city: 'Crofton', initials: 'DM', id: 'OCP-1086', rate: 48, client: 'Chesapeake Ridge Rehab & Nursing', location: 'Annapolis, MD · 12.6 mi away', time: '7:00 AM – 3:30 PM', unit: 'Sub-Acute Rehab Wing', hours: [8, 8, 8, 8, 0], credential: 'Maryland Board of Nursing License' },
};
const demoShifts = [
  { id: 1, name: 'Largo Community Care', city: 'Largo', distance: '6.2', time: '3:00 PM – 11:00 PM', day: 'Today', type: 'Facility', role: 'rn', rate: 51, urgent: true, required: 'RN · BLS · TB clearance' },
  { id: 2, name: 'Companion care visit', city: 'Lanham', distance: '8.4', time: '4:00 PM – 8:00 PM', day: 'Today', type: 'Home Care', role: 'cna', rate: 22.5, urgent: true, required: 'CNA / HHA · CPR · Care plan' },
  { id: 3, name: 'Odenton Senior Living', city: 'Odenton', distance: '11.8', time: '7:00 PM – 3:00 AM', day: 'Tomorrow', type: 'Facility', role: 'rn', rate: 51, urgent: true, required: 'RN · BLS · Skills checklist' },
  { id: 4, name: 'Personal care · Mitchell family', city: 'Bowie', distance: '3.1', time: '8:00 AM – 4:00 PM', day: 'Tomorrow', type: 'Home Care', role: 'cna', rate: 19.5, urgent: false, required: 'CNA / HHA · CPR · TB clearance' },
  { id: 5, name: 'Crofton Rehabilitation', city: 'Crofton', distance: '7.3', time: '7:00 AM – 3:30 PM', day: 'Friday', type: 'Facility', role: 'rn', rate: 48, urgent: false, required: 'RN · BLS · Skills checklist' },
  ...marylandCommunities.flatMap((community,index) => (['rn','cna'] as const).map((role,roleIndex) => ({
    id: 100 + index * 2 + roleIndex, name: `${community.city} · Sample ${role === 'rn' ? 'facility shift' : 'companion visit'}`,
    city: community.city, distance: '—', time: '8:00 AM – 4:00 PM', day: 'Tomorrow', type: role === 'rn' ? 'Facility' : 'Home Care',
    role, rate: role === 'rn' ? 48 : 22, urgent: false, required: role === 'rn' ? 'RN · Sample credentials' : 'CNA / HHA · Sample care plan',
  }))),
];
const careTasks = ['Bathing / Shower Assistance', 'Gait-Belt Ambulation', 'Meal Prep & Hydration', 'Vital Signs Log', 'Medication Reminder', 'Home Safety Check'];
const credentialNames = ['Maryland certification', 'CJIS / Background Clearance', 'Annual TB / QuantiFERON', 'AHA BLS / CPR Certification', 'Annual Clinical Skills Checklist'];
const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2';
const field = `min-h-12 min-w-0 w-full scroll-mb-32 rounded-xl border border-slate-300 bg-white p-3 text-base focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 ${focus}`;
const mobileFrame = 'care-workspace relative isolate flex h-[var(--orellis-mobile-height,100dvh)] min-h-0 w-full flex-col overflow-hidden bg-[#f4f6f9]';
function read<T,>(key: string, fallback: T): T { const remote = readRemoteWorkspace(key, fallback); if (remote !== undefined) return remote; try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } }
function persist(key: string, value: unknown) { if (!persistRemoteWorkspace(key, value)) try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Optional demo persistence. */ } }
function cloudError(error: unknown) {
  const detail=error&&typeof error==='object'&&'message' in error?String(error.message):'';
  return /orellis_notifications.*does not exist/i.test(detail)?'Staff call-out setup is incomplete. Ask an administrator to apply the current call-out compatibility repair, then retry.':/PGRST|schema cache|postgrest|orellis_v2_|supabase/i.test(detail)?'This secure service is temporarily unavailable. Contact Orellis support if the issue continues.':detail||'Unable to save. Please retry.';
}
function ConnectionStatus() {
  const cloud = useBackend();
  if (cloud.mode !== 'live') return <p className="rounded-lg border border-[#e3d4a8] bg-[#fcf9ef] px-3 py-2 text-sm leading-6 text-[#765a12]">Demo preview · Sample data only · No clinical database access</p>;
  if (!cloud.error) return null;
  return <section role="alert" className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-800"><p className="font-semibold">Changes could not be synchronized.</p><p className="break-words leading-6">Check your connection and retry. If the issue continues, contact Orellis.</p><p className="text-sm leading-6">Do not close this tab while visit changes are unsynced.</p><div className="flex gap-2"><Button secondary onClick={() => { cloud.updateVisit(cloud.visit); void cloud.flushVisit().catch(error => toast('Not synced', cloudError(error))); }}>Retry visit save</Button><Button secondary onClick={() => { cloud.discardDraft(); void cloud.refresh().catch(error => toast('Reload failed', cloudError(error))); }}>Reload saved data</Button></div></section>;
}
const accountRoles: AccountRole[] = ['family', 'facility_don', 'caregiver_cna', 'clinician_rn'];
const accountLabels: Record<AccountRole, string> = {
  family: 'Client / Family', facility_don: 'Facility DON / account manager',
  caregiver_cna: 'Home Care CNA', clinician_rn: 'Per-Diem RN',
};
const ownerPhotoKey = 'orellis-owner-photos-v1';
const demoPortraits: Record<string, string> = {
  'arthur-vance': '/images/demo-arthur.webp',
  'eleanor-vance': '/images/demo-eleanor.png',
  'marcus-sterling': '/images/demo-marcus.png',
  'amara-okafor': '/images/demo-amara.png',
  'david-mensah': '/images/demo-david.png',
};
function ownerKey(name: string) { return name.toLowerCase().replace(/,/g, '').split(/\s+/).slice(0, 2).join('-'); }
function Avatar({ name, src = '', size = 'md' }: { name: string; src?: string; size?: 'nav' | 'sm' | 'md' | 'lg' | 'xl' }) {
  const cloud = useBackend();
  const [version, setVersion] = useState(0), [failed, setFailed] = useState(false);
  const key = ownerKey(name);
  const owner = [cloud.profile, ...cloud.team].find(p => p?.avatar_url && ownerKey(p.full_name) === key);
  let uploaded = '';
  if (cloud.mode !== 'live') {
    try { uploaded = JSON.parse(localStorage.getItem(ownerPhotoKey) || '{}')[key] || ''; } catch { /* Optional demo photos. */ }
  }
  const demo = cloud.mode !== 'live' ? demoPortraits[key] || '' : '';
  const candidate = owner?.avatar_url || src || uploaded || demo;
  const isGenerated = Boolean(demo && candidate === demo);
  const source = /^(https:\/\/|\/images\/|data:image\/(jpeg|png|webp);base64,)/i.test(candidate) ? candidate : '';
  useEffect(() => { setFailed(false); }, [source]);
  useEffect(() => { const update = () => setVersion(v => v + 1); window.addEventListener('orellis-owner-photo', update); window.addEventListener('storage', update); return () => { window.removeEventListener('orellis-owner-photo', update); window.removeEventListener('storage', update); }; }, []);
  const sizing = size === 'nav' ? 'h-6 w-6' : size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-16 w-16' : size === 'xl' ? 'h-56 w-56' : 'h-12 w-12';
  return <span data-avatar={key} data-photo-version={version} className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#d8cba9] bg-[#f0ecdf] text-navy ${sizing}`}>
    {source && !failed ? <img src={source} alt={isGenerated ? `${name} · AI-generated demo portrait` : `${name}'s profile photo`} title={isGenerated ? 'Fictional demo portrait · Not an actual account owner' : undefined} referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setFailed(true)} /> : <span role="img" aria-label={`${name} · Profile photo not available`} className="flex flex-col items-center justify-center"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className={size === 'xl' ? 'h-14 w-14 shrink-0' : 'h-5 w-5 shrink-0'}><circle cx="12" cy="7" r="4" /><path d="M4 22v-3a8 8 0 0 1 16 0v3" /></svg>{!['nav','sm'].includes(size) && <span className={size === 'xl' ? 'mt-2 text-2xl font-semibold' : 'text-xs font-semibold'}>{name.split(/[\s,]+/).slice(0, 2).map(n => n[0]).join('')}</span>}</span>}
  </span>;
}
function OwnerPhotoPicker({ account }: { account: AccountRole }) {
  const [status, setStatus] = useState('');
  return <div><label className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-slate-200 px-3 text-sm focus-within:ring-2 focus-within:ring-gold ${focus}`}>
    Add owner’s photo to demo
    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Upload actual photo of ${seededAccounts[account].name}`} onChange={e => {
      const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { setStatus('Choose a JPG, PNG, or WebP up to 5 MB.'); return; }
      const url = URL.createObjectURL(file), image = new Image();
      image.onload = () => {
        try {
          const scale = Math.min(1, 512 / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas'); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
          const ctx = canvas.getContext('2d'); if (!ctx) throw new Error();
          ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          const photos = JSON.parse(localStorage.getItem(ownerPhotoKey) || '{}');
          photos[ownerKey(seededAccounts[account].name)] = canvas.toDataURL('image/jpeg', .85);
          localStorage.setItem(ownerPhotoKey, JSON.stringify(photos)); window.dispatchEvent(new Event('orellis-owner-photo'));
          setStatus('Owner photo saved for this browser’s demos only.');
        } catch { setStatus('Photo could not be saved. Browser storage may be full or disabled.'); }
        finally { URL.revokeObjectURL(url); }
      };
      image.onerror = () => { URL.revokeObjectURL(url); setStatus('This image could not be read. Please choose another.'); };
      image.src = url;
    }} />
  </label>{status && <p role="status" className="mt-2 text-sm leading-5 text-slate-600">{status}</p>}</div>;
}
function AuthPanel({ adminOnly = false }: { adminOnly?: boolean }) {
  const cloud = useBackend();
  const adminSignedIn = Boolean(adminOnly && cloud.session && !cloud.ready);
  const missingAdminRole = /no assigned administrative role/i.test(cloud.error);
  const [method, setMethod] = useState<'password' | 'magic'>('password');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [status, setStatus] = useState('');
  return <div className="space-y-4">
    {cloud.selectedAccount && <section className="rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-3 text-sm"><div className="flex items-center gap-3"><Avatar name={seededAccounts[cloud.selectedAccount].name} /><div className="min-w-0"><p className="font-semibold">{seededAccounts[cloud.selectedAccount].name}</p><p className="mt-1 text-sm text-slate-600">Real account · {accountLabels[cloud.selectedAccount]}</p></div></div><button type="button" disabled={busy} className={`mt-2 min-h-11 text-sm underline ${focus}`} onClick={() => { void cloud.chooseAccount(null).catch(e => setError(cloudError(e))); }}>Use a different account</button></section>}
    {adminSignedIn && <section className="space-y-4 rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4">
      <Badge kind="green">SUPABASE SIGN-IN SUCCESSFUL</Badge>
      <h3 className="font-serif text-lg font-semibold">{cloud.loading ? 'Checking administrator access…' : missingAdminRole ? 'Administrative role assignment required' : cloud.setupNeeded ? 'Administrator role repair needed' : 'Administrator access needs attention'}</h3>
      <p className="break-all text-sm">{cloud.session?.user.email}</p>
      {missingAdminRole?<><p className="text-sm leading-6 text-slate-600">This profile is active, but active status alone does not grant the administration dashboard. The current Super Administrator must assign a scoped administrative role.</p><ol className="list-inside list-decimal space-y-2 text-sm leading-6"><li>Ask <strong>vzakmedia@gmail.com</strong> to sign in and complete MFA.</li><li>Open Administration → Overview → Administrative role management.</li><li>Select this administrator, choose the required role, select Activate role, and record the decision.</li><li>Return here and try the workspace again.</li></ol></>:<><p className="text-sm leading-6 text-slate-600">Your password is not the blocker. The database must also contain the administrator functions and a linked active admin profile.</p><ol className="list-inside list-decimal space-y-2 text-sm leading-6"><li>Download the current administrator role repair below.</li><li>Open the connected project’s Supabase SQL Editor, paste the complete file, and run it as postgres. Confirm it finishes without errors.</li><li>Return here and check setup again. No new password entry is needed.</li></ol><Button secondary onClick={downloadAdminMigration}>Download administrator role repair</Button></>}
      <Button disabled={cloud.loading} onClick={cloud.retryAccess}>{cloud.loading ? 'Checking setup…' : 'Check setup again'}<Icon name="arrow" /></Button>
    </section>}
    {!adminSignedIn && <><div role="tablist" aria-label="Sign-in method" className="flex rounded-xl bg-slate-100 p-1">{([['password', 'Email & Password'], ['magic', 'Magic Link']] as const).map(([value, label]) => <button role="tab" aria-selected={method === value} key={value} onClick={() => { setMethod(value); setError(''); setStatus(''); }} className={`min-h-12 flex-1 rounded-lg px-2 text-sm ${focus} ${method === value ? 'bg-navy text-white' : ''}`}>{label}</button>)}</div>
    <form className="space-y-4" onSubmit={async e => {
      e.preventDefault(); if (busy) return; setBusy(true); setError(''); setStatus('');
      const form = new FormData(e.currentTarget), email = String(form.get('email')).trim();
      try {
        const result = method === 'password' ? await supabase.auth.signInWithPassword({ email, password: String(form.get('password')) }) : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/` } });
        if (result.error) throw result.error;
        setStatus(method === 'magic' ? 'If this is an invited account, check your email. Open the link in this same browser. Delivery and redirects depend on your agency email settings.' : 'Signed in. Loading your authorized profile…');
      } catch (cause) { setError(cloudError(cause)); } finally { setBusy(false); }
    }}>
      <label className="grid gap-2 text-sm font-semibold">Email address<input required type="email" name="email" autoComplete="username" className={field} placeholder="you@example.com" /></label>
      {method === 'password' && <div><label className="grid gap-2 text-sm font-semibold">Password<input required type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" className={field} /></label><button type="button" aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)} className={`min-h-11 text-sm font-semibold ${focus}`}>{showPassword ? 'Hide password' : 'Show password'}</button></div>}
      <Button type="submit" disabled={busy || cloud.loading}>{busy || cloud.loading ? 'Connecting…' : method === 'magic' ? 'Email My Sign-In Link' : 'Sign In Securely'}<Icon name="arrow" /></Button>
    </form></>}
    {(error || cloud.error) && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">{error || cloud.error}</p>}
    {status && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{status}</p>}
    {cloud.session && (!cloud.profile || !cloud.ready) && <Button secondary onClick={() => { void cloud.signOut().catch(e => setError(cloudError(e))); }}>Sign out / try another account</Button>}
    <p className="text-sm leading-6 text-slate-600">{adminOnly ? 'Restricted agency access. Your confirmed identity, active administrator profile, and enrolled MFA are checked before access is granted.' : 'Secure account sign-in. Your agency-assigned role opens automatically. Demo accounts below do not require a password.'}</p>
    {adminOnly && !adminSignedIn && <details className="border-t border-slate-200 pt-3 text-sm leading-6"><summary className={`min-h-11 cursor-pointer text-slate-600 ${focus}`}>{adminOnly ? 'Administrator database setup' : 'Database setup'}</summary><p>{adminOnly ? 'Administrator access requires its separate migration, in addition to the six-table integration. Run this administrator SQL in the connected Supabase project after creating and confirming the Auth account.' : 'Live account access requires profiles.auth_user_id to match the Auth user. Database write functions require the reviewed six-table migration. Demos work without these steps.'}</p><Button secondary onClick={adminOnly ? downloadAdminMigration : downloadMigration}>{adminOnly ? 'Download administrator SQL' : 'Download six-table integration SQL'}</Button></details>}
  </div>;
}
function CredentialUpload({ kind, onDemo, close }: { kind: string; onDemo: (name: string) => void; close: () => void }) {
  const cloud = useBackend(), live = cloud.mode === 'live';
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <form className="space-y-4" onSubmit={async e => {
    e.preventDefault(); const form = e.currentTarget; const file = (form.elements.namedItem('renewal') as HTMLInputElement).files?.[0]; if (!file) return;
    setBusy(true); setError('');
    try {
      if (live) {
        const result = await cloud.uploadCredential(kind, file, String(new FormData(form).get('expires')));
        toast(result.reviewError ? 'Document saved' : 'Renewal submitted', result.reviewError || 'Your credential is awaiting internal review.');
      } else onDemo(file.name);
      close();
    } catch (cause) { setError(cloudError(cause)); }
    finally { setBusy(false); }
  }}><Badge kind="gold">{credentialTypeLabel(kind)}</Badge><p className="text-sm leading-6 text-slate-600">{live ? 'Upload a private PDF, JPG, or PNG up to 10 MB for authorized agency review.' : 'Demo only. The filename and expiration preference are saved, but no document is uploaded.'}</p><label className="grid gap-2 text-sm font-semibold">Renewal document<input required name="renewal" type="file" accept="application/pdf,image/png,image/jpeg" className={field} /></label><label className="grid gap-2 text-sm font-semibold">Expiration date<input required type="date" name="expires" min={dateKey(shiftedDate(new Date(), 1))} className={field} /></label>{error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}<Button type="submit" disabled={busy}>{busy ? 'Uploading securely…' : live ? 'Upload Private Renewal' : 'Save Demo Renewal'}<Icon name="file" /></Button></form>;
}
function LiveCredentialVault({ onUpload }: { onUpload: (kind: string) => void }) {
  const cloud = useBackend(), today = new Date().toISOString().slice(0, 10);
  const own = cloud.credentials.filter(c => c.staff_id === cloud.profile?.id);
  const verified = own.filter(c => c.status === 'verified' && c.expires_on >= today).length;
  return <div className="space-y-4"><h1 className="font-serif text-3xl">Your credential vault.</h1><ConnectionStatus /><section className="rounded-2xl bg-navy p-5 text-white"><p className="font-serif text-3xl">{verified}/{own.length} current records</p><p className="mt-3 text-sm text-slate-300">Agency-verified with a future expiration. This count is not a complete compliance determination.</p></section>{own.map(c => <FamilyCard key={c.id} title={credentialTypeLabel(c.kind)}><Badge kind={c.status === 'verified' && c.expires_on >= today ? 'green' : 'amber'}>{c.status.toUpperCase()}{c.expires_on && c.expires_on < today ? ' · Expired' : ''}</Badge><p className="mt-3 text-sm">License / certification: {c.license_number || 'Not recorded'}</p><p className="mt-2 text-sm text-slate-600">Expires {c.expires_on || 'Not recorded'}<br />Reviewer: {c.verified_by || 'Pending review'}</p><div className="mt-4"><Button secondary disabled={!c.file_path} onClick={() => { void cloud.openCredential(c).catch(e => toast('Download failed', cloudError(e))); }}>Download Private Document <Icon name="file" /></Button></div><button className={`mt-3 min-h-12 w-full text-sm font-semibold underline decoration-gold underline-offset-4 ${focus}`} onClick={() => onUpload(c.kind)}>Upload Renewal</button></FamilyCard>)}{!own.length && <FamilyCard title="No credentials on file"><p className="text-sm">Upload a document for agency review. No verification is assumed.</p></FamilyCard>}<Button onClick={() => {const form = document.getElementById('submit-credential'); form?.scrollIntoView({block:'start'}); form?.querySelector<HTMLSelectElement>('select[name="kind"]')?.focus({preventScroll:true});}}>Upload a new credential <Icon name="plus" /></Button></div>;
}
function LiveCareMessages() {
  return <FamilyCard title="Care communication"><p className="text-sm leading-6 text-slate-600">Secure care messaging is not available for this account. Contact your agency directly. No message entered here is sent or monitored.</p></FamilyCard>;
}
function RecordedVitals({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object' || !('systolic' in value)) return null;
  const v = value as VitalReadings;
  return <div className="my-4 rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-sm font-semibold">Recorded vital signs</p><p className="mt-2 text-sm leading-6">BP {v.systolic}/{v.diastolic} mmHg · Pulse {v.pulse} bpm<br />Temp {v.temp}°F · SpO₂ {v.spo2}% · Pain {v.pain}/10</p><p className="mt-2 text-sm text-slate-600">Caregiver-entered observations, not automated medical interpretation.</p></div>;
}
function ActiveShiftCard({ p, visit, role, live, assigned, onStart, onFind }: { p: { client: string; clientPhoto?: string; location: string; time: string; date: string; unit: string; rate: number; facilityLogo?: string; facilityType?: string; facilityName?: string }; visit: Visit; role: Role; live: boolean; assigned: boolean; onStart: () => void; onFind: () => void }) {
  if (live && !assigned) return <FamilyCard title="No assigned shift"><p className="mb-4 text-sm leading-6 text-slate-600">Claim an eligible shift or ask the agency to assign your care visit. Clock-in is only allowed for your confirmed assignments.</p><Button onClick={onFind}>Find Available Shifts <Icon name="arrow" /></Button></FamilyCard>;
  return <section className="workspace-feature-card relative overflow-hidden rounded-[22px] bg-navy p-5 text-white shadow-lg shadow-navy/10"><CardWatermark/><div className="relative"><div className="mb-4 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[.16em] text-[#e8cd7f]">{visit.end ? 'Visit completed' : visit.start ? 'Active shift' : 'Your next shift'}</span><span className="rounded-md bg-[#213b55] px-2 py-1 text-xs">{live ? 'Assigned' : 'Today'}</span></div><div className="mb-2 flex items-center gap-2 text-slate-300"><Icon name={p.facilityName ? 'Home' : role === 'cna' ? 'Home' : 'Credentials'} className="!h-4 !w-4" /><span className="text-xs">{p.facilityName ? p.facilityType || 'Facility shift' : role === 'cna' ? 'ORELLIS HOME CARE' : 'ORELLIS HEALTHCARE STAFFING'}</span></div><div className="flex items-center gap-3"><span className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#7da2c7] ${p.facilityName ? 'bg-white p-1.5' : ''}`}>{p.facilityName ? p.facilityLogo ? <img src={p.facilityLogo} alt={`${p.facilityName} logo`} className="h-full w-full object-contain"/> : <Icon name="Home" className="!h-7 !w-7 text-navy"/> : <CareRecipientPhoto name={p.client} src={p.clientPhoto}/>}</span><div className="min-w-0"><h2 className="font-serif text-[27px] leading-tight">{p.client}</h2>{p.facilityName&&p.facilityName!==p.client&&<p className="mt-1 text-xs text-slate-300">{p.facilityName}</p>}</div></div><p className="mt-2 flex items-center gap-1 text-sm text-slate-300"><Icon name="pin" className="!h-3.5 !w-3.5" />{p.location}</p><div className="my-4 border-t border-[#3b5068]" /><div className="flex items-start justify-between gap-2"><div><p className="flex items-center gap-1.5 text-sm font-semibold text-[#f3dfa5]"><Icon name="Shifts" className="!h-4 !w-4" />{p.date}</p><p className="mt-1.5 flex items-center gap-1.5 text-sm"><Icon name="EVV" className="!h-4 !w-4 text-[#e5c876]" />{p.time}</p><p className="mt-1.5 text-xs text-slate-300">{p.unit}</p></div><p className="text-xl font-semibold text-[#e5c876]">${p.rate.toFixed(2)}<span className="text-xs font-normal">/hr</span></p></div>{!live && role === 'rn' && <p className="mt-2 text-right text-xs text-[#e5c876]">+$4 weekend differential</p>}<div className="mb-4 mt-4 flex items-center gap-1.5 text-xs text-[#b4e3c3]"><span className="h-1.5 w-1.5 rounded-full bg-[#b4e3c3]" />{visit.end ? live ? 'Visit securely recorded' : 'Visit saved locally' : 'Clock-in location check available'}<span className="ml-auto text-slate-300">{live?'Live GPS required':'Demo GPS'}</span></div><Button onClick={onStart}>{visit.end ? 'View completed visit' : visit.start ? 'Continue active shift' : role === 'cna' ? 'Start EVV Shift' : 'Clock In & View Packet'}<Icon name="arrow" /></Button></div></section>;
}
function toast(title: string, detail = 'Demo only · No information was sent to dispatch.') { window.dispatchEvent(new CustomEvent('orellis-toast', { detail: { title, detail } })); }
function ToastCenter() {
  const [message, setMessage] = useState<{ title: string; detail: string } | null>(null);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout>, hide: ReturnType<typeof setTimeout>;
    const snapshot = (): Record<string, string | null> => { try { return Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('orellis-') && !k.includes('install')).map(k => [k, localStorage.getItem(k)])); } catch { return {}; } };
    let saved = snapshot();
    const show = (next: { title: string; detail: string }) => { clearTimeout(hide); setMessage(next); hide = setTimeout(() => setMessage(null), 4500); };
    const explicit = (event: Event) => show((event as CustomEvent).detail);
    const check = (event: Event) => {
      if (liveWorkspaceActive()) return;
      clearTimeout(pending);
      const draft = event.type === 'input' && (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement && ['text', 'email'].includes(event.target.type));
      pending = setTimeout(() => {
        const next = snapshot(), changed = Object.keys(next).filter(k => next[k] !== saved[k]);
        saved = next;
        if (changed.length) show(changed.every(k => k === 'orellis-notification-read')
          ? { title: 'Notification preferences saved', detail: 'Read status saved on this device.' }
          : { title: draft ? 'Draft saved locally' : 'Saved & Synced to Orellis Dispatch', detail: 'Demo sync only · Saved on this device. Nothing sent.' });
      }, event.type === 'input' ? 750 : 180);
    };
    for (const event of ['click', 'change', 'submit', 'input', 'focusout']) document.addEventListener(event, check, true);
    window.addEventListener('orellis-toast', explicit);
    return () => { clearTimeout(pending); clearTimeout(hide); window.removeEventListener('orellis-toast', explicit); for (const event of ['click', 'change', 'submit', 'input', 'focusout']) document.removeEventListener(event, check, true); };
  }, []);
  return message && <div role="status" aria-live="polite" className="absolute inset-x-3 bottom-[calc(76px+max(12px,env(safe-area-inset-bottom)))] z-[70] flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 shadow-xl shadow-navy/15 motion-safe:animate-[toast-enter_180ms_ease-out]"><Icon name="check" className="mt-1 text-emerald-700" /><div className="min-w-0 flex-1"><p className="font-serif text-sm font-semibold">{message.title}</p><p className="mt-1 text-sm leading-6 text-slate-600">{message.detail}</p></div><button aria-label="Dismiss confirmation" onClick={() => setMessage(null)} className={`-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${focus}`}><Icon name="close" className="!h-4 !w-4" /></button></div>;
}
function useMobileErgonomics() {
  useEffect(() => {
    const viewport = window.visualViewport;
    let animation = 0;
    const editing = () => document.activeElement instanceof HTMLElement && document.activeElement.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select');
    const reveal = () => {
      const target = document.activeElement;
      if (!(target instanceof HTMLElement) || !editing()) return;
      let parent = target.parentElement;
      while (parent && !['auto', 'scroll'].includes(getComputedStyle(parent).overflowY)) parent = parent.parentElement;
      if (parent) { const box = parent.getBoundingClientRect(), fieldBox = target.getBoundingClientRect(); parent.scrollBy({ top: fieldBox.top - box.top - Math.max(16, (box.height - fieldBox.height) / 2), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    };
    const update = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(() => {
        // Let CSS track rotation and browser chrome. Only shrink the frame for an
        // open keyboard, not a temporarily smaller or pinch-zoomed viewport.
        const keyboard = viewport && editing() && viewport.scale === 1 && window.innerHeight - viewport.height > 120;
        if (keyboard) {
          document.documentElement.style.setProperty('--orellis-mobile-height', `${Math.floor(viewport.height)}px`);
          reveal();
        } else document.documentElement.style.removeProperty('--orellis-mobile-height');
      });
    };
    const rotate = () => {
      document.documentElement.style.removeProperty('--orellis-mobile-height');
      update();
    };
    update(); viewport?.addEventListener('resize', update); window.addEventListener('resize', update); window.screen.orientation?.addEventListener('change', rotate); document.addEventListener('focusin', update); document.addEventListener('focusout', update);
    return () => { cancelAnimationFrame(animation); viewport?.removeEventListener('resize', update); window.removeEventListener('resize', update); window.screen.orientation?.removeEventListener('change', rotate); document.removeEventListener('focusin', update); document.removeEventListener('focusout', update); document.documentElement.style.removeProperty('--orellis-mobile-height'); };
  }, []);
}
function GpsPermissionCheck({ role, pending, onRequestOverride, onVerified }: { role: Role; pending?: GpsOverride; onRequestOverride: (reason: string) => void; onVerified: (gps: GpsVerification) => void }) {
  const [phase, setPhase] = useState<'permission' | 'checking' | 'locked' | 'weak' | 'override' | 'requested'>(pending?.status === 'Pending supervisor review' ? 'requested' : 'permission');
  const [reason, setReason] = useState('');
  useEffect(() => { if (phase !== 'checking') return; const timer = setTimeout(() => setPhase('locked'), 1200); return () => clearTimeout(timer); }, [phase]);
  return <div className="space-y-5"><Badge kind="gold">Simulated device permission & location check</Badge><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#f8f1dd] text-[#826214]"><Icon name="pin" className={`!h-9 !w-9 ${phase === 'checking' ? 'motion-safe:animate-pulse' : ''}`} /></div>
    {phase === 'permission' && <><h3 className="font-serif text-xl">A confident start to every visit.</h3><p className="text-sm leading-6 text-slate-600">Location verifies clock-in at the authorized care setting. Try the demo permission check below. Your real location is not requested or collected.</p><Button onClick={() => setPhase('checking')}>Allow Location — Demo Check <Icon name="pin" /></Button><Button secondary onClick={() => setPhase('weak')}>Simulate denied permission / indoor signal</Button></>}
    {phase === 'checking' && <div role="status" className="space-y-3 rounded-xl bg-slate-50 p-5 text-center"><p className="text-sm font-semibold">Checking device accuracy…</p><p className="text-sm text-slate-600">Simulating permission, GPS signal, and geofence distance.</p></div>}
    {phase === 'locked' && <><div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800"><strong>GPS Locked: 12m accuracy</strong><br />Within {role === 'cna' ? 'Arthur Vance Residence' : 'Chesapeake Ridge Facility'} Geofence</div><Button onClick={() => { onVerified({ method: 'gps', at: Date.now(), accuracy: 12 }); toast('GPS check complete', '12m accuracy · Simulated geofence verified. No live GPS used.'); }}>Continue to Clock-In <Icon name="arrow" /></Button><Button secondary onClick={() => setPhase('weak')}>Test indoor signal drop</Button></>}
    {phase === 'weak' && <><div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800"><strong>GPS signal weak indoors · ±85m</strong><br />Clock-in is blocked until a new fix or an approved supervisor override is recorded.</div><Button onClick={() => setPhase('checking')}>Retry GPS Check</Button><Button secondary onClick={() => setPhase('override')}>Request Supervisor GPS Override</Button></>}
    {phase === 'override' && <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (reason.trim().length < 10) return; onRequestOverride(reason.trim()); setPhase('requested'); toast('Supervisor GPS override requested', 'Saved locally as pending. No supervisor was contacted.'); }}><label className="grid gap-2 text-sm font-semibold">Why is an override needed?<textarea required minLength={10} maxLength={800} rows={3} value={reason} onChange={e => setReason(e.target.value)} className={field} placeholder="Example: Indoor signal unavailable at the approved care setting. Fictional details only." /></label><Button type="submit">Save Demo Override Request</Button><Button secondary onClick={() => setPhase('weak')}>Back</Button></form>}
    {phase === 'requested' && <><Badge kind="amber">Pending supervisor review · Local demo</Badge><p className="text-sm leading-6 text-slate-600">The clock-in has not started. A real override requires supervisor authorization; this prototype cannot request or grant it.</p><Button onClick={() => { onVerified({ method: 'override', at: Date.now(), accuracy: null }); toast('Demo GPS override approved', 'Training simulation only. No real supervisor approval or GPS lock.'); }}>Simulate Supervisor Approval & Continue</Button><Button secondary onClick={() => setPhase('checking')}>Retry GPS instead</Button></>}
    <p className="text-sm leading-6 text-slate-600">Training preview only · No device permission, LTSSMaryland submission, or real authorization is performed.</p>
  </div>;
}
function saveClinician(role: Role, store: Store) {
  if (liveWorkspaceActive()) return;
  try { localStorage.setItem(`orellis-mobile-${role}`, JSON.stringify(store)); } catch { /* Still broadcast updates within this preview. */ }
  window.dispatchEvent(new CustomEvent('orellis-care-update', { detail: { role, store } }));
}
const vitalFields: { key: keyof Omit<VitalReadings, 'at' | 'alertedAt'>; label: string; unit: string; low: number; high: number; min: number; max: number; step: string }[] = [
  { key: 'systolic', label: 'BP · Systolic', unit: 'mmHg', low: 90, high: 140, min: 40, max: 300, step: '1' },
  { key: 'diastolic', label: 'BP · Diastolic', unit: 'mmHg', low: 60, high: 90, min: 20, max: 200, step: '1' },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', low: 60, high: 100, min: 20, max: 250, step: '1' },
  { key: 'temp', label: 'Temperature', unit: '°F', low: 97, high: 100.4, min: 85, max: 110, step: '.1' },
  { key: 'spo2', label: 'SpO₂', unit: '%', low: 95, high: 100, min: 30, max: 100, step: '1' },
  { key: 'pain', label: 'Pain', unit: '0–10', low: 0, high: 3, min: 0, max: 10, step: '1' },
];
function flaggedVitals(v: VitalReadings) { return vitalFields.filter(f => v[f.key] < f.low || v[f.key] > f.high); }
function VitalsDrawer({ visit, live, recipientName, onSave }: { visit: Visit; live:boolean; recipientName:string; onSave: (v: VitalReadings, alert: boolean) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(vitalFields.map(f => [f.key, visit.vitals ? String(visit.vitals[f.key]) : ''])));
  const flags = vitalFields.filter(f => draft[f.key] !== '' && (Number(draft[f.key]) < f.low || Number(draft[f.key]) > f.high));
  return <form className="space-y-4" onSubmit={e => {
    e.preventDefault();
    const alert = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'alert';
    const readings = { ...Object.fromEntries(vitalFields.map(f => [f.key, Number(draft[f.key])])), at: new Date().toISOString() } as VitalReadings;
    onSave(readings, alert);
  }}>
    <Badge kind="gold">{live?`${recipientName} · Visit documentation`:'Arthur Vance · COMAR 10.07.05 demo'}</Badge>
    <p className="text-sm leading-6 text-slate-600">{live?'Record measured values according to the authorized care plan. Reference ranges are not diagnostic; follow agency escalation instructions and call 911 for an emergency.':'Enter fictional readings only. These illustrative adult ranges are not diagnostic; follow the individualized care plan and RN instructions.'}</p>
    <div className="grid grid-cols-2 gap-3">{vitalFields.map(f => {
      const flagged = flags.some(x => x.key === f.key);
      return <label key={f.key} className="grid content-start gap-2 text-sm font-semibold">{f.label}
        <span className="text-xs font-normal text-slate-600">{f.unit} · {live?'Review range':'Demo range'} {f.low}–{f.high}</span>
        <input aria-invalid={flagged} aria-describedby={`range-${f.key}`} required disabled={Boolean(visit.end)} type="number" inputMode={f.step === '.1' ? 'decimal' : 'numeric'} min={f.min} max={f.max} step={f.step} value={draft[f.key]} onChange={e => setDraft(s => ({ ...s, [f.key]: e.target.value }))} className={`${field} ${flagged ? '!border-[#B91C1C] !text-[#B91C1C]' : ''}`} />
        <span id={`range-${f.key}`} className={`text-xs font-normal ${flagged ? 'text-[#B91C1C]' : 'text-slate-600'}`}>{flagged ? live?'Outside review range · supervisor review required':'Outside demo range · RN review' : 'Enter measured value'}</span>
      </label>;
    })}</div>
    {flags.length > 0 && <p role="status" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-[#B91C1C]">{flags.length} reading{flags.length === 1 ? '' : 's'} flagged for supervising RN review. This app does not monitor emergencies. For immediate danger, call 911.</p>}
    {!visit.end && <><Button type="submit">Save vital signs <Icon name="check" /></Button>{flags.length > 0 && <button name="alert" type="submit" className={`min-h-12 w-full rounded-xl bg-[#B91C1C] p-3 text-sm font-semibold text-white ${focus}`}>{live?'Flag for supervisor review':'Alert Supervising RN Grace Adeyemi'}</button>}</>}
    <p className="text-sm leading-6 text-slate-600">{live?'The review flag is stored with the visit. It does not contact an RN or emergency services; follow the agency escalation protocol separately.':'Alerts are saved locally as a simulation. No RN is contacted.'}</p>
  </form>;
}
function auditRecords(role: Role) {
  const base = new Date();
  return [
    { label: role === 'rn' ? 'Maryland RN License' : 'Maryland CNA Certification', value: role === 'rn' ? 'MD RN-DEMO-1086' : 'MD CNA-DEMO-1042', detail: `Active sample · Expires ${dateKey(shiftedDate(base, 365))}`, status: 'Active · Demo' },
    { label: 'CJIS Background Clearance', value: `Cleared ${dateKey(shiftedDate(base, -140))}`, detail: 'Illustrative clearance only', status: 'Cleared · Demo' },
    { label: 'TB / QuantiFERON', value: `Negative ${dateKey(shiftedDate(base, -337))}`, detail: `Renewal due ${dateKey(shiftedDate(base, 28))}`, status: 'Due in 28 days' },
    { label: 'AHA BLS / CPR', value: `Issued ${dateKey(shiftedDate(base, -180))}`, detail: `Expires ${dateKey(shiftedDate(base, 550))}`, status: 'Active · Demo' },
    { label: 'RN Clinical Skills Checklist', value: `Signed ${dateKey(shiftedDate(base, -90))}`, detail: 'Grace Adeyemi, BSN, RN · Sample sign-off', status: 'On file · Demo' },
  ];
}
async function makeAuditPdf(role: Role, renewals: Record<string, string>) {
  const { jsPDF } = await import('jspdf');
  const p = people[role], pdf = new jsPDF();
  await addOrellisDocumentHeader(pdf);
  pdf.setTextColor('#0A2240'); pdf.setFontSize(11);
  const lines = ['DEMO COMPLIANCE PACKET - NOT VALID FOR FACILITY ACCESS', '', `${p.name}, ${p.role} | ${p.id}`, 'COMAR 10.07.03 | Chesapeake Ridge Rehab & Nursing', `Prepared: ${new Date().toLocaleString()}`, '', ...auditRecords(role).flatMap((r, i) => [r.label, r.value, r.detail, renewals[credentialNames[i]] ? 'Renewal pending demo review' : r.status, '']), 'Credentials are fictional. No primary-source verification performed.', 'No employee information has been emailed or transmitted.'];
  pdf.text(lines, 20, 54, { lineHeightFactor: 1.5 });
  return new File([pdf.output('blob')], `Orellis-${p.id}-COMAR-DEMO.pdf`, { type: 'application/pdf' });
}
function downloadPdf(file: File) { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function elapsedLabel(ms: number) { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
type SupportRole = Role | 'family' | 'facility' | 'admin';
type NotificationKind = 'arrival' | 'rn-visit' | 'shift' | 'pay';
type NotificationCategory = 'GENERAL'|'ACCOUNT'|'SCHEDULE'|'CARE'|'CREDENTIAL'|'PAYROLL'|'OPERATIONS';
type NotificationPreference = { category: NotificationCategory;in_app_enabled:boolean;sound_enabled:boolean };
type LiveNotification = { id: string; kind: string; title: string; scheduled_for: string; read: boolean; action_path: string;stream:'WORKSPACE'|'GENERAL';category:NotificationCategory;context_type:string|null };
type SupportRecord = { id: string; at: string; kind: string; fields: Record<string, string> };
function notificationItems(role: SupportRole) {
  if(role==='family')return [
    { id: 'family-arrival', kind: 'arrival' as NotificationKind, title: "Amara Okafor, CNA arrived at Arthur Vance's residence (8:02 AM — GPS Verified)", time: 'Today · 8:02 AM', action: 'View care log', icon: 'pin',stream:'WORKSPACE' as const,category:'CARE' as NotificationCategory },
    { id: 'family-rn-visit', kind: 'rn-visit' as NotificationKind, title: 'Supervising RN Grace Adeyemi scheduled 45-day home visit for Dec 12', time: 'Care coordination · Scheduled', action: 'View care schedule', icon: 'Shifts',stream:'WORKSPACE' as const,category:'CARE' as NotificationCategory },
  ];
  if(role==='facility')return [{id:'facility-clock-in',kind:'arrival' as NotificationKind,title:'A scheduled clinician clock-in was recorded.',time:'Today · Sample activity',action:'View shift status',icon:'pin',stream:'WORKSPACE' as const,category:'SCHEDULE' as NotificationCategory}];
  if(role==='admin')return [{id:'admin-uncovered',kind:'shift' as NotificationKind,title:'An upcoming shift needs coverage.',time:'Today · Sample activity',action:'Open operations',icon:'alert',stream:'WORKSPACE' as const,category:'OPERATIONS' as NotificationCategory}];
  return [
    { id: `${role}-bonus`, kind: 'shift' as NotificationKind, title: 'Urgent Bonus Shift Posted: Chesapeake Ridge Rehab (Annapolis) — 3:00 PM–11:30 PM (+$4/hr)', time: 'Dispatch · Bonus opportunity', action: 'Explore open shifts', icon: 'bolt',stream:'WORKSPACE' as const,category:'SCHEDULE' as NotificationCategory },
    { id: `${role}-pay`, kind: 'pay' as NotificationKind, title: 'Friday Direct Deposit Statement Ready', time: 'Payroll · Statement available', action: 'View pay summary', icon: 'file',stream:'WORKSPACE' as const,category:'PAYROLL' as NotificationCategory },
  ];
}
function UrgentSupport({ audience, name, onComplete }: { audience: SupportRole; name: string; onComplete?: (title: string, detail: string) => void }) {
  const live = useBackend().mode === 'live';
  const [mode, setMode] = useState<'menu' | 'incident' | 'coverage' | 'saved' | 'history'>('menu');
  const [records, setRecords] = useState<SupportRecord[]>(() => read(`orellis-support-${audience}`, []));
  const [receipt, setReceipt] = useState<SupportRecord | null>(null);
  const [error, setError] = useState('');
  const stamp = new Date();
  const localTime = `${dateKey(stamp)}T${String(stamp.getHours()).padStart(2, '0')}:${String(stamp.getMinutes()).padStart(2, '0')}`;
  useEffect(() => { persist(`orellis-support-${audience}`, records); }, [records, audience]);
  useEffect(() => { const update = (event: Event) => { const { key, value } = (event as CustomEvent).detail; if (key === `orellis-support-${audience}`) setRecords(value); }; window.addEventListener('orellis-workspace-update', update); return () => window.removeEventListener('orellis-workspace-update', update); }, [audience]);
  function save(kind: string, fields: Record<string, string>) {
    const item = { id: `OCP-${Date.now().toString(36).toUpperCase()}`, at: new Date().toISOString(), kind, fields };
    setRecords(prev => [item, ...prev]); setReceipt(item); setError('');
    if (onComplete) {
      onComplete(
        kind === 'Coordinator call preview' ? 'Call preview recorded' : `${kind} saved`,
        kind === 'Coordinator call preview' ? 'No call was placed. Use verified Orellis contact details for real assistance.' : 'Saved locally as a demo. No RN, coordinator, facility, or dispatch service was notified.',
      );
      return;
    }
    setMode('saved');
  }
  if (live) return <section className="space-y-4"><div role="status" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900"><strong>Medical emergency? Call 911.</strong><p>This app does not automatically contact emergency services.</p><a href="tel:911" className={`mt-3 inline-flex min-h-11 items-center gap-2 font-semibold underline ${focus}`}><Icon name="phone" />Call 911</a></div><AgencyDispatchContact /></section>;
  return <div className="space-y-5">
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800"><strong>Medical emergency? Call 911.</strong><br />This prototype is not monitored and cannot contact emergency services or dispatch.</div>
    <div className="flex items-center justify-between gap-2"><Badge kind="gold">Bowie HQ · 24/7 support</Badge><span className="text-sm text-slate-600">{name}</span></div>
    {mode === 'menu' && <>
      <h3 className="font-serif text-xl font-medium">You don’t have to handle it alone.</h3>
      <Button onClick={() => save('Coordinator call preview', { request: 'One-tap Bowie on-call coordinator call preview', routing: 'Not connected — no call placed' })}><Icon name="phone" />Call Bowie 24/7 On-Call Coordinator</Button>
      <p className="text-sm leading-6 text-slate-600">Demo call preview only. No verified Orellis phone number is configured. Use the agency’s verified contact details for real assistance.</p>
      <button onClick={() => { setMode(audience === 'family' ? 'coverage' : 'incident'); setError(''); }} className={`flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-[#ddc78b] bg-[#fcf9ef] p-4 text-left text-sm font-semibold ${focus}`}><Icon name={audience === 'family' ? 'Shifts' : 'alert'} /><span className="flex-1">{audience === 'family' ? 'Request Immediate Shift Coverage' : 'Report Fall / Clinical Change in Condition'}</span><Icon name="chevron" /></button>
      <Button secondary onClick={() => setMode('history')}>Local support history ({records.length}) <Icon name="file" /></Button>
    </>}
    {(mode === 'incident' || mode === 'coverage') && <form className="space-y-4" onSubmit={e => {
      e.preventDefault(); const values = Object.fromEntries(Array.from(new FormData(e.currentTarget).entries()).map(([key, value]) => [key, String(value).trim()]));
      if (!values.details || values.details.length < 10) { setError('Please add at least 10 characters of fictional details.'); return; }
      save(mode === 'incident' ? 'Incident report' : 'Immediate coverage request', values);
    }}>
      <h3 className="font-serif text-xl font-medium">{mode === 'incident' ? 'Report a fall or change in condition.' : 'Keep Arthur’s care covered.'}</h3>
      <p className="text-sm leading-6 text-slate-600">Routed to Bowie HQ in this preview. Use fictional details only; no report or request is sent.</p>
      {mode === 'incident' ? <>
        <label className="grid gap-2 text-sm font-semibold">Incident type<select name="category" required className={field}><option>Fall</option><option>Clinical Change in Condition</option><option>Other Care Concern</option></select></label>
        <label className="grid gap-2 text-sm font-semibold">When did it happen?<input name="occurred" required type="datetime-local" defaultValue={localTime} max={localTime} className={field} /></label>
        <label className="grid gap-2 text-sm font-semibold">Care setting<input name="location" required defaultValue={audience === 'cna' ? 'Arthur Vance residence · Bowie, MD' : 'Chesapeake Ridge Rehab · Annapolis, MD'} className={field} /></label>
        <label className="grid gap-2 text-sm font-semibold">Action already taken outside this app<select name="action" required className={field}><option value="">Select an action…</option><option>On-call RN contacted separately</option><option>Facility supervisor contacted separately</option><option>Emergency services contacted separately</option><option>Seeking guidance via verified agency contact</option></select></label>
      </> : <>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6"><strong>Arthur Vance</strong><br />Responsible Party: Eleanor Vance<br />Bowie, MD · In-home personal care</div>
        <label className="grid gap-2 text-sm font-semibold">Coverage needed<select required name="urgency" className={field}><option>As soon as possible</option><option>Later today</option><option>Tomorrow</option></select></label>
        <label className="grid gap-2 text-sm font-semibold">Reason<select name="reason" required className={field}><option>Caregiver unavailable / call-out</option><option>Caregiver running late</option><option>Unexpected family care gap</option><option>Additional respite support</option></select></label>
        <label className="grid gap-2 text-sm font-semibold">Estimated hours<input name="hours" required type="number" min={4} max={24} step={1} defaultValue={4} className={field} /></label>
        <p className="text-sm text-slate-600">Four-hour minimum. Availability and pricing require coordinator confirmation.</p>
      </>}
      <label className="grid gap-2 text-sm font-semibold">{mode === 'incident' ? 'Brief incident summary' : 'How can the coordinator help?'}<textarea name="details" required minLength={10} maxLength={1600} rows={4} className={field} placeholder="Fictional demo details only. Do not enter health or private information." /></label>
      <label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" />I understand no one will be notified. Real urgent needs require a call using verified contact details.</label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button type="submit">{mode === 'incident' ? 'Save Demo Incident Report' : 'Save Demo Coverage Request'}<Icon name="arrow" /></Button><Button secondary onClick={() => setMode('menu')}>Back to support</Button>
    </form>}
    {mode === 'saved' && receipt && <section role="status" className="space-y-4"><Icon name="check" className="!h-10 !w-10 text-emerald-700" /><h3 className="font-serif text-xl">{receipt.kind === 'Coordinator call preview' ? 'Call preview recorded. No call placed.' : 'Saved locally. Not sent to dispatch.'}</h3><p className="text-sm font-semibold">{receipt.kind} · {receipt.id}</p><p className="text-sm text-slate-600">{new Date(receipt.at).toLocaleString()}</p><p className="text-sm leading-6 text-slate-600">{receipt.kind === 'Coordinator call preview' ? 'Phone routing is not connected. Use Orellis contact details in your care or employment agreement for a real call.' : 'This is a demo receipt, not an incident acknowledgment or coverage confirmation. No RN, coordinator, or facility has been notified.'}</p><Button onClick={() => setMode('history')}>View local support history</Button><Button secondary onClick={() => setMode('menu')}>Back to support</Button></section>}
    {mode === 'history' && <section className="space-y-4"><h3 className="font-serif text-xl">Your local support history</h3>{records.length === 0 ? <p className="text-sm text-slate-600">No demo support requests yet.</p> : records.slice(0, 6).map(r => <article key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-4"><p className="text-sm font-semibold">{r.kind}</p><Badge kind="amber">Local only · Not sent</Badge><p className="text-sm text-slate-600">{r.id}<br />{new Date(r.at).toLocaleString()}</p>{r.fields.category && <p className="text-sm">{r.fields.category}</p>}{r.fields.details && <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{r.fields.details}</p>}</article>)}{records.length > 6 && <p className="text-sm text-slate-600">Showing the six most recent local entries.</p>}<Button secondary onClick={() => setMode('menu')}>Back to support</Button></section>}
  </div>;
}
const notificationCategoryLabels:Record<NotificationCategory,string>={
  GENERAL:'General updates',ACCOUNT:'Account & security',SCHEDULE:'Schedule & shifts',CARE:'Care coordination',
  CREDENTIAL:'Credentials',PAYROLL:'Pay & timecards',OPERATIONS:'Agency operations',
};
function NotificationTonePicker({label,value,shift=false,disabled,onChange,onPreview}:{label:string;value:SoundChoice;shift?:boolean;disabled:boolean;onChange:(value:SoundChoice)=>void;onPreview:(tone:NotificationTone)=>void}){
  const selected=value==='DEFAULT'?(shift?'SIGNATURE':'CLASSIC'):value;
  return <div className="flex flex-wrap items-end gap-2">
    <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-semibold">{label}
      <select value={shift?value:selected} disabled={disabled} onChange={event=>onChange(event.target.value as SoundChoice)} className={`${listControl} w-full`}>
        {shift&&<><option value="DEFAULT">Follow schedule · Orellis Signature</option><option value="OFF">Silent</option></>}
        {notificationTones.map(tone=><option key={tone.id} value={tone.id}>{tone.label}</option>)}
      </select>
    </label>
    <button type="button" disabled={selected==='OFF'} aria-label={`Preview ${label.toLowerCase()}`} className={`${listControl} font-semibold enabled:hover:bg-slate-50`} onClick={()=>{if(selected!=='OFF')onPreview(selected);}}>Preview</button>
  </div>;
}
function NotificationCenter({name,badge,audience,viewKey,activeContext,onBeforeOpen,onNotificationAction}:{name:string;badge:string;audience:SupportRole;viewKey:string;activeContext?:string;onBeforeOpen?:()=>void;onNotificationAction:(kind:string)=>void}){
  const [open, setOpen] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [readMap, setReadMap] = useState<Record<string, string[]>>(() => read('orellis-notification-read', {}));
  const [dismissedMap, setDismissedMap] = useState<Record<string, string[]>>(() => read('orellis-notification-dismissed', {}));
  const cloud=useBackend(),live=cloud.mode === 'live';
  const [liveItems,setLiveItems]=useState<LiveNotification[]>([]);
  const [preferences,setPreferences]=useState<NotificationPreference[]>([]);
  const [stream,setStream]=useState<'WORKSPACE'|'GENERAL'>('WORKSPACE');
  const [settings,setSettings]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [generalTitle,setGeneralTitle]=useState('');
  const [soundChoices,setSoundChoices]=useState<SoundChoices>({});
  const [soundSetup,setSoundSetup]=useState(false),[audioReady,setAudioReady]=useState(false);
  const [confirmClear,setConfirmClear]=useState(false),[clearing,setClearing]=useState(false);
  const clearInFlight=useRef(false);
  const clearButton=useRef<HTMLButtonElement>(null),cancelClearButton=useRef<HTMLButtonElement>(null);
  const clearDetailsId=useId();
  const reloadInbox=useRef<(() => Promise<void>) | null>(null);
  const profileId=cloud.profile?.id;
  const currentProfile=useRef(profileId);
  currentProfile.current=profileId;
  const soundRevision=useRef(0);
  const muteNextNotificationPoll=useRef(false);
  const hasShiftTone=audience==='rn'||audience==='cna';
  const demoItems=notificationItems(audience),readIds=readMap[audience]||[];
  const dismissedIds=dismissedMap[audience]||[];
  const items=live?liveItems.map(item=>({id:item.id,kind:item.kind,title:item.title,time:new Date(item.scheduled_for).toLocaleString(),action:item.action_path==='/admin'?'Open administration':'Open secure workspace',icon:item.kind==='CREDENTIAL'?'Credentials':item.kind==='RN_VISIT'?'Shifts':item.kind.includes('CLOCK_IN')?'pin':item.kind.includes('CLOCK_OUT')?'check':item.kind.includes('CALLOUT')||item.kind==='UNCOVERED_SHIFT'?'alert':item.kind==='NEW_SHIFT'?'bolt':item.stream==='GENERAL'?'Home':'bell',read:item.read,stream:item.stream,category:item.category})):demoItems.filter(item=>!dismissedIds.includes(item.id)).map(item=>({...item,read:readIds.includes(item.id)}));
  const unread=items.filter(item=>!item.read).length;
  const visibleItems=items.filter(item=>item.stream===stream&&(!onlyUnread||!item.read));
  const streamUnread=(target:'WORKSPACE'|'GENERAL')=>items.filter(item=>item.stream===target&&!item.read).length;
  useEffect(() => { setOpen(false); setOnlyUnread(false);setSettings(false);setConfirmClear(false); }, [viewKey, audience,activeContext,profileId]);
  useEffect(() => { persist('orellis-notification-read', readMap); }, [readMap]);
  useEffect(() => { if(!live)persist('orellis-notification-dismissed',dismissedMap); }, [dismissedMap,live]);
  useEffect(() => { if(confirmClear)cancelClearButton.current?.focus(); }, [confirmClear]);
  useEffect(() => { const update = (event: Event) => { const { key, value } = (event as CustomEvent).detail; if (key === 'orellis-notification-read') setReadMap(value); }; window.addEventListener('orellis-workspace-update', update); return () => window.removeEventListener('orellis-workspace-update', update); }, []);
  useEffect(()=>{
    if(!live||!cloud.profile)return;
    let active=true,sequence=0;
    const trackSound=createNotificationSoundTracker();
    const load=async()=>{
      const request=++sequence, revision=soundRevision.current;
      const [result, sounds]=await Promise.all([
        supabase.rpc('orellis_notification_workspace',{active_context:activeContext||null}),
        supabase.rpc('orellis_notification_sound_settings'),
      ]);
      if(!active||request!==sequence||revision!==soundRevision.current||result.error)return;
      const notifications:LiveNotification[]=result.data.notifications||[];
      const prefs:NotificationPreference[]=result.data.preferences||[];
      const tones:SoundChoices=sounds.error?{}:sounds.data||{};
      setLiveItems(notifications);setPreferences(prefs);setSoundChoices(tones);setSoundSetup(!sounds.error);
      const tone=trackSound(notifications,prefs,tones);
      const quiet= muteNextNotificationPoll.current || (sounds.error && sounds.error.code!=='PGRST202');
      muteNextNotificationPoll.current=false;
      if(tone&&!quiet&&!document.hidden)playNotificationTone(tone);
    };
    reloadInbox.current=load;
    void load();
    const channel=supabase.channel(`orellis-notifications-${cloud.profile.id}`).on('postgres_changes',{event:'*',schema:'public',table:'orellis_notifications',filter:`profile_id=eq.${cloud.profile.id}`},payload=>{if(payload.eventType==='UPDATE'&&payload.new.dismissed_at)muteNextNotificationPoll.current=true;void load();}).subscribe();
    const visible=()=>{if(!document.hidden)void load();};document.addEventListener('visibilitychange',visible);
    const timer=window.setInterval(visible,60000);
    return()=>{active=false;reloadInbox.current=null;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);void supabase.removeChannel(channel);};
  },[live,cloud.profile?.id,activeContext]);
  const enabledAudio=live&&(preferences.some(preference=>preference.sound_enabled)
    || (hasShiftTone&&soundChoices.NEW_SHIFT&&soundChoices.NEW_SHIFT!=='OFF'&&soundChoices.NEW_SHIFT!=='DEFAULT'));
  useEffect(()=>{
    if(!enabledAudio)return;
    let active=true;
    const activate=()=>{void unlockNotificationAudio().then(ready=>{if(active&&ready)setAudioReady(true);});};
    document.addEventListener('click',activate);
    document.addEventListener('keydown',activate);
    return()=>{active=false;document.removeEventListener('click',activate);document.removeEventListener('keydown',activate);};
  },[enabledAudio]);
  async function previewTone(tone:NotificationTone){
    setError('');setNotice('');
    const ready=await unlockNotificationAudio();
    setAudioReady(ready);
    if(!ready||!playNotificationTone(tone,true))setError('This browser could not play audio. Check your device volume and tap Preview again.');
  }
  async function saveTone(eventKey:string,tone:SoundChoice){
    if(busy)return;
    if(!live){setSoundChoices(choices=>({...choices,[eventKey]:tone}));setNotice('Preview choice updated for this demo session.');return;}
    soundRevision.current++;
    if(tone!=='OFF')void unlockNotificationAudio().then(setAudioReady);
    setBusy(true);setError('');setNotice('');
    const result=await supabase.rpc('orellis_notification_sound_settings',{sound_event:eventKey,selected_tone:tone});
    soundRevision.current++;
    if(result.error)setError(result.error.code==='PGRST202'?'Sound choices are not set up yet. Ask your administrator to apply the notification sound update.':'That sound choice could not be saved.');
    else{setSoundChoices(result.data||{});setSoundSetup(true);setNotice('Notification sound saved to your account.');}
    setBusy(false);
  }
  async function savePreference(preference:NotificationPreference,changes:Partial<NotificationPreference>){
    const next={...preference,...changes};soundRevision.current++;setBusy(true);setError('');setNotice('');
    if(changes.sound_enabled)void unlockNotificationAudio().then(setAudioReady);
    const result=await supabase.rpc('orellis_save_notification_preference',{notification_category:next.category,show_in_app:next.in_app_enabled,play_sound:next.sound_enabled});
    soundRevision.current++;
    if(result.error)setError('That notification preference could not be saved.');else{if(changes.in_app_enabled!==undefined)muteNextNotificationPoll.current=true;setPreferences(current=>current.map(item=>item.category===next.category?next:item));setNotice(`${notificationCategoryLabels[next.category]} settings saved.`);}
    setBusy(false);
  }
  async function publishGeneralUpdate(){
    if(!generalTitle.trim())return;setBusy(true);setError('');setNotice('');
    const result=await supabase.rpc('orellis_publish_general_update',{update_title:generalTitle.trim()});
    if(result.error)setError('The central update was not published. Complete recent MFA and use general, non-private wording.');else{setGeneralTitle('');setNotice('The general update was published to active accounts.');setStream('GENERAL');setSettings(false);}
    setBusy(false);
  }
  async function markRead(id: string) {
    if(!live){setReadMap(s=>({...s,[audience]:Array.from(new Set([...(s[audience]||[]),id]))}));return;}
    const result=await supabase.rpc('orellis_mark_notifications_read',{targets:[id]});
    if(!result.error)setLiveItems(items=>items.map(item=>item.id===id?{...item,read:true}:item));
  }
  async function markAllRead(){
    const ids=items.filter(item=>item.stream===stream&&!item.read).map(item=>item.id);if(!ids.length)return;
    if(!live){setReadMap(s=>({...s,[audience]:Array.from(new Set([...(s[audience]||[]),...ids]))}));return;}
    const result=await supabase.rpc('orellis_mark_notifications_read',{targets:ids});
    if(!result.error)setLiveItems(items=>items.map(item=>ids.includes(item.id)?{...item,read:true}:item));
  }
  function closeClearConfirmation(){
    setConfirmClear(false);
    clearButton.current?.focus();
  }
  async function clearReadNotifications(){
    if(clearInFlight.current||(live&&!profileId))return;
    const readHere=new Set(items.filter(item=>item.read).map(item=>item.id));
    setError('');setNotice('');
    if(!live){
      setDismissedMap(current=>({...current,[audience]:[...new Set([...(current[audience]||[]),...readHere])]}));
      setNotice(readHere.size?'Read demo notifications cleared in this browser. Unread notifications were kept.':'No read notifications to clear.');
      closeClearConfirmation();
      return;
    }
    clearInFlight.current=true;
    setClearing(true);
    try {
      const result=await supabase.rpc('orellis_clear_read_notifications');
      if(currentProfile.current!==profileId)return;
      if(result.error){
        setError(result.error.code==='PGRST202'?'Clearing read notifications is not enabled yet. Ask your administrator to apply the Clear read notifications SQL update.':'Could not clear read notifications. Please try again.');
        return;
      }
      soundRevision.current++;
      if(result.data>0){
        muteNextNotificationPoll.current=true;
        setLiveItems(current=>current.filter(item=>!readHere.has(item.id)));
      }
      void reloadInbox.current?.();
      const count=Number(result.data)||0;
      setNotice(count ? `${count} read ${count===1?'notification':'notifications'} cleared. Unread notifications were kept.` : 'No read notifications to clear.');
    } catch {
      if(currentProfile.current===profileId)setError('Could not confirm that read notifications were cleared. Reopen notifications to check, or try again.');
    } finally {
      clearInFlight.current=false;
      setClearing(false);
      closeClearConfirmation();
    }
  }
  return <><button onClick={() => {onBeforeOpen?.();setOpen(!open);}} aria-label={`Notification center, ${unread} unread`} aria-expanded={open} className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${focus}`}><Icon name="bell" />{unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-xs font-bold leading-4 text-navy">{unread}</span>}</button>
    {open && <Sheet title="Your notifications" close={() => {setConfirmClear(false);setOpen(false);}}><div className="space-y-4"><div><p className="text-sm font-semibold">{name} · {badge}</p><p className="mt-2 text-sm leading-6 text-slate-600">{live ? 'Operational notices stay in the related account and dashboard. Agency and app announcements remain in the central General updates stream.' : 'Representative demo notifications, not live care, dispatch, or payroll alerts.'}</p></div>
      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Notification streams">{([['WORKSPACE','This dashboard'],['GENERAL','General updates']] as const).map(([value,label])=><button key={value} role="tab" aria-selected={stream===value} onClick={()=>{setStream(value);setSettings(false);}} className={`min-h-12 rounded-xl border px-3 text-sm font-semibold ${focus} ${stream===value?'border-navy bg-navy text-white':'border-slate-200 bg-white'}`}>{label}{streamUnread(value)>0?` (${streamUnread(value)})`:''}</button>)}</div>
      <button onClick={()=>{setConfirmClear(false);setSettings(value=>!value);}} aria-expanded={settings} className={`flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-4 text-sm font-semibold ${focus}`}>Notification settings<Icon name="chevron" className="!h-4 !w-4"/></button>
      {settings&&<section className="space-y-3 rounded-2xl bg-slate-50 p-4"><div><h3 className="text-base font-semibold">Notification sounds</h3><p className="mt-1 text-sm leading-6 text-slate-600">Choose a sound for each notification category. Sound plays only while Orellis is open and visible, after you interact with the app. Email preferences are separate.</p>{!audioReady&&<p className="mt-2 text-sm text-slate-700">Tap Preview to hear a sound and enable audio for this session.</p>}</div>
        {live&&hasShiftTone&&<NativeNotificationSetup />}
        {live&&!soundSetup&&<p className="text-sm text-slate-700">Sound choices can be previewed. Saving custom sounds requires the notification sound update.</p>}
        {!live&&<p className="text-sm text-slate-700">Demo settings preview sounds only. This does not change an account or deliver live alerts.</p>}
        {hasShiftTone&&<div className="space-y-3 rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-3"><div><p className="text-sm font-semibold">New available shifts</p><p className="mt-1 text-sm leading-6 text-slate-700">New openings use the Orellis Signature chime when schedule sounds are on. Select a specific sound to alert separately, or choose Silent. Schedule notices must still be visible for the alert to arrive.</p></div><NotificationTonePicker label="Available shift sound" value={soundChoices.NEW_SHIFT||'DEFAULT'} shift disabled={busy||(live&&!soundSetup)} onChange={value=>void saveTone('NEW_SHIFT',value)} onPreview={tone=>void previewTone(tone)}/></div>}
        {!live&&[...new Set(demoItems.map(item=>item.category))].map(category=><NotificationTonePicker key={category} label={`${notificationCategoryLabels[category]} sound`} value={soundChoices[category]||'DEFAULT'} disabled={false} onChange={value=>void saveTone(category,value)} onPreview={tone=>void previewTone(tone)}/>)}
        {preferences.map(preference=><div key={preference.category} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"><p className="text-sm font-semibold">{notificationCategoryLabels[preference.category]}</p><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" disabled={busy||preference.category==='GENERAL'} checked={preference.in_app_enabled} onChange={event=>void savePreference(preference,{in_app_enabled:event.target.checked})} className="h-5 w-5 accent-navy"/><span>Show in notification center</span></label><label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" disabled={busy} checked={preference.sound_enabled} onChange={event=>void savePreference(preference,{sound_enabled:event.target.checked})} className="h-5 w-5 accent-navy"/><span>Play a sound for new notices</span></label><NotificationTonePicker label={`${notificationCategoryLabels[preference.category]} sound`} value={soundChoices[preference.category]||'DEFAULT'} disabled={busy||!soundSetup} onChange={value=>void saveTone(preference.category,value)} onPreview={tone=>void previewTone(tone)}/></div>)}
        {live&&audience==='admin'&&<div className="space-y-3 border-t border-slate-200 pt-4"><h3 className="text-sm font-semibold">Publish a central update</h3><p className="text-sm leading-6 text-slate-600">Send one general app or agency message to active accounts. Never include names, schedules, facility details, medical information, or other private data.</p><textarea value={generalTitle} onChange={event=>setGeneralTitle(event.target.value)} minLength={10} maxLength={180} rows={3} className={field} placeholder="Example: A new app update is available. Sign in to review what changed."/><Button disabled={busy||generalTitle.trim().length<10} onClick={()=>void publishGeneralUpdate()}>{busy?'Publishing…':'Publish general update'}</Button></div>}
      </section>}
      {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-900">{notice}</p>}
      {!settings&&<><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><button aria-pressed={onlyUnread} onClick={() => setOnlyUnread(!onlyUnread)} className={`min-h-12 rounded-lg border px-3 text-sm ${focus} ${onlyUnread ? 'border-navy bg-navy text-white' : 'border-slate-200'}`}>{onlyUnread ? 'Unread only' : 'All notifications'} ({streamUnread(stream)})</button><button disabled={clearing||!streamUnread(stream)} onClick={()=>{void markAllRead();}} className={`min-h-12 text-sm font-semibold underline decoration-gold underline-offset-4 disabled:text-slate-600 ${focus}`}>Mark all read</button><button type="button" ref={clearButton} aria-expanded={confirmClear} aria-controls={confirmClear?clearDetailsId:undefined} aria-disabled={clearing} className={`min-h-12 rounded-lg text-sm font-semibold text-red-800 underline underline-offset-4 ${focus}`} onClick={()=>{if(!clearInFlight.current)setConfirmClear(value=>!value);}}>{clearing?'Clearing…':'Clear all read'}</button></div>
      {confirmClear&&<div id={clearDetailsId} role="group" aria-label="Confirm clearing read notifications" className="space-y-3 rounded-xl border border-slate-300 bg-slate-50 p-4"><p className="text-sm leading-6 text-slate-700">{live?'Remove read notifications across this account, including all dashboards and General updates?':'Remove read notifications from both streams for this demo role in this browser?'} Unread notifications will stay.</p><div className="flex flex-wrap gap-2"><button type="button" ref={cancelClearButton} disabled={clearing} onClick={closeClearConfirmation} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}>Cancel</button><button type="button" disabled={clearing} onClick={()=>void clearReadNotifications()} className={`min-h-11 rounded-lg bg-red-800 px-4 text-sm font-semibold text-white ${focus}`}>Clear read notifications</button></div></div>}
      <PagedRecords key={`${stream}:${onlyUnread}`} items={visibleItems} label="notifications">{page => <div className="space-y-3">{page.map(item=>{
        const shiftAlert=item.kind==='NEW_SHIFT'||(hasShiftTone&&!live&&item.kind==='shift');
        return <article key={item.id} className={`rounded-2xl border p-4 ${shiftAlert?'border-[#ceae60] bg-[#fcf9ef]':item.read?'border-slate-200 bg-white':'border-[#dfcf9b] bg-[#fcf9ef]'}`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><span className={`rounded-lg p-2 ${shiftAlert?'bg-navy text-[#f7db8b]':'bg-white text-[#826214]'}`}><Icon name={item.icon}/></span><div className="flex flex-wrap gap-2"><Badge kind={shiftAlert?'gold':'green'}>{shiftAlert?'Available shift':notificationCategoryLabels[item.category]}</Badge><Badge kind={item.read?'green':'gold'}>{item.read?'Read':'New'}</Badge></div></div>
          <p className="text-sm font-semibold leading-6">{item.title}</p><p className="mt-2 text-sm text-slate-600">{item.time}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button onClick={()=>{void markRead(item.id);setOpen(false);onNotificationAction(item.kind);}} className={`flex min-h-12 items-center gap-2 rounded-lg text-sm font-semibold ${shiftAlert?'bg-navy px-4 text-white hover:bg-[#173b65]':''} ${focus}`}>{shiftAlert?'View available shifts':item.action}<Icon name="arrow" className="!h-4 !w-4"/></button>{!item.read&&<button onClick={()=>{void markRead(item.id);}} className={`min-h-12 text-sm underline ${focus}`}>Mark read</button>}</div>
        </article>;
      })}</div>}</PagedRecords>
      {!visibleItems.length?<p role="status" className="rounded-xl bg-slate-50 p-5 text-center text-sm">You’re all caught up in this stream.</p>:null}</>}
    </div></Sheet>}
  </>;
}
function RoleHeader({ name, badge, audience, viewKey, onSwitch, onDispatch, onDismissPanel, onNotificationAction }: { name: string; badge: string; audience: SupportRole; viewKey: string; onSwitch: () => void; onDispatch: () => void; onDismissPanel: () => void; onNotificationAction: (kind: string) => void }) {
  const live=useBackend().mode==='live';
  return <><header className="sticky top-0 z-40 flex h-14 min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
    <AnimatedBrandMark />
    <Avatar name={name} size="sm" />
    <div className="min-w-0 flex-1"><p className="truncate font-serif text-sm font-semibold leading-5" title={name}>{name}</p><span className="inline-block max-w-full truncate rounded bg-[#f8f1dd] px-2 py-0.5 text-xs leading-4 text-[#795b0c]">{badge}</span></div>
    <div className="flex shrink-0 items-center"><NotificationCenter name={name} badge={badge} audience={audience} viewKey={viewKey} onBeforeOpen={onDismissPanel} onNotificationAction={onNotificationAction}/><button onClick={onSwitch} aria-label={live ? `Sign out of ${name}'s account` : `Switch Role — sign out of ${name}'s demo`} className={`flex h-12 w-12 items-center justify-center rounded-lg text-center font-serif text-xs font-medium leading-4 ${focus}`}>{live ? <Icon name="lock" /> : <>Switch<br />Role</>}</button><button onClick={onDispatch} aria-label="Agency support and emergency guidance" className={`flex h-12 w-12 items-center justify-center rounded-full ${focus}`}><Icon name="phone" /></button></div>
  </header>
    <ToastCenter />
  </>;
}
const Icon = AppIcon;
function Logo({ size = 'regular' }: { size?: 'regular' | 'splash' | 'compact' }) {
  return <div className="relative mx-auto flex max-w-full shrink-0 justify-center bg-white"><AnimatedBrandMark size={size==='splash'?240:size==='compact'?80:176}/></div>;
}

function WelcomeExperience({ onContinue, startAtIntroduction = false }: { onContinue: () => void; startAtIntroduction?: boolean }) {
  const [introduction, setIntroduction] = useState(startAtIntroduction);
  const [leaving, setLeaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const previous = document.title;
    document.title = 'Welcome | Orellis Care Partners';
    return () => { document.title = previous; };
  }, []);
  useEffect(() => {
    if (introduction) { heading.current?.focus(); return; }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => {
      if (leaving || reduced) setIntroduction(true);
      else setLeaving(true);
    }, leaving ? 600 : 3500);
    return () => clearTimeout(timer);
  }, [introduction, leaving]);
  return <div className="flex min-h-dvh w-full flex-col bg-white font-sans text-navy">
    {!introduction ? <main className={`relative flex min-h-dvh flex-1 flex-col items-center justify-center px-6 py-20 ${leaving ? 'motion-safe:animate-[splash-exit_600ms_ease-out_both]' : ''}`}>
      <h1 className="sr-only">Welcome to Orellis Care Partners</h1>
      <div className="w-full max-w-[330px]"><Logo size="splash" /></div>
      <p className="mt-6 text-center text-sm font-semibold uppercase tracking-[.18em] text-[#795b0c]">Your calling. Connected.</p>
      <p className="mt-4 text-center text-sm text-slate-600">The introduction opens automatically.</p>
    </main> : <>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-[max(20px,env(safe-area-inset-top))] sm:px-8"><div><Logo size="compact" /></div><button type="button" onClick={onContinue} className={`min-h-12 rounded-xl px-4 text-sm font-semibold ${focus}`}>Skip to sign in →</button></header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-5 py-8 motion-safe:animate-[intro-enter_600ms_ease-out_both] sm:px-8 sm:py-12 lg:grid-cols-2 lg:gap-16">
        <div className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-[28px] bg-navy p-10 sm:min-h-80 lg:order-2 lg:min-h-[460px]">
          <svg viewBox="0 0 440 440" fill="none" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-[#43607b]"><circle cx="220" cy="220" r="120" stroke="currentColor" /><circle cx="220" cy="220" r="175" stroke="currentColor" /><circle cx="220" cy="220" r="225" stroke="currentColor" /><path d="M0 300C160 380 190 40 440 130" stroke="#C59B27" strokeWidth="2" /></svg>
          <span className="relative flex h-28 w-28 items-center justify-center rounded-3xl border border-[#8c7840] bg-[#173451] text-[#e4c66f]"><Icon name="heart" className="!h-14 !w-14" /></span>
          <p className="absolute inset-x-5 bottom-6 text-center text-sm font-semibold text-[#efd58d]">Better Care. Stronger Workforce. Healthier Communities.</p>
        </div>
        <div className="min-w-0 lg:order-1"><p className="text-sm font-semibold uppercase tracking-[.16em] text-[#795b0c]">Built for the people who care</p><h1 ref={heading} tabIndex={-1} className="mt-4 font-serif text-[clamp(2.5rem,5vw,4rem)] font-semibold leading-[1.12] tracking-tight outline-none">Your work matters.<br /><span className="text-[#795b0c]">So do you.</span></h1><p className="mt-5 max-w-xl text-base leading-8 text-slate-600">Meaningful shifts. Connected care. Everything you need to find your place in the Orellis network, in one place.</p>
          <div className="my-6 space-y-3">{[{icon:'heart',text:'A place for families and care professionals.'},{icon:'Home',text:'A connection for facility and agency partners.'},{icon:'Profile',text:'Your own login. Your assigned workspace.'}].map(item => <p key={item.text} className="flex items-center gap-3 text-sm leading-7 text-slate-600"><Icon name={item.icon} className="shrink-0 text-[#795b0c]" />{item.text}</p>)}</div>
          <button type="button" onClick={onContinue} className={`flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-navy px-6 py-3 text-base font-semibold text-white hover:bg-[#173b65] sm:w-auto ${focus}`}>Let’s get started<Icon name="arrow" /></button><p className="mt-4 text-sm leading-7 text-slate-600">Sign in or explore care and staffing agency demo accounts next.</p>
        </div>
      </main>
      <footer className="px-5 pb-[max(24px,env(safe-area-inset-bottom))] text-center text-sm text-slate-600">Serving communities across Maryland.</footer>
    </>}
  </div>;
}

type FamilyTab = 'Home' | 'Schedule' | 'Care Log' | 'Care Team' | 'Account';
type FamilyRequest = { id: number; kind: string; date: string; hours: string; note: string; created: string; careNeed?: string; route?: string };
type DemoRecipientProfileData = { preferredName: string; aboutMe: string; avatarUrl: string };
type FamilyData = { signatures: Record<string, { name: string; image: string; at: string }>; requests: FamilyRequest[]; autopay: boolean; recipientProfile?: DemoRecipientProfileData };
const demoProfileButton='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60';
const familyTabs: { label: FamilyTab; path: string; icon: string }[] = [
  { label: 'Home', path: 'home', icon: 'Home' }, { label: 'Schedule', path: 'schedule', icon: 'Shifts' },
  { label: 'Care Log', path: 'care-log', icon: 'file' }, { label: 'Care Team', path: 'care-team', icon: 'heart' },
  { label: 'Account', path: 'account', icon: 'Profile' },
];
const familyTeam = [
  { name: 'Amara Okafor', title: 'CNA / HHA', responsibility: 'Primary care professional', years: 7, specialty: 'Dementia & mobility care', photo: '', initials: 'AO', color: 'bg-navy' },
  { name: 'Marcus Thorne', title: 'GNA', responsibility: 'Backup float caregiver', years: 9, specialty: 'Fall prevention & personal care', photo: '', initials: 'MT', color: 'bg-[#987014]' },
  { name: 'Grace Adeyemi', title: 'BSN, RN', responsibility: 'Supervising registered nurse', years: 12, specialty: 'Care planning & RN delegation', photo: '', initials: 'GA', color: 'bg-emerald-800' },
  { name: 'Kadijat Sikiru', title: 'Administrator', responsibility: 'Agency administration', years: 14, specialty: 'Care quality & family advocacy', photo: '', initials: 'KS', color: 'bg-slate-700' },
];
const marylandTimeZone = 'America/New_York';
function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function marylandDateKey(date: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: marylandTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
function marylandCalendarDate(date: Date) {
  const [year, month, day] = marylandDateKey(date).split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}
function marylandTime(date: Date) {
  return date.toLocaleTimeString('en-US', { timeZone: marylandTimeZone, hour: 'numeric', minute: '2-digit' });
}
function useLiveClock(interval = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, interval);
    const visible = () => { if (!document.hidden) update(); };
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [interval]);
  return now;
}
function shiftedDate(base: Date, offset: number) { const d = new Date(base); d.setDate(d.getDate() + offset); return d; }
function friendlyDate(date: Date) { return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
function dateForShiftLabel(label: string) {
  const today = new Date();
  if (label === 'Today') return today;
  if (label === 'Tomorrow') return shiftedDate(today, 1);
  const weekday = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(label);
  if (weekday < 0) return today;
  const offset = (weekday - today.getDay() + 7) % 7 || 7;
  return shiftedDate(today, offset);
}
function FamilyImage({ src, name, initials, large = false }: { src: string; name: string; initials: string; large?: boolean }) {
  return <Avatar name={name || initials} src={src} size={large ? 'lg' : 'md'} />;
}
function CareRecipientPhoto({name,src='',large=false}:{name:string;src?:string;large?:boolean}){
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  const demo=src==='/images/demo-arthur.webp';
  return <span className={`flex shrink-0 items-center justify-center overflow-hidden bg-[#e7edf3] text-navy ${large?'h-14 w-14':'h-12 w-12'}`}>{src&&!failed?<img src={src} alt={demo?`Fictional AI-generated demo portrait of ${name}`:`${name}'s care-recipient profile`} title={demo?'Fictional demo portrait · Not an actual care recipient':undefined} className="h-full w-full object-cover" onError={()=>setFailed(true)}/>:<span className="flex flex-col items-center justify-center"><Icon name="user" className="!h-5 !w-5"/><span className="mt-0.5 text-[10px] font-bold">{name.split(/\s+/).slice(0,2).map(part=>part[0]).join('')}</span></span>}</span>;
}
function DemoClientProfile({value,onSave}:{value:DemoRecipientProfileData;onSave:(value:DemoRecipientProfileData)=>void}){
  const [draft,setDraft]=useState(value),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>setDraft(value),[value]);
  async function choose(file?:File){
    if(!file)return;setBusy(true);setError('');setNotice('');
    try{const blob=await photoBlob(file);const avatarUrl=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Unable to read this image.'));reader.onload=()=>resolve(String(reader.result));reader.readAsDataURL(blob);});setDraft(current=>({...current,avatarUrl}));}
    catch(cause){setError(cloudError(cause));}finally{setBusy(false);if(input.current)input.current.value='';}
  }
  return <section className="workspace-feature-card relative overflow-hidden rounded-[24px] bg-navy p-5 text-white shadow-lg shadow-navy/10" aria-label="Care recipient profile">
    <CardWatermark/><div className="relative z-10 space-y-4">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#e8cd7f]">Orellis care recipient</p><h3 className="mt-2 font-serif text-2xl font-semibold">A profile that feels like home.</h3><p className="mt-2 text-sm leading-6 text-slate-300">The responsible family member can maintain this familiar, non-clinical demo profile.</p></div><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#52647a] bg-[#173451] text-[#e8cd7f]"><Icon name="heart"/></span></div>
    <article className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white p-4 text-navy shadow-sm"><div className="shrink-0 overflow-hidden rounded-2xl border-2 border-[#d9bd68] bg-slate-100"><CareRecipientPhoto large name={draft.preferredName||'Arthur Vance'} src={draft.avatarUrl}/></div><div className="min-w-0"><p className="break-words font-serif text-xl font-semibold">{draft.preferredName||'Arthur Vance'}</p><p className="mt-1 text-sm text-slate-600">Arthur Vance</p>{draft.aboutMe&&!open&&<p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{draft.aboutMe}</p>}</div></article>
    {!open?<button type="button" className={`${demoProfileButton} !border-gold !bg-gold !text-navy`} onClick={()=>{setOpen(true);setNotice('');}}>Edit picture & information</button>:<form className="space-y-4 rounded-2xl bg-white p-4 text-navy" onSubmit={event=>{event.preventDefault();onSave(draft);setOpen(false);setNotice('Demo care-recipient profile saved in this browser.');}}>
      <label className="grid gap-2 text-sm font-semibold">Preferred name<input className={field} maxLength={100} value={draft.preferredName} onChange={event=>setDraft(current=>({...current,preferredName:event.target.value}))}/></label>
      <label className="grid gap-2 text-sm font-semibold">About me · optional<textarea className={field} rows={4} maxLength={1000} value={draft.aboutMe} onChange={event=>setDraft(current=>({...current,aboutMe:event.target.value}))}/><span className="font-normal leading-6 text-slate-600">Use fictional interests and routines only. Do not enter real medical or private information in the demo.</span></label>
      <input ref={input} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{void choose(event.target.files?.[0]);}}/>
      <div className="flex flex-wrap gap-2"><button type="button" className={demoProfileButton} disabled={busy} onClick={()=>input.current?.click()}>{busy?'Preparing picture…':draft.avatarUrl?'Change picture':'Add profile picture'}</button><button type="button" className={demoProfileButton} disabled={busy||!draft.avatarUrl} onClick={()=>setDraft(current=>({...current,avatarUrl:''}))}>Remove picture</button></div>
      <p className="text-sm leading-6 text-slate-600">JPG, PNG, or WebP up to 5 MB. Demo changes stay in this browser and are not uploaded.</p>
      <label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 accent-navy"/><span>I will use only fictional demo information and have permission to use this picture.</span></label>
      <div className="flex flex-wrap gap-2"><button className={`${demoProfileButton} !bg-navy !text-white`} disabled={busy} type="submit">Save demo profile</button><button className={demoProfileButton} disabled={busy} type="button" onClick={()=>{setDraft(value);setOpen(false);setError('');}}>Cancel</button></div>
    </form>}
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{notice}</p>}
    </div>
  </section>;
}
function FamilyCard({ title, children, dashboardHalf = false }: { title: string; children: React.ReactNode; dashboardHalf?: boolean }) {
  return <section className={`workspace-soft-card rounded-2xl border border-slate-200 bg-white p-4${dashboardHalf ? ' dashboard-half' : ''}`}><h2 className="mb-4 font-serif text-lg font-medium">{title}</h2>{children}</section>;
}
function DispatchNote({ caregiver, onSave }: { caregiver: string; onSave: (note: string) => void }) {
  const cloud=useBackend(),live = cloud.mode === 'live';
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <form className="space-y-3 rounded-2xl border border-[#e5d7ad] bg-[#fcf9ef] p-4" onSubmit={async e => { e.preventDefault(); if (busy) return; if (!note.trim()) { setError('Please write a note before continuing.'); return; } setBusy(true); try { await onSave(note.trim()); } catch (cause) { setError(cloudError(cause)); } finally { setBusy(false); } }}>
    <h3 className="font-serif text-base font-semibold">Send Secure Note via Orellis Dispatch</h3>
    <div className="flex items-start gap-2 text-sm leading-6"><Icon name="Credentials" className="mt-1 text-[#826214]" /><p>{live?cloud.profile?.full_name||'Family account':'Eleanor'} → Orellis care inbox · Regarding {caregiver}</p></div>
    <p className="text-sm leading-6 text-slate-600">All communication goes through the Orellis team. Personal phone numbers and home addresses are never shared.</p>
    <label className="grid gap-2 text-sm font-semibold">Your note to the care team<textarea required rows={3} maxLength={1200} value={note} onChange={e => { setNote(e.target.value); setError(''); }} className={field} placeholder={live?'Share only information needed for care coordination. Do not use for emergencies.':'Use fictional details only. No health or private information.'} /></label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <Button type="submit" disabled={busy}>{busy ? 'Saving note…' : live ? 'Save to Shared Care Inbox' : 'Save note for Bowie Dispatch'} <Icon name="arrow" /></Button>
    <p className="text-sm leading-6 text-slate-600">{live ? 'This goes to the agency care inbox, not directly to the caregiver. Do not use it for emergencies.' : 'Prototype only: saved on this device, not sent.'}</p>
  </form>;
}
function FamilyRequestWizard({ kind, initialDate, minimumDate, recipientName, recipientCity, onSave }: { kind: string; initialDate: string; minimumDate: string; recipientName:string; recipientCity:string; onSave: (request: { date: string; hours: string; careNeed: string; note: string }) => void }) {
  const live = useBackend().mode === 'live';
  const [step, setStep] = useState(1);
  const [date, setDate] = useState(initialDate < minimumDate ? minimumDate : initialDate);
  const [hours, setHours] = useState('4');
  const [careNeed, setCareNeed] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const needs = [
    { name: 'Companion', text: 'Conversation, companionship, meals, and respite for family.' },
    { name: 'Personal Care/ADLs', text: 'Bathing, dressing, safe mobility, and everyday support.' },
    { name: 'Post-Hospital Support', text: 'Settling in at home, routines, and recovery support.' },
  ];
  useEffect(() => { heading.current?.focus({ preventScroll: true }); heading.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 }); }, [step]);
  return <form className="space-y-5" onSubmit={async e => {
    e.preventDefault(); setError('');
    if (busy) return;
    if (date < minimumDate || !Number.isInteger(Number(hours)) || Number(hours) < 4 || Number(hours) > 24) { setError('Choose today or a future date and 4–24 whole hours.'); setStep(1); return; }
    if (step === 2 && !careNeed) { setError(`Please select the care ${recipientName} needs.`); return; }
    if (step < 3) setStep(step + 1); else if (careNeed) { setBusy(true); try { await onSave({ date, hours, careNeed, note: note.trim() }); } catch (cause) { setError(cloudError(cause)); } finally { setBusy(false); } }
  }}>
    <Badge kind="gold">{kind}</Badge>
    <ol aria-label="Care request progress" className="flex justify-between gap-2">{['Date & hours', 'Care need', 'Review'].map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined} className={`flex items-center gap-1.5 text-xs ${step >= i + 1 ? 'font-semibold text-navy' : 'text-slate-600'}`}><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step >= i + 1 ? 'bg-navy text-white' : 'bg-slate-100'}`}>{i + 1}</span>{label}</li>)}</ol>
    <h3 ref={heading} tabIndex={-1} className="font-serif text-xl font-medium outline-none">{['A little more support, when you need it.', `What would help ${recipientName} most?`, 'Review your care request.'][step - 1]}</h3>
    {step === 1 && <>
      <p className="text-sm leading-6 text-slate-600">For {recipientName}{recipientCity?` · ${recipientCity}, MD`:''}. All visits have a four-hour minimum. Schedule changes require agency confirmation.</p>
      <label className="grid gap-2 text-sm font-semibold">Preferred date<input required type="date" min={minimumDate} value={date} onChange={e => setDate(e.target.value)} className={field} /></label>
      <label className="grid gap-2 text-sm font-semibold">Requested hours<input required type="number" inputMode="numeric" min={4} max={24} step={1} value={hours} onChange={e => setHours(e.target.value)} className={field} aria-describedby="family-hours-minimum" /></label>
      <p id="family-hours-minimum" className="text-sm text-slate-600">4-hour minimum · Whole hours, up to 24 per request.</p>
      <div className="rounded-xl bg-[#faf5e7] p-4 text-sm"><strong>Care coordination review</strong><p className="mt-2 text-sm text-slate-600">The agency will review availability and service details. Client rates are not displayed in this workspace.</p></div>
    </>}
    {step === 2 && <>
      <fieldset className="space-y-3"><legend className="mb-3 text-sm font-semibold">Select one care need</legend>{needs.map(n => <label key={n.name} className={`flex min-h-20 cursor-pointer items-start gap-3 rounded-xl border p-4 ${careNeed === n.name ? 'border-gold bg-[#fcf9ef]' : 'border-slate-200 bg-white'}`}><input required type="radio" name="care-need" value={n.name} checked={careNeed === n.name} onChange={() => setCareNeed(n.name)} className="mt-1 h-5 w-5 shrink-0 accent-navy" /><span><span className="block text-sm font-semibold">{n.name}</span><span className="mt-1 block text-sm leading-6 text-slate-600">{n.text}</span></span></label>)}</fieldset>
      <label className="grid gap-2 text-sm font-semibold">Anything else? (optional)<textarea rows={3} maxLength={1200} value={note} onChange={e => setNote(e.target.value)} className={field} placeholder={live?'Share only information needed to review this request. Do not use for emergencies.':'Fictional preferences only. No medical details.'} /></label>
    </>}
    {step === 3 && <>
      <section className="rounded-2xl bg-navy p-5 text-white"><p className="text-xs uppercase tracking-[.15em] text-[#e5c876]">Coordinator review required</p><p className="my-3 font-serif text-2xl">No booking or payment yet</p><p className="text-sm text-slate-300">Availability and service details require agency confirmation.</p></section>
      <dl className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm"><div><dt className="text-sm text-slate-600">Care recipient</dt><dd className="mt-1">{recipientName}{recipientCity?` · ${recipientCity}, MD`:''}</dd></div><div><dt className="text-sm text-slate-600">Requested date</dt><dd className="mt-1">{friendlyDate(new Date(`${date}T12:00:00`))} · {hours} hours</dd></div><div><dt className="text-sm text-slate-600">Care need</dt><dd className="mt-1">{careNeed}</dd></div><div><dt className="text-sm text-slate-600">Routed to</dt><dd className="mt-1">Orellis care coordination inbox</dd></div>{note && <div><dt className="text-sm text-slate-600">Your note</dt><dd className="mt-1 whitespace-pre-wrap break-words">{note}</dd></div>}</dl>
      <label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" />I understand availability and any schedule changes require coordinator confirmation.</label>
      <p className="text-sm leading-6 text-slate-600">{live ? 'The request is saved to the shared care inbox. No caregiver is automatically booked, and no payment is collected. Availability requires agency confirmation.' : 'Local demo submission only. No coordinator is contacted, no caregiver is booked, and no payment is collected.'}</p>
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="flex gap-3">{step > 1 && <Button disabled={busy} secondary onClick={() => { setStep(step - 1); setError(''); }}>Back</Button>}<Button type="submit" disabled={busy}>{busy ? 'Saving request…' : step === 3 ? 'Submit to Care Coordinator' : 'Continue'}<Icon name="arrow" /></Button></div>
  </form>;
}
function FamilyApp({ onExit }: { onExit: () => void }) {
  const cloud = useBackend(), live = cloud.mode === 'live';
  const liveNow = useLiveClock();
  const today = marylandCalendarDate(new Date(liveNow));
  const currentTab = () => familyTabs.find(t => window.location.pathname === `/family/${t.path}`)?.label || 'Home';
  const [tab, setTab] = useState<FamilyTab>(currentTab);
  const [data, setData] = useState<FamilyData>(() => read('orellis-family-eleanor', { signatures: {}, requests: [], autopay: true }));
  const demoRecipient=data.recipientProfile||{preferredName:'Arthur Vance',aboutMe:'Enjoys family stories, morning music, and familiar routines.',avatarUrl:'/images/demo-arthur.webp'};
  const [calendar, setCalendar] = useState<'Week' | 'Month'>('Week');
  const [cursor, setCursor] = useState(() => marylandCalendarDate(new Date()));
  const [chosen, setChosen] = useState(() => marylandDateKey(new Date()));
  const [modal, setModal] = useState('');
  const [kind, setKind] = useState('Schedule change');
  const [careMessageBusy, setCareMessageBusy] = useState(false);
  const [careMessageError, setCareMessageError] = useState('');
  const [careInboxRevision, setCareInboxRevision] = useState(0);
  const [careLogStatus, setCareLogStatus] = useState('all');
  const [careLogMonth, setCareLogMonth] = useState('all');
  const sendingCare = useRef(false);
  const careSendAttempt = useRef<{ key: string; id: string } | null>(null);
  const [person, setPerson] = useState(0);
  const [caregiverPortrait,setCaregiverPortrait]=useState<{name:string;title:string;src:string}|null>(null);
  const [signer, setSigner] = useState(live ? cloud.profile?.full_name || '' : 'Eleanor Vance');
  const [notice, setNotice] = useState('');
  const [shiftTaskDraft,setShiftTaskDraft]=useState<string[]>([]);
  const [shiftTaskNote,setShiftTaskNote]=useState('');
  const [shiftTaskBusy,setShiftTaskBusy]=useState(false);
  const [cnaStore, setCnaStore] = useState<Store>(() => read('orellis-mobile-cna', empty));
  const scroll = useRef<HTMLDivElement>(null);
  const recipient = live ? cloud.recipients.find(item=>item.guardian_id===cloud.profile?.id||item.care_recipient_profile_id===cloud.profile?.id) : cloud.recipients[0];
  const recipientCareTasks=live?recipient?.care_plan.tasks||[]:careTasks;
  const cnaVisit = live ? visitFromRow(cloud.logs.find(v => v.recipient_id === recipient?.id)) as unknown as Visit : cnaStore.visit;
  const sharedToday = Boolean(cnaVisit.start) && marylandDateKey(new Date(cnaVisit.start)) === marylandDateKey(new Date(liveNow));
  const demoVerifiedToday = sharedToday && Boolean(cnaVisit.end && cnaVisit.signature);
  const signatures: Record<string, { name: string; image: string; at: string }> = live ? Object.fromEntries(cloud.logs.filter(v => v.family_ack || v.ended_at && v.care_state.signature).map(v => [v.shift_id, v.family_ack || { name: v.care_state.signature, image: v.care_state.signatureImage || '', at: v.ended_at! }])) : { ...data.signatures, ...(demoVerifiedToday && ['Eleanor Vance', 'Arthur Vance'].includes(cnaVisit.signature) ? { [dateKey(today)]: { name: cnaVisit.signature, image: cnaVisit.signatureImage || '', at: new Date(cnaVisit.end).toISOString() } } : {}) };
  const demoVisits = [-4, -2, -1, 0, 1, 2, 4].map((offset, i) => {
    const shared = offset === 0 && sharedToday;
    return { id: dateKey(shiftedDate(today, offset)), date: shiftedDate(today, offset), person: i === 1 || i === 5 ? 1 : 0, staffId: '', status: offset < 0 || shared && demoVerifiedToday ? 'Completed' : offset === 0 ? 'Active' : 'Scheduled',
      arrival: shared ? marylandTime(new Date(cnaVisit.start)) : '8:02 AM',
      departure: shared && demoVerifiedToday ? marylandTime(new Date(cnaVisit.end)) : offset < 0 ? '4:02 PM' : '',
      completed: shared ? cnaVisit.tasks : offset < 0 ? careTasks : offset === 0 ? careTasks.slice(0, 3) : [],
      hours: shared && demoVerifiedToday ? Math.max(0, (cnaVisit.end - cnaVisit.start) / 3600000) : offset < 0 ? 8 : 0,
      note: shared ? cnaVisit.note || 'Caregiver documentation is in progress.' : offset === 0 ? 'Arthur enjoyed breakfast and a supported walk. Personal care completed; remaining tasks planned for this afternoon.' : 'Arthur was comfortable throughout the visit. Assisted with personal care, safe ambulation, hydration, and meals. Home safety checks completed; no new concerns noted.',
      verified: shared && demoVerifiedToday, locationVerified: false, autoClockedOut: false, calledOut:false, previousStaffId:'', coverageSource:'' };
  });
  const recipientShifts=live?cloud.shifts.filter(s=>s.recipient_id===recipient?.id&&(s.status==='confirmed'||Boolean(s.call_out_reported_at||s.call_out_reason)||cloud.logs.some(log=>log.shift_id===s.id))):[];
  const visits = live ? recipientShifts.map(s => {
    const log = cloud.logs.find(v => v.shift_id === s.id), state = visitFromRow(log);
    const verified=Boolean(log?.ended_at&&state.signature);
    return { id: s.id, date: new Date(s.starts_at), person: 0, staffId: s.assignee_id || '', status: log?.ended_at ? 'Completed' : log ? 'Active' : 'Scheduled', arrival: log ? marylandTime(new Date(log.started_at)) : 'Not checked in', departure: log?.ended_at ? marylandTime(new Date(log.ended_at)) : '', completed: state.tasks, hours: verified ? Math.max(0, (state.end-state.start-log!.meal_break_minutes*60000)/3600000) : 0, note: state.note || 'No care note recorded yet.', verified, locationVerified:Boolean(log?.location_verified), autoClockedOut:Boolean(log?.auto_clocked_out), calledOut:Boolean(s.call_out_reported_at||s.call_out_reason), previousStaffId:s.previous_staff_id||'', coverageSource:s.call_out_coverage_source||'' };
  }) : demoVisits;
  const visitDateKey = (date: Date) => live ? marylandDateKey(date) : dateKey(date);
  const selected = visits.find(v => v.id === chosen || visitDateKey(v.date) === chosen);
  const selectedShiftRecord=live&&selected?cloud.shifts.find(shift=>shift.id===selected.id):undefined;
  const currentMarylandDate = marylandDateKey(new Date(liveNow));
  const todayVisit = visits.find(v => visitDateKey(v.date) === currentMarylandDate && v.status === 'Active') || visits.find(v => visitDateKey(v.date) === currentMarylandDate);
  const todayShift = live ? cloud.shifts.find(s => s.id === todayVisit?.id) : undefined;
  const todayLog = live ? cloud.logs.find(log=>log.shift_id===todayVisit?.id) : undefined;
  const todayCaregiver = live ? cloud.team.find(p => p.id === todayShift?.assignee_id) : undefined;
  const todayPreviousCaregiver=live?cloud.team.find(p=>p.id===todayShift?.previous_staff_id):undefined;
  const todayCaregiverIsSupervisor=live&&Boolean(todayCaregiver?.id&&todayCaregiver.id===recipient?.supervising_rn_id);
  const todayComplete=live?todayVisit?.status==='Completed':demoVerifiedToday;
  const todayActive=live?todayVisit?.status==='Active':!demoVerifiedToday;
  const todayLocationVerified=live?Boolean(todayLog?.location_verified):true;
  const todayCoveragePending=live&&Boolean(todayShift?.call_out_reported_at||todayShift?.call_out_reason)&&!todayShift?.assignee_id;
  const todayCardHeading=todayComplete?'A visit well cared for':todayActive?'Care is happening now':todayCoveragePending?'Coverage is being arranged':'Care scheduled today';
  const todayStatus=live
    ?todayComplete?`Visit ended${todayVisit?.departure?` at ${todayVisit.departure}`:''} · No caregiver currently clocked in`
    :todayActive&&todayLocationVerified?`Geofence-verified arrival · ${todayVisit?.arrival}`
    :todayActive?`Clock-in recorded · location not verified · ${todayVisit?.arrival}`
    :todayCoveragePending?'Primary caregiver called out · Coverage pending on live shift feed'
    :todayShift?.call_out_coverage_source==='FLOATING'?'Primary caregiver called out · Floating caregiver assigned'
    :todayShift?.call_out_coverage_source==='LIVE_FEED'?'Primary caregiver called out · Replacement caregiver confirmed'
    :'Scheduled · awaiting clock-in'
    :demoVerifiedToday?'Completed & verified today':`Caregiver on-site · Demo GPS at ${todayVisit?.arrival||'8:02 AM'}`;
  const upcomingVisits=visits.filter(v=>v.date.getTime()>liveNow&&v.status==='Scheduled').sort((a,b)=>a.date.getTime()-b.date.getTime());
  const next=upcomingVisits[0];
  const verifiedHours = visits.reduce((sum, v) => sum + v.hours, 0);
  const familyFinancialEntries: FinancialEntry[] = visits.map(v=>{
    const shift=live?cloud.shifts.find(item=>item.id===v.id):undefined;
    const rate=live?Number(shift?.bill_rate||0):33.5;
    const record=live&&v.autoClockedOut?cloud.logs.find(item=>item.shift_id===v.id):undefined;
    const hours=record?(shift?.status==='approved'?timecardHours(record,shift):0):v.hours;
    return {id:String(v.id),date:visitDateKey(v.date),label:live?cloud.team.find(member=>member.id===v.staffId)?.full_name||'Care visit':familyTeam[v.person].name,detail:`${hours.toFixed(2)} recorded hours`,hours,rate,amount:hours*rate};
  }).filter(entry=>entry.rate>0&&entry.hours>0);
  const assignedTeamIds=new Set(recipientShifts.flatMap(shift=>[shift.assignee_id,shift.previous_staff_id]).filter(Boolean) as string[]);
  if(recipient?.supervising_rn_id)assignedTeamIds.add(recipient.supervising_rn_id);
  const liveCareTeam=live?cloud.team.filter(member=>assignedTeamIds.has(member.id)):[];
  const rnVisit = shiftedDate(today, 10);
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 12);
  const start = calendar === 'Week' ? shiftedDate(cursor, -((cursor.getDay() + 6) % 7)) : shiftedDate(first, -((first.getDay() + 6) % 7));
  const days = Array.from({ length: calendar === 'Week' ? 7 : 42 }, (_, i) => shiftedDate(start, i));
  useEffect(() => { persist('orellis-family-eleanor', data); }, [data]);
  useEffect(() => { const update = (event: Event) => { const { key, value } = (event as CustomEvent).detail; if (key === 'orellis-family-eleanor') setData(value); }; window.addEventListener('orellis-workspace-update', update); return () => window.removeEventListener('orellis-workspace-update', update); }, []);
  useEffect(() => {
    const refresh = (event: Event) => {
      if (event instanceof CustomEvent && event.detail?.role === 'cna') setCnaStore(event.detail.store as Store);
      else if (event instanceof StorageEvent && (event.key === 'orellis-mobile-cna' || event.key === null)) setCnaStore(read('orellis-mobile-cna', empty));
    };
    window.addEventListener('orellis-care-update', refresh); window.addEventListener('storage', refresh);
    return () => { window.removeEventListener('orellis-care-update', refresh); window.removeEventListener('storage', refresh); };
  }, []);
  useEffect(() => { const pop = () => { if (!window.location.pathname.startsWith('/family/')) onExit(); else { setTab(currentTab()); setModal(''); } }; window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop); }, [onExit]);
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }); }, [tab]);
  function navigate(nextTab: FamilyTab) { setTab(nextTab); setModal(''); setNotice(''); const route = familyTabs.find(t => t.label === nextTab)!; window.history.pushState({}, '', `/family/${route.path}`); }
  function request(type: string) { setCareMessageError(''); setKind(type); setModal(type === 'Message care coordinator' ? 'Care request' : 'Plan additional care'); }
  async function saveFamilyRequest(request: Omit<FamilyRequest, 'id' | 'created'>) {
    if (sendingCare.current) return;
    sendingCare.current = true;
    try {
      if (live) {
        if (!recipient?.id) throw new Error('No care recipient is linked to this account. Contact your agency for help.');
        const messageKind = request.hours ? 'CARE_REQUEST' : 'MESSAGE';
        const body = (messageKind === 'MESSAGE' ? request.note : `${request.kind}: ${request.careNeed || 'Care support'} on ${request.date}, ${request.hours} hours${request.note ? `\n\n${request.note}` : ''}`).trim();
        if (!body || body.length > 1600) throw new Error('Enter a message between 1 and 1,600 characters.');
        const key = JSON.stringify([cloud.profile?.id, recipient.id, messageKind, body]);
        const attempt = careSendAttempt.current?.key === key ? careSendAttempt.current : { key, id: crypto.randomUUID() };
        careSendAttempt.current = attempt;
        await cloud.sendMessage(recipient.id, attempt.id, messageKind, body);
        careSendAttempt.current = null;
        setCareInboxRevision(value => value + 1);
      } else {
        setData(s => ({ ...s, requests: [...s.requests, { ...request, id: Date.now(), created: new Date().toISOString() }] }));
      }
      setModal('');
      toast(live ? 'Sent to care coordination' : 'Request saved', live ? 'Saved to the private care inbox. Staff have not acknowledged it yet.' : 'Saved locally in this demo. No coordinator was contacted.');
    } finally { sendingCare.current = false; }
  }
  async function statement() {
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF();
      await addOrellisDocumentHeader(pdf);
      pdf.setTextColor('#0A2240'); pdf.setFontSize(12);
      const responsible=live?cloud.profile?.full_name||'Responsible party':'Eleanor Vance';
      const careRecipient=live?recipient?.preferred_name||recipient?.full_name||'Care recipient':'Arthur Vance';
      const lines = [live?'AUTHORIZED CARE VISIT SUMMARY - NOT AN INVOICE':'DEMO CARE VISIT SUMMARY - NOT AN INVOICE', '', `Responsible Party: ${responsible}`, `Care Recipient: ${careRecipient}${live&&recipient?.city?` - ${recipient.city}, MD`:' - Bowie, MD'}`, `Summary generated: ${new Date().toLocaleString()}`, '', ...visits.filter(v => v.hours).map(v => `${friendlyDate(v.date)} | ${live?cloud.team.find(member=>member.id===v.staffId)?.full_name||'Assigned care professional':familyTeam[v.person].name} | ${v.hours.toFixed(2)} recorded hours`), '', `Recorded hours: ${verifiedHours.toFixed(2)}`, '', live?'Generated from the authenticated care workspace. Review any unverified location record with Orellis.':'Sample visit records only. No live care or clinical system is connected.', 'Client rates and payment information are intentionally excluded.'];
      pdf.text(lines, 20, 54, { lineHeightFactor: 1.7 }); pdf.save(`Orellis-${careRecipient.replace(/[^a-z0-9]+/gi,'-')}-${dateKey(today)}-${live?'VISITS':'DEMO'}.pdf`);
      setNotice('Your care visit summary has been generated.');
    } catch { setNotice('The PDF could not be generated. Please try again.'); }
  }
  function renderCaregiver(index: number, details = false, staffId?: string) {
    if (live) {
      const staff = cloud.team.find(p => p.id === staffId);
      const name=staff?.full_name||'Assigned care professional',title=staff?.role==='clinician_rn'?'Registered Nurse':'CNA / GNA';
      return <div className="space-y-4"><div className="flex items-center gap-4 rounded-2xl border border-[#e5d7ad] bg-[#fcf9ef] p-4"><button type="button" aria-label={`Enlarge ${name}'s profile photo`} onClick={()=>{setCaregiverPortrait({name,title,src:staff?.avatar_url||''});setModal('Care professional photo');}} className={`group relative shrink-0 rounded-full ${focus}`}><Avatar name={name} src={staff?.avatar_url||''} size={details?'lg':'md'}/><span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-navy text-white shadow-sm"><Icon name="plus" className="!h-3.5 !w-3.5"/></span></button><div className="min-w-0"><p className="break-words font-serif text-lg font-semibold">{name}</p><div className="mt-2"><Badge kind="gold">{title} · Linked profile</Badge></div><p className="mt-2 text-sm leading-6 text-slate-600">Agency-managed care assignment.</p></div></div><p className="text-sm text-slate-600">Private credential documents are not exposed to family accounts.</p>{details && <DispatchNote caregiver={name} onSave={note => saveFamilyRequest({ kind: 'Caregiver dispatch note', note, date: dateKey(today), hours: '', route: `Care inbox → ${staff?.full_name || 'Assigned team'}` })} />}</div>;
    }
    const c = familyTeam[index];
    return <div><div className="flex items-center gap-4 rounded-2xl border border-[#e5d7ad] bg-[#fcf9ef] p-4"><button type="button" aria-label={`Enlarge ${c.name}'s profile photo`} onClick={()=>{setCaregiverPortrait({name:c.name,title:c.title,src:c.photo});setModal('Care professional photo');}} className={`group relative shrink-0 rounded-full ${focus}`}><FamilyImage src={c.photo} name={c.name} initials={c.initials} large={details}/><span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-navy text-white shadow-sm"><Icon name="plus" className="!h-3.5 !w-3.5"/></span></button><div className="min-w-0">{details ? <h3 className="font-serif text-lg font-semibold">{c.name}, {c.title}</h3> : <button aria-label={`View ${c.name}'s verified caregiver profile`} onClick={() => { setPerson(index); setModal('Your care professional'); }} className={`min-h-12 text-left text-sm font-semibold ${focus}`}>{c.name}, {c.title}<span className="ml-1 text-[#826214]">›</span></button>}<p className="mt-1 text-sm leading-6 text-slate-600">{c.responsibility}</p></div></div>{details && <div className="mt-5 space-y-5">
      <p className="text-sm leading-6 text-slate-600">{c.years} years supporting people and families with attentive, person-centered care.</p>
      {index < 3 ? <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4"><h4 className="font-serif text-base font-semibold">Confidence in every visit.</h4><Badge>Maryland Board of Nursing · Verified · Demo</Badge><p className="text-sm text-slate-600">{index === 0 ? 'CNA / HHA' : index === 1 ? 'GNA' : 'Registered Nurse'} status reviewed {friendlyDate(shiftedDate(today, -7))}</p><Badge>CJIS Background Check Cleared · Demo</Badge><p className="text-sm text-slate-600">Sample clearance: {friendlyDate(shiftedDate(today, -120))}</p><Badge>CPR / BLS Active · Demo</Badge><p className="text-sm text-slate-600">Valid through {friendlyDate(shiftedDate(today, 280))}</p><div className="border-t border-emerald-200 pt-3"><p className="text-sm font-semibold">Supervising RN sign-off</p><p className="mt-1 text-sm leading-6 text-slate-600">Grace Adeyemi, BSN, RN<br />{friendlyDate(shiftedDate(today, index === 0 ? -14 : -21))}</p></div></section> : <Badge kind="gold">Agency leadership · Demo profile</Badge>}
      <section><h4 className="mb-3 font-serif text-base font-semibold">Care specialties</h4><div className="flex flex-wrap gap-2">{(index < 2 ? ['Dementia & Memory Support', 'Safe Transfer & Mobility', 'Meal Prep'] : [c.specialty]).map(s => <span key={s} className="rounded-lg bg-slate-100 px-3 py-2 text-sm">{s}</span>)}</div></section>
      <section><h4 className="mb-2 font-serif text-base font-semibold">Languages spoken</h4><p className="text-sm text-slate-600">{[['English', 'Igbo'], ['English', 'Spanish'], ['English', 'Yoruba'], ['English', 'Yoruba']][index].join(' · ')}</p></section>
      <p className="text-sm leading-6 text-slate-600">Illustrative profiles, credentials, and dates only—not live Maryland Board or CJIS verification. Professional details only; private contact information is never exposed.</p>
      <DispatchNote caregiver={c.name} onSave={note => saveFamilyRequest({ kind: `Dispatch note for ${c.name}`, date: dateKey(today), hours: '', note, route: `Bowie HQ Dispatch → ${c.name}` })} />
    </div>}</div>;
  }
  return <div className="flex min-h-dvh w-full overflow-x-hidden bg-[#f4f6f9] font-sans text-navy">
    <div className={mobileFrame}>
      <WorkspaceNavigation items={familyTabs.map(t=>({value:t.label,label:t.label,icon:t.icon}))} active={tab} onNavigate={navigate} name={live?cloud.profile?.full_name||'Family':'Eleanor Vance'} role="Family workspace" onSupport={()=>setModal('On-call RN & dispatch')} onExit={onExit}/>
      <RoleHeader name={live ? cloud.profile?.full_name || 'Family' : 'Eleanor Vance'} badge="Responsible Party" audience="family" viewKey={tab} onSwitch={onExit} onDispatch={() => setModal('On-call RN & dispatch')} onDismissPanel={() => setModal('')} onNotificationAction={kind => navigate(kind === 'arrival'||kind==='CLOCK_IN_EVENT'||kind==='CLOCK_OUT_EVENT' ? 'Care Log' : 'Schedule')} />
      <main ref={scroll} className="workspace-content mx-auto min-h-0 w-full max-w-5xl flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-7 pt-5 sm:px-8 sm:pt-8">
        <WorkspacePageHeading section={tab} role="Family workspace"/>
        <WorkspaceMotionControls/>
        <ConnectionStatus />
        {tab!=='Account'&&<div className="flex items-center justify-between gap-2"><div className="inline-flex min-w-0 max-w-full items-center"><span className="relative z-20 shrink-0 overflow-hidden rounded-full border-2 border-[#1f5f91] bg-[#f8f1dd] shadow-sm after:absolute after:right-0 after:top-1/2 after:z-20 after:h-5 after:w-[2px] after:-translate-y-1/2 after:bg-[#f8f1dd] after:content-['']"><CareRecipientPhoto large name={live?recipient?.preferred_name||recipient?.full_name||'Care recipient':demoRecipient.preferredName||'Arthur Vance'} src={live?recipient?.avatar_url||'':demoRecipient.avatarUrl}/></span><span className="relative z-10 -ml-2 inline-flex min-w-0 max-w-full items-center rounded-r-full border-2 border-l-0 border-[#1f5f91] bg-[#f8f1dd] py-0 pl-5 pr-3 text-[11px] text-[#765a12] shadow-sm"><span className="relative min-w-0 truncate p-0"><span className="font-bold uppercase tracking-wide text-[#1f5f91]">Caring for</span><span className="font-semibold"> · {live ? recipient ? `${recipient.preferred_name||recipient.full_name} • ${recipient.city}, MD` : 'No care recipient linked' : `${demoRecipient.preferredName||'Arthur Vance'} • Bowie, MD`}</span></span></span></div><Avatar name={live ? cloud.profile?.full_name || 'Family member' : 'Eleanor Vance'} size="sm" /></div>}
        {tab === 'Home' && <div className="desktop-dashboard">
          <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#826214]">A little reassurance, every day.</p><h1 className="mt-2 font-serif text-[27px] font-medium leading-tight">Hello, {live ? cloud.profile?.full_name : 'Eleanor Vance'}.</h1><p className="mt-2 text-sm leading-6 text-slate-600">Your family’s care, closer to you.</p><time dateTime={new Date(liveNow).toISOString()} className="mt-1 block text-xs font-medium text-slate-500">{new Date(liveNow).toLocaleDateString('en-US', { timeZone: marylandTimeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {marylandTime(new Date(liveNow))} ET</time></div>
          {(!live || todayVisit) ? <section className="workspace-feature-card overflow-hidden rounded-[22px] bg-navy p-5 text-white shadow-lg shadow-navy/10"><CardWatermark/>
            <div className="mb-4 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[.15em] text-[#e5c876]">{todayCardHeading}</span><Icon name="heart" className="text-[#e5c876]" /></div>
            <div className={`mb-5 rounded-lg px-3 py-2 text-xs font-semibold leading-5 ${todayActive&&(!live||todayLocationVerified)||todayComplete?'bg-[#dff1e4] text-emerald-900':'bg-[#fff4d6] text-amber-950'}`}>● {todayStatus}</div>
            <div className="flex items-center gap-3"><FamilyImage src={live ? '' : familyTeam[0].photo} name={todayCaregiver?.full_name || (live ? 'Coverage team' : 'Amara Okafor')} initials={todayCaregiver?.full_name.split(' ').map(n => n[0]).join('').slice(0, 2) || (live ? 'CT' : 'AO')} /><div><h2 className="text-base font-semibold">{live ? todayCaregiver?.full_name || 'Replacement coverage pending' : 'Amara Okafor'}</h2><p className="mt-1 text-sm text-slate-300">{live ? todayCoveragePending?`${todayPreviousCaregiver?.full_name||'Primary caregiver'} called out · Dispatch is seeking coverage`:todayCaregiverIsSupervisor ? `Supervising RN · ${todayActive?'Currently clocked in':todayComplete?'Completed visit':'Scheduled for this visit'}` : todayShift?.call_out_coverage_source==='FLOATING'?'Floating caregiver promoted to this visit':todayShift?.call_out_coverage_source==='LIVE_FEED'?'Replacement caregiver confirmed from live shift feed':todayActive?'Care professional currently clocked in':todayComplete?'Care professional for this completed visit':'Scheduled care professional' : 'CNA / HHA · Your primary caregiver'}</p></div></div>
            <p className="mt-4 text-sm leading-6 text-[#dfc77f]">{live ? 'Linked care team member · Credential review managed by agency' : 'Maryland Board Verified • Background Cleared'}</p><div className="my-4 border-t border-[#3b5068]" /><p className="mb-4 flex items-center gap-2 text-sm"><Icon name="EVV" className="text-[#e5c876]" />{live && todayShift ? `${marylandTime(new Date(todayShift.starts_at))} – ${marylandTime(new Date(todayShift.ends_at))} ET` : 'Today, 8:00 AM – 4:00 PM ET'}</p>
            <Button onClick={() => navigate('Care Log')}>View Today’s Care Checklist <Icon name="arrow" /></Button>
            <button className={`mt-2 min-h-11 w-full text-sm text-white ${focus}`} onClick={() => navigate('Care Log')}>Open Care Log &amp; messages</button>
            <p className="mt-2 text-center text-xs text-slate-300">{live ? todayActive||todayComplete ? todayLocationVerified ? 'Clock-in time and service-location geofence verified.' : 'This visit has a clock-in record without a verified service geofence; supervisor review is required.' : `Scheduled care · ${cloud.realtime?'Care updates available':'Refreshing care status'}` : 'Sample visit · GPS and credentials are simulated.'}</p>
          </section> : <FamilyCard title="No visit recorded today"><p className="mb-4 text-sm leading-6 text-slate-600">Your linked care team’s clock-ins will appear here in realtime. No sample arrival is shown for live accounts.</p><Button secondary onClick={() => navigate('Schedule')}>View Care Schedule</Button></FamilyCard>}
          <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white py-4 text-center">{[[String(live?upcomingVisits.length:visits.filter(v=>v.status==='Scheduled').length), 'Upcoming visits'], [verifiedHours.toFixed(2), 'Verified hours'], [String(live?liveCareTeam.length:familyTeam.length), 'Care team']].map(([v, t]) => <div key={t}><p className="font-serif text-xl font-semibold">{v}</p><p className="mt-1 text-sm text-slate-600">{t}</p></div>)}</div>
          {next && <FamilyCard dashboardHalf title="Your next care visit.">{renderCaregiver(next.person, false, next.staffId)}<p className="my-4 text-sm text-slate-600">{friendlyDate(next.date)} · {live ? `${marylandTime(new Date(cloud.shifts.find(s => s.id === next.id)!.starts_at))} ET` : '8:00 AM – 4:00 PM ET'}</p><Button secondary onClick={() => { setChosen(next.id); request('Schedule change'); }}>Request Schedule Change</Button></FamilyCard>}
          <section className={`${next ? 'dashboard-half ' : ''}rounded-2xl border border-[#e5d7ad] bg-[#fcf9ef] p-4`}><div className="flex items-center gap-2"><Icon name="Credentials" className="text-[#856413]" /><h2 className="font-serif text-base font-semibold">Expert oversight. Personal attention.</h2></div><p className="mt-3 text-sm font-semibold">{live ? recipient?.supervising_rn || 'RN assignment pending' : 'Grace Adeyemi, BSN, RN'}</p><p className="mt-2 text-sm leading-6 text-slate-600">Next in-home supervisory visit:<br /><strong className="text-navy">{live ? recipient?.next_rn_visit ? new Date(recipient.next_rn_visit).toLocaleString() : 'Not yet scheduled by the agency' : `${friendlyDate(rnVisit)} · 10:00 AM`}</strong></p><p className="mt-3 text-xs text-[#765a12]">COMAR 10.07.05 · RN oversight</p></section>
        </div>}
        {tab === 'Schedule' && <>
          <MarylandLocations demo={!live} accessToken={cloud.session?.access_token} />
          <div><h1 className="font-serif text-2xl font-medium">Care you can count on.</h1><p className="mt-2 text-sm text-slate-600">{live?recipient?`${recipient.preferred_name||recipient.full_name}’s visits, at a glance.`:'No care recipient is linked to this account.':'Arthur’s visits, at a glance.'}</p></div>
          <div role="tablist" aria-label="Calendar view" className="flex rounded-xl bg-[#e6eaf0] p-1">{(['Week', 'Month'] as const).map(t => <button role="tab" aria-selected={calendar === t} key={t} onClick={() => setCalendar(t)} className={`min-h-11 flex-1 rounded-lg text-sm ${focus} ${calendar === t ? 'bg-white font-semibold shadow-sm' : 'text-slate-600'}`}>{t}</button>)}</div>
          <section className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-3 flex items-center justify-between"><button aria-label={`Previous ${calendar.toLowerCase()}`} className={`h-11 w-11 rounded-lg text-xl ${focus}`} onClick={() => setCursor(calendar === 'Week' ? shiftedDate(cursor, -7) : new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1, 12))}>‹</button><h2 className="font-serif text-base font-medium">{cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2><button aria-label={`Next ${calendar.toLowerCase()}`} className={`h-11 w-11 rounded-lg text-xl ${focus}`} onClick={() => setCursor(calendar === 'Week' ? shiftedDate(cursor, 7) : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1, 12))}>›</button></div>
            <div className="grid grid-cols-7 text-center">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-2 text-sm text-slate-600">{d}</span>)}{days.map(d => { const id = dateKey(d); const v = visits.find(x => visitDateKey(x.date) === id),staffName=live?cloud.team.find(member=>member.id===v?.staffId)?.full_name||'Assigned clinician':v?familyTeam[v.person].name:''; return <button key={id} aria-label={`${friendlyDate(d)}${v ? `, ${staffName}, scheduled care visit` : ', no visit scheduled'}`} aria-pressed={chosen === id || selected?.id === v?.id && Boolean(v)} onClick={() => { setChosen(v?.id || id); if (v) setModal('Shift & caregiver details'); }} className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl text-sm ${focus} ${chosen === id || selected?.id === v?.id && Boolean(v) ? 'bg-navy text-white' : id === dateKey(today) ? 'bg-[#f7f0de]' : d.getMonth() !== cursor.getMonth() ? 'text-slate-600' : ''}`}>{d.getDate()}<span className={`mt-1 h-1.5 w-1.5 rounded-full ${v ? live?'bg-navy':familyTeam[v.person].color : 'bg-transparent'}`} /></button>; })}</div>
            <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs">{live?<span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-navy" />Assigned care visits</span>:<><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-navy" />Amara</span><span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-[#987014]" />Marcus</span></>}<button className={`ml-auto min-h-11 ${focus}`} onClick={() => { setCursor(today); setChosen(dateKey(today)); }}>Today</button></div>
          </section>
          <FamilyCard title={friendlyDate(selected?.date || new Date(`${chosen}T12:00:00`))}>{selected ? <>{selected.calledOut&&<div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950"><p className="font-semibold">Primary caregiver called out{cloud.team.find(member=>member.id===selected.previousStaffId)?.full_name?` · ${cloud.team.find(member=>member.id===selected.previousStaffId)?.full_name}`:''}</p><p>{selected.coverageSource==='FLOATING'?'Floating caregiver assigned':selected.coverageSource==='LIVE_FEED'?'Replacement caregiver confirmed from live shift feed':'Coverage pending on live shift feed'}</p></div>}{renderCaregiver(selected.person, false, selected.staffId)}<p className="my-4 text-sm">Scheduled care · {selected.status}</p><Button secondary onClick={() => setModal('Shift & caregiver details')}>View visit & caregiver details</Button></> : <p className="text-sm leading-6 text-slate-600">No visit scheduled on this date. Ask the coordinator about additional support.</p>}</FamilyCard>
          <Button onClick={() => request('Extra Hours / Respite Care')}>+ Request Extra Hours / Respite Care</Button>
        </>}
        {tab === 'Care Log' && (() => {
          const records = visits.filter(v => v.status === 'Active' || v.status === 'Completed').sort((a, b) => b.date.getTime() - a.date.getTime());
          const months = [...new Set(records.map(v => visitDateKey(v.date).slice(0, 7)))];
          const month = months.includes(careLogMonth) ? careLogMonth : 'all';
          const visible = records.filter(v => (careLogStatus === 'all' || v.status === careLogStatus) && (month === 'all' || visitDateKey(v.date).startsWith(month)));
          return <>
          <div><h1 className="font-serif text-2xl font-medium">Care log</h1><p className="mt-2 text-sm leading-6 text-slate-600">{live?'Visit records and messages for your care team, together in one place.':'Sample visit records and messages. No live care monitoring.'}</p></div>
          {(!live || recipient?.id) && <FamilyCard title="Care coordination"><div className="space-y-3">
            <Button onClick={() => request('Message care coordinator')}>Message Care Coordinator <Icon name="mail" /></Button>
            <RecordDisclosure summary="Message and request history">{live && recipient?.id
              ? <CareCoordinatorInbox recipientId={recipient.id} revision={careInboxRevision} />
              : <CareCoordinatorInbox demoMessages={data.requests.slice().reverse().map(r => ({ id: String(r.id), kind: r.hours ? 'CARE_REQUEST' : 'MESSAGE', body: [r.kind, r.hours ? `${r.date} · ${r.hours} hours` : '', r.careNeed, r.note].filter(Boolean).join('\n'), created_at: r.created, reviewed_at: null }))} />}</RecordDisclosure>
          </div></FamilyCard>}
          <FamilyCard title="Visit records"><div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">Visit status<select className={listControl} value={careLogStatus} onChange={event => setCareLogStatus(event.target.value)}><option value="all">All statuses</option><option value="Active">In progress</option><option value="Completed">Completed</option></select></label>
            <label className="grid gap-1 text-sm font-semibold">Visit month<select className={listControl} value={month} onChange={event => setCareLogMonth(event.target.value)}><option value="all">All months</option>{months.map(value => <option value={value} key={value}>{new Date(`${value}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</option>)}</select></label>
          </div><p role="status" className="mt-3 text-sm text-slate-600">{visible.length} matching visit{visible.length === 1 ? '' : 's'} · Most recent first</p></FamilyCard>
          {!visible.length && <FamilyCard title={records.length ? 'No matching visits' : 'No visits recorded yet'}><p className="text-sm text-slate-600">{records.length ? 'Change the status or month to see more visits.' : 'Caregiver clock-ins, notes, and tasks will appear when recorded.'}</p></FamilyCard>}
          <PagedRecords key={`${careLogStatus}:${month}`} items={visible} label="visits">{page => <div className="space-y-3">{page.map(v => <RecordDisclosure key={v.id} summary={<>
            <span className="flex flex-wrap items-center justify-between gap-2"><span>{visitDateKey(v.date) === currentMarylandDate ? 'Today’s care checklist' : friendlyDate(v.date)}</span><Badge kind={v.status === 'Active' || v.verified ? 'green' : 'gold'}>{v.verified ? live ? 'Completed & Recorded' : 'Completed & Verified Today' : v.status}</Badge></span>
            <span className="mt-1 block font-normal text-slate-600">{live ? cloud.team.find(p => p.id === v.staffId)?.full_name || 'Assigned clinician' : familyTeam[v.person].name} · {v.completed.length} tasks recorded</span></>}>
            <div className="rounded-xl bg-slate-50 p-3 text-sm"><p className="flex flex-wrap justify-between gap-x-3">GPS arrival <strong>{v.arrival}</strong></p><p className="mt-2 flex flex-wrap justify-between gap-x-3">GPS departure <strong>{v.departure || 'Visit in progress'}</strong></p><p className="mt-2 text-sm text-slate-600">{live ? v.autoClockedOut ? 'System clock-out; departure not GPS-verified. Supervisor review required.' : v.locationVerified ? 'Server-verified service geofence' : 'Legacy or unverified clock-in · Supervisor review required' : 'Bowie residence · Simulated geofence match'}</p></div>
            <div className="space-y-3">{recipientCareTasks.map(t => <p key={t} className={`flex items-center gap-2 text-sm ${v.completed.includes(t) ? 'text-navy' : 'text-slate-600'}`}><span className={v.completed.includes(t) ? 'text-emerald-700' : 'text-slate-600'}><Icon name={v.completed.includes(t) ? 'check' : 'EVV'} className="!h-4 !w-4" /></span>{t}</p>)}</div>
            <div className="my-4 border-t border-slate-100 pt-4"><p className="mb-2 text-xs font-semibold uppercase tracking-widest text-[#826214]">Caregiver’s note</p><p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{v.note}</p></div>
            {live && <RecordedVitals value={cloud.logs.find(log => log.shift_id === v.id)?.care_state.vitals} />}
            {v.verified && signatures[v.id] && <p className="mb-3 text-sm leading-6 text-emerald-800">Signed by {signatures[v.id].name} · {new Date(signatures[v.id].at).toLocaleTimeString()} · {live ? 'Saved to the shared visit record.' : 'Synced locally from Amara’s EVV visit.'}</p>}
            {v.status === 'Active' ? <p className="text-sm leading-6 text-slate-600">Sign-off becomes available after the visit ends.</p> : <Button secondary onClick={() => { setChosen(v.id); setModal(signatures[v.id] ? 'Family sign-off receipt' : 'Review & sign visit'); }}>{signatures[v.id] ? 'View signed acknowledgment' : 'Family / Client Electronic Sign-Off'}<Icon name={signatures[v.id] ? 'check' : 'arrow'} /></Button>}
          </RecordDisclosure>)}</div>}</PagedRecords>
          </>;
        })()}
        {tab === 'Care Team' && <>
          <div><h1 className="font-serif text-2xl font-medium">Good people. Shared purpose.</h1><p className="mt-2 text-sm text-slate-600">{live ? 'Your authorized care network.' : 'The people in Arthur’s corner.'}</p></div>
          {live ? liveCareTeam.map(p => {const supervising=p.id===recipient?.supervising_rn_id;return <FamilyCard key={p.id} title={supervising?'Supervising registered nurse':p.role === 'clinician_rn' ? 'Registered Nurse' : 'Assigned care professional'}><p className="text-base font-semibold">{p.full_name}</p><p className="my-3 text-sm text-slate-600">{p.city}, MD · Agency-linked profile</p><Badge kind="gold">{supervising?'Clinical oversight':'Assigned care network'}</Badge><p className="mt-3 text-sm leading-6 text-slate-600">{supervising?'Supervising RN for care-plan oversight. This does not mean this RN is scheduled for a care visit.':'Private credential documents and personal contact details are not shared with family accounts.'}</p></FamilyCard>;}) : familyTeam.map((c, i) => <FamilyCard key={c.name} title={c.responsibility}>{renderCaregiver(i)}<p className="my-3 text-sm text-slate-600">{c.specialty}</p><button className={`min-h-11 text-sm font-semibold underline decoration-gold underline-offset-4 ${focus}`} onClick={() => { setPerson(i); setModal('Your care professional'); }}>View professional profile</button></FamilyCard>)}
          <FamilyCard title="Individualized Plan of Care"><Badge>{live ? 'Agency-managed · Read only' : 'Active · RN approved · Demo'}</Badge><p className="my-4 whitespace-pre-wrap text-sm leading-6 text-slate-600">{live ? recipient?.care_plan.summary || 'The agency has not published a care plan summary for this recipient.' : 'Arthur Vance · Personal care, safe mobility with a gait belt, meal preparation, hydration, vital signs, and medication reminders. No medication changes are authorized here.'}</p>{live&&recipientCareTasks.length>0&&<div className="space-y-2 border-t border-slate-100 pt-3">{recipientCareTasks.map(task=><p key={task} className="flex items-start gap-2 text-sm"><Icon name="check" className="mt-0.5 !h-4 !w-4 text-emerald-700"/>{task}</p>)}</div>}<p className="mt-3 text-sm text-slate-600">Read-only plan · Changes require supervising RN review.</p></FamilyCard>
          <FamilyCard title="Home Safety Checklist">{(live ? recipient?.safety_checks || [] : ['Walkways clear & fall hazards reviewed', 'Bathroom supports & mobility aids checked', 'Medication storage & emergency contacts reviewed'].map(label => ({ label, complete: true }))).map(t => <p key={t.label} className="mb-3 flex items-start gap-2 text-sm leading-6"><Icon name={t.complete ? 'check' : 'EVV'} className={`mt-1 ${t.complete ? 'text-emerald-700' : 'text-amber-800'}`} />{t.label}</p>)}<Badge kind={live ? 'gold' : 'green'}>{live ? 'Agency-managed checklist' : 'Reviewed · COMAR 10.07.05 demo'}</Badge></FamilyCard>
        </>}
        {tab === 'Account' && <>
          <div className="space-y-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#795b0c]">Responsible family member</p><p className="text-sm leading-6 text-slate-600">Your sign-in details and picture remain separate from the person receiving care.</p></div><ProfileSettings /></div>
          <div className="space-y-3 border-t border-slate-200 pt-6"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#795b0c]">Person receiving care</p><h1 className="mt-2 font-serif text-2xl font-medium">Their profile, separate from yours.</h1><p className="mt-2 text-sm leading-6 text-slate-600">Add their preferred name, a personal introduction, and their own picture. This does not change the responsible person’s account profile.</p></div>{live?<ClientProfile onChanged={()=>{void cloud.refresh();}}/>:<DemoClientProfile value={demoRecipient} onSave={recipientProfile=>setData(current=>({...current,recipientProfile}))}/>}</div>
          <div><h1 className="font-serif text-2xl font-medium">Care, without the guesswork.</h1><p className="mt-2 text-sm text-slate-600">{live ? `${cloud.profile?.full_name || 'Family account'} · Responsible party` : 'Eleanor Vance · Responsible Party for Arthur'}</p></div>
          <section className="rounded-2xl bg-navy p-5 text-white"><p className="text-xs uppercase tracking-[.15em] text-[#e5c876]">Your care visit summary</p><h2 className="my-3 font-serif text-4xl">{verifiedHours.toFixed(2)} hours</h2><p className="text-sm text-slate-300">{visits.filter(v => v.hours).length} completed visit{visits.filter(v => v.hours).length===1?'':'s'} recorded.</p><p className="my-4 text-sm leading-6 text-slate-300">Client rates and payment details are not shown in this workspace or document.</p><Button onClick={() => { void statement(); }}>Download visit summary PDF <Icon name="file" /></Button></section>
          <AccountFinancialStatement entries={familyFinancialEntries} accountName={live?recipient?.preferred_name||recipient?.full_name||cloud.profile?.full_name||'Client account':'Arthur Vance'} kind="client"/>
          {live ? <FamilyCard title="Payments"><p className="text-sm leading-6 text-slate-600">Financial statements are available above. Payment processing and payment methods are not connected in this workspace; use the finalized agency invoice for amounts due and payment status.</p></FamilyCard> : <FamilyCard title="Auto-pay & payment method"><Badge kind={data.autopay ? 'green' : 'amber'}>{data.autopay ? 'Auto-pay enabled' : 'Auto-pay paused'}</Badge><p className="my-4 text-sm text-slate-600">Visa ending 4242 · Demo card only</p><button aria-pressed={data.autopay} className={`min-h-11 w-full rounded-xl border border-slate-200 p-3 text-sm font-semibold ${focus}`} onClick={() => setData(s => ({ ...s, autopay: !s.autopay }))}>{data.autopay ? 'Pause' : 'Enable'} demo auto-pay</button><p className="mt-3 text-sm leading-6 text-slate-600">No payment is processed. This preference is saved in this browser.</p></FamilyCard>}
          <Button secondary onClick={() => setModal('Client Rights & OHCQ Hotline')}>Client Rights & OHCQ Hotline <Icon name="arrow" /></Button><Button secondary onClick={() => setModal('On-call RN & dispatch')}>24/7 RN / Dispatch support <Icon name="phone" /></Button><button className={`min-h-12 w-full text-sm font-semibold ${focus}`} onClick={onExit}>{live ? 'Sign out' : 'Switch demo role →'}</button>
        </>}
        {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{notice}</p>}
        <p className="text-center text-sm leading-6 text-slate-600">Better Care. Stronger Workforce.<br />Healthier Communities.<br />{!live && <span className="mt-2 block">Family demo · Local data only · No live care monitoring</span>}</p>
      </main>
      <nav aria-label="Family navigation" className="relative z-40 grid shrink-0 grid-cols-5 border-t border-slate-200 bg-white px-2 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">{familyTabs.map(t => <button key={t.path} aria-label={`Family ${t.label}`} aria-current={tab === t.label ? 'page' : undefined} onClick={() => navigate(t.label)} className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs ${focus} ${tab === t.label ? 'font-semibold text-navy' : 'text-slate-600'}`}>{tab === t.label && <span className="absolute -top-2 h-0.5 w-7 rounded-full bg-gold" />}<span className={`rounded-lg px-3 py-1 ${tab === t.label ? 'bg-[#f6f0df]' : ''}`}>{t.label === 'Account' ? <Avatar name={live ? cloud.profile?.full_name || 'Family member' : 'Eleanor Vance'} size="nav" /> : <Icon name={t.icon} />}</span>{t.label}</button>)}</nav>
      {modal && <Sheet title={modal === 'On-call RN & dispatch' ? '24/7 Urgent Support' : modal} close={() => setModal('')}>
        {modal === 'Shift & caregiver details' && selected && <div className="space-y-5">{renderCaregiver(selected.person, true, selected.staffId)}<div className="rounded-xl bg-slate-50 p-4 text-sm leading-6"><p className="font-semibold">{friendlyDate(selected.date)} · {live ? cloud.shifts.filter(s => s.id === selected.id).map(s => `${marylandTime(new Date(s.starts_at))} – ${marylandTime(new Date(s.ends_at))} ET`)[0] : '8:00 AM – 4:00 PM ET'}</p><p>{live ? `${recipient?.city || 'Location not provided'}${recipient?.city?', MD':''} · ${recipient?.preferred_name||recipient?.full_name||'Care recipient'}` : 'Bowie, MD · Arthur Vance'} · {selected.status}</p></div><h3 className="font-serif text-base font-semibold">Care tasks for this visit</h3>{(live ? selectedShiftRecord?.care_plan_tasks||[] : careTasks).map(t => <p className="flex items-center gap-2 text-sm" key={t}><Icon name={selected.completed.includes(t)?'check':'EVV'} className={`!h-4 !w-4 ${selected.completed.includes(t)?'text-emerald-700':'text-slate-500'}`} />{t}</p>)}{live&&selectedShiftRecord?.care_plan_adjustment_note&&<p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">Responsible-party adjustment: {selectedShiftRecord.care_plan_adjustment_note}</p>}{live&&selected.status==='Scheduled'&&recipientCareTasks.length>0&&<Button secondary onClick={()=>{setShiftTaskDraft([...(selectedShiftRecord?.care_plan_tasks||recipientCareTasks)]);setShiftTaskNote(selectedShiftRecord?.care_plan_adjustment_note||'');setModal('Adjust visit care tasks');}}>Adjust tasks for this visit</Button>}<Button onClick={() => request('Additional respite / extra hours')}>+ Request Extra Hours</Button><Button secondary onClick={() => request('Schedule change')}>Request Schedule Change</Button></div>}
        {modal==='Care professional photo'&&caregiverPortrait&&<div className="space-y-5 text-center"><div className="mx-auto w-fit rounded-full border-4 border-[#d9bd68] bg-[#f0ecdf] p-1 shadow-xl"><Avatar name={caregiverPortrait.name} src={caregiverPortrait.src} size="xl"/></div><div><h3 className="font-serif text-2xl font-semibold">{caregiverPortrait.name}</h3><p className="mt-2 text-sm text-slate-600">{caregiverPortrait.title} · Orellis care team</p></div><p className="rounded-xl bg-[#fcf9ef] p-3 text-sm leading-6 text-slate-600">Profile photo provided for care-team identification. Personal contact details remain private.</p><Button secondary onClick={()=>setModal('')}>Close photo</Button></div>}
        {modal==='Adjust visit care tasks'&&selected&&selectedShiftRecord&&<form className="space-y-5" onSubmit={e=>{e.preventDefault();if(!shiftTaskDraft.length)return;setShiftTaskBusy(true);void cloud.adjustShiftCarePlan(String(selected.id),shiftTaskDraft,shiftTaskNote.trim()).then(()=>{setModal('');setNotice('This visit’s care tasks were updated for the assigned caregiver.');}).catch(error=>{setModal('');toast('Care plan not updated',cloudError(error));}).finally(()=>setShiftTaskBusy(false));}}><div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-950">Choose which agency-approved tasks are needed for this visit. This does not change the client’s overall care plan. You cannot add new tasks here, and an active or completed visit cannot be changed.</div><fieldset className="space-y-2"><legend className="mb-2 font-serif text-lg font-semibold">Tasks needed for {friendlyDate(selected.date)}</legend>{recipientCareTasks.map(task=><label key={task} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm"><input type="checkbox" checked={shiftTaskDraft.includes(task)} onChange={()=>setShiftTaskDraft(current=>current.includes(task)?current.filter(item=>item!==task):[...current,task])} className="h-5 w-5 shrink-0 accent-navy"/>{task}</label>)}</fieldset><label className="grid gap-2 text-sm font-semibold">Reason for removing tasks{shiftTaskDraft.length<recipientCareTasks.length?' · required':''}<textarea required={shiftTaskDraft.length<recipientCareTasks.length} minLength={5} maxLength={1000} rows={4} className={field} value={shiftTaskNote} onChange={e=>setShiftTaskNote(e.target.value)} placeholder="Explain why the omitted tasks are not needed for this visit."/></label>{!shiftTaskDraft.length&&<p role="alert" className="text-sm font-semibold text-red-800">At least one agency-approved task must remain.</p>}<Button type="submit" disabled={shiftTaskBusy||!shiftTaskDraft.length}>{shiftTaskBusy?'Saving…':'Save tasks for this visit'}</Button><Button secondary type="button" disabled={shiftTaskBusy} onClick={()=>{setShiftTaskDraft([...recipientCareTasks]);setShiftTaskNote('');}}>Restore full agency care plan</Button></form>}
        {modal === 'Your care professional' && renderCaregiver(person, true)}
        {modal === 'Plan additional care' && <FamilyRequestWizard kind={kind} initialDate={selected ? dateKey(selected.date) : chosen} minimumDate={dateKey(today)} recipientName={live?recipient?.preferred_name||recipient?.full_name||'Care recipient':'Arthur Vance'} recipientCity={live?recipient?.city||'':'Bowie'} onSave={request => saveFamilyRequest({ ...request, kind, route: live?'Orellis care coordination inbox':'Bowie HQ · Orellis Care Coordinator' })} />}
        {modal === 'Care request' && <form className="space-y-4" onSubmit={async e => {
          e.preventDefault();
          if (sendingCare.current) return;
          const f = new FormData(e.currentTarget);
          const note = String(f.get('note') || '').trim();
          if (!note) { setCareMessageError('Enter a message before sending.'); return; }
          setCareMessageBusy(true); setCareMessageError('');
          try { await saveFamilyRequest({ kind, date: dateKey(today), hours: '', note }); }
          catch (error) { setCareMessageError(cloudError(error)); }
          finally { setCareMessageBusy(false); }
        }}>
          <Badge kind="gold">{kind}</Badge><p className="text-sm leading-6 text-slate-600">{live?`For ${recipient?.preferred_name||recipient?.full_name||'the linked care recipient'} · Submitted by ${cloud.profile?.full_name||'the family account'}. This request is saved to the authorized care inbox and does not change the schedule until agency confirmation.`:'For Arthur Vance · Submitted by Eleanor Vance. This demo saves your request locally and does not change a real schedule.'}</p>
          <label className="grid gap-2 text-sm font-semibold">Message<textarea required name="note" rows={4} maxLength={1600} readOnly={careMessageBusy} className={field} placeholder={live?'Share only what is needed for care coordination. Do not use for emergencies.':'Use fictional details only. No medical information.'} /></label>
          {careMessageError && <p role="alert" className="text-sm text-red-800">{careMessageError}</p>}
          <Button type="submit" disabled={careMessageBusy}>{careMessageBusy ? 'Sending…' : live ? 'Send to care coordinator' : 'Save demo message'} <Icon name="arrow" /></Button>
        </form>}
        {modal === 'Request saved' && <div role="status" className="space-y-5"><Icon name="check" className="mx-auto !h-12 !w-12 text-emerald-700" /><h3 className="text-center font-serif text-xl">{live?'Your request is in the care coordination inbox.':'Your request is ready for Bowie.'}</h3><Badge>{live ? 'Saved to the shared care inbox' : 'Saved locally · Demo confirmation'}</Badge>{data.requests.slice(-1).map(r => <div key={r.id} className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm"><p className="font-semibold">{r.kind}</p><p>{r.date}{r.hours ? ` · ${r.hours} hours` : ''}</p>{r.careNeed && <p>{r.careNeed}</p>}<p className="text-sm leading-6 text-slate-600">{r.route || (live?'Orellis care coordination inbox':'Bowie HQ · Care Coordination')}<br />Reference OCP-{r.id.toString(36).toUpperCase()}<br />{new Date(r.created).toLocaleString()}</p></div>)}<p className="text-sm leading-6 text-slate-600">{live ? 'Saved for the authorized care team. Staff have not acknowledged this request; no caregiver has been automatically booked and no payment was collected.' : 'Saved in this browser under Account. No coordinator was contacted, no caregiver was booked, and your schedule has not changed.'}</p><Button onClick={() => navigate('Account')}>View saved request</Button></div>}
        {modal === 'Review & sign visit' && selected?.status === 'Completed' && <div className="space-y-5"><div className="rounded-xl bg-slate-50 p-4 text-sm leading-6"><p className="font-semibold">{friendlyDate(selected.date)} · {live?(cloud.team.find(member=>member.id===selected.staffId)?.full_name||'Assigned clinician'):familyTeam[selected.person].name}</p><p>Recorded arrival {selected.arrival} · departure {selected.departure}</p><p>{selected.hours.toFixed(2)} recorded hours · {selected.completed.length}/{recipientCareTasks.length} tasks completed</p></div>{!live && <label className="grid gap-2 text-sm font-semibold">Signing as<select value={signer} onChange={e => setSigner(e.target.value)} className={field}><option>Eleanor Vance</option><option>Arthur Vance</option></select></label>}<Signature key={live ? cloud.profile?.id : signer} role="cna" defaultName={live ? cloud.profile?.full_name || '' : signer} submitLabel="Sign off on completed visit" onError={detail=>{setModal('');toast('Acknowledgment not saved',detail);}} onSave={async(name, image) => { if (live) { const log = cloud.logs.find(v => v.shift_id === selected.id); if (log) await cloud.acknowledge(log.id, name, image); } else { if (!['Eleanor Vance', 'Arthur Vance'].includes(name)) return; setData(s => ({ ...s, signatures: { ...s.signatures, [chosen]: { name, image, at: new Date().toISOString() } } })); } setModal('');toast('Visit acknowledgment saved',live?'Saved to the shared care record.':'Saved locally in this demo.'); }} /></div>}
        {modal === 'Family sign-off receipt' && signatures[chosen] && <div className="space-y-4"><Badge>{live ? 'Acknowledgment securely recorded' : 'Visit acknowledged locally'}</Badge><h3 className="font-serif text-xl">{signatures[chosen].name}</h3><p className="text-sm text-slate-600">{selected ? friendlyDate(selected.date) : 'Care'} visit · Signed {new Date(signatures[chosen].at).toLocaleString()}</p><p className="text-sm leading-6 text-slate-600">{live ? 'Saved to the shared care record. This does not authorize a real payment.' : 'Your acknowledgment is saved in this browser. It does not authorize a real payment.'}</p><Button onClick={() => setModal('')}>Done <Icon name="check" /></Button></div>}
        {modal === 'On-call RN & dispatch' && <UrgentSupport key="family" audience="family" name={live ? cloud.profile?.full_name || 'Family member' : 'Eleanor Vance'} onComplete={(title, detail) => { setModal(''); toast(title, detail); }} />}
        {modal === 'Client Rights & OHCQ Hotline' && <div className="space-y-5 text-sm leading-6"><p>Clients have the right to dignity, privacy, participation in care planning, clear billing information, and to raise concerns without retaliation. This summary is not a substitute for the agency’s signed Client Rights disclosure.</p><p>Maryland Office of Health Care Quality (OHCQ) accepts care-quality complaints. Use its official complaints page for the current program-specific hotline and reporting options.</p><a href="https://health.maryland.gov/ohcq/Pages/Complaints.aspx" target="_blank" rel="noreferrer" className={`flex min-h-12 items-center justify-between rounded-xl bg-navy p-4 font-semibold text-white ${focus}`}>OHCQ complaints & hotline directory <Icon name="arrow" /></a><p className="text-sm text-slate-600">External Maryland government resource · For emergencies, call 911. {live?'This app does not submit a complaint; use the official OHCQ process linked above.':'No complaint is submitted from this demo.'}</p></div>}
      </Sheet>}
    </div>
  </div>;
}
function Button({ children, onClick, secondary = false, type = 'button', disabled = false }: { children: React.ReactNode; onClick?: () => void; secondary?: boolean; type?: 'button' | 'submit'; disabled?: boolean }) {
  return <button disabled={disabled} type={type} onClick={onClick} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-[.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 ${focus} ${secondary ? 'border border-slate-200 bg-white text-navy' : 'bg-gold text-navy'}`}>{children}</button>;
}
function Badge({ children, kind = 'green' }: { children: React.ReactNode; kind?: 'green' | 'gold' | 'red' | 'amber' | 'slate' }) {
  const colors = { green: 'bg-emerald-50 text-emerald-800', gold: 'bg-[#f8f1dd] text-[#795b0c]', red: 'bg-red-50 text-red-800', amber: 'bg-amber-50 text-amber-800', slate: 'bg-slate-200 text-slate-900' };
  return <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${colors[kind]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{children}</span>;
}
function Sheet({ title, close, children, fullHeight = false, desktopPanel = false }: { title: string; close: () => void; children: React.ReactNode; fullHeight?: boolean; desktopPanel?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), id = useId();
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root'), wasInert = root?.inert;
    const overflow = document.body.style.overflow;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,[tabindex="0"]') || []).filter(item => item.getClientRects().length && !item.closest('[inert]'));
    (items()[0] || ref.current)?.focus();
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); }
      if (event.key === 'Tab') {
        const all = items(), first = all[0], last = all[all.length - 1];
        if (!first) { event.preventDefault(); ref.current?.focus(); }
        else if (event.shiftKey && (document.activeElement === first || !ref.current?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !ref.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', listener);
    return () => { document.removeEventListener('keydown', listener); if (root) root.inert = wasInert || false; document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, []);
  return createPortal(<div className={`fixed inset-0 z-50 flex bg-navy/60 backdrop-blur-sm ${desktopPanel ? 'items-end justify-end sm:items-stretch' : 'items-end justify-center sm:items-center sm:p-6'}`} onClick={event => { if (event.target === event.currentTarget) close(); }}><div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className={`w-full overflow-y-auto overscroll-contain bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl outline-none sm:p-8 ${desktopPanel ? 'max-h-[100dvh] rounded-t-2xl sm:max-w-xl sm:rounded-none' : `max-h-[calc(100dvh-24px)] rounded-t-3xl sm:rounded-3xl ${fullHeight ? 'sm:max-w-3xl' : 'sm:max-w-2xl'}`}`}><div className="mb-6 flex items-center justify-between gap-3"><h2 id={id} className="font-serif text-2xl font-semibold">{title}</h2><button type="button" aria-label="Close dialog" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 ${focus}`} onClick={close}><Icon name="close" /></button></div>{children}</div></div>, document.body);
}
function Signature({ onSave, onError, role, defaultName = '', submitLabel }: { onSave: (name: string, image: string) => void | Promise<void>; onError?: (detail: string) => void; role: Role; defaultName?: string; submitLabel?: string }) {
  const live = useBackend().mode === 'live';
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);
  const [submitting, setSubmitting] = useState(false), [error, setError] = useState('');
  return <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (submitting) return; setSubmitting(true); setError(''); try { await onSave(String(new FormData(e.currentTarget).get('signer')).trim(), signed ? canvas.current?.toDataURL('image/png') || '' : ''); } catch (cause) { const detail=cloudError(cause);setError(detail);onError?.(detail); } finally { setSubmitting(false); } }}>
    <Badge kind="gold">{role === 'cna' ? 'Client / Responsible Party' : 'Charge Nurse / Supervisor'}</Badge>
    <p className="text-sm leading-6 text-slate-600">Review the visit, then draw a touch signature or type your full name as an accessible signature. {live ? 'This acknowledgment is saved to the authorized care record.' : 'This demo acknowledgment is saved only on this device.'}</p>
    <label className="grid gap-2 text-sm font-medium">Signer’s full name<input required name="signer" defaultValue={defaultName} readOnly={Boolean(defaultName)} className={field} placeholder="Full name" /></label>
    <canvas ref={canvas} width={640} height={240} aria-label="Draw signature using touch or pointer; typing your name is an accessible alternative" className="h-32 w-full touch-none rounded-xl border border-dashed border-slate-300 bg-slate-50"
      onPointerDown={e => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); const ctx = canvas.current?.getContext('2d'); if (ctx) { ctx.beginPath(); ctx.moveTo((e.clientX - r.left) * 640 / r.width, (e.clientY - r.top) * 240 / r.height); } }}
      onPointerMove={e => { if (!drawing.current) return; const r = e.currentTarget.getBoundingClientRect(); const ctx = canvas.current?.getContext('2d'); if (ctx) { ctx.strokeStyle = '#0A2240'; ctx.lineWidth = 3; ctx.lineTo((e.clientX - r.left) * 640 / r.width, (e.clientY - r.top) * 240 / r.height); ctx.stroke(); setSigned(true); } }}
      onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
    <button type="button" className={`min-h-11 text-sm underline ${focus}`} onClick={() => { canvas.current?.getContext('2d')?.clearRect(0, 0, 640, 240); setSigned(false); }}>Clear signature{signed ? ' · Drawn' : ''}</button>
    <label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 accent-navy" />I confirm this visit record and consent to this {live ? 'electronic' : 'demo'} signature.</label>
    {error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}
    <Button type="submit" disabled={submitting}>{submitting ? 'Saving acknowledgment…' : submitLabel || (role === 'cna' ? 'Submit Verified EVV Visit' : 'Sign & submit timecard')} <Icon name="check" /></Button>
  </form>;
}
function download(name: string, content: string) { const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); }

function CheckInQR({ value }: { value: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(value); qr.make();
  const size = qr.getModuleCount();
  return <svg role="img" aria-label="Scannable demo employee badge. Encodes prototype identity only, not verified credentials." viewBox={`0 0 ${size + 8} ${size + 8}`} className="mx-auto h-48 w-48 shrink-0 rounded-xl bg-white p-2" shapeRendering="crispEdges">
    <rect width={size + 8} height={size + 8} fill="white" />
    {Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => qr.isDark(row, col) ? <rect key={`${row}-${col}`} x={col + 4} y={row + 4} width="1" height="1" fill="#0A2240" /> : null))}
  </svg>;
}
function Geofence({ role, onStart, override = false }: { role: Role; onStart: () => void; override?: boolean }) {
  const [slide, setSlide] = useState(0);
  const [checked, setChecked] = useState(Date.now());
  const [inside, setInside] = useState(true);
  const finish = () => { if (slide >= 95 && inside) onStart(); else setSlide(0); };
  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
    <div className="relative h-44 overflow-hidden bg-[#e9eee9]">
      <svg role="img" aria-label={`Illustrative geofence map showing your simulated position ${inside ? 'inside' : 'outside'} a 150 foot residence zone`} viewBox="0 0 360 180" className="h-full w-full">
        <rect width="360" height="180" fill="#e8eee8" /><path d="M0 30h360M0 145h360M50 0v180M285 0v180" stroke="white" strokeWidth="18" /><path d="m0 85 360 20" stroke="#fff" strokeWidth="13" />
        <path d="M75 15h60v40H75zm135 115h50v40h-50zM300 18h45v43h-45z" fill="#d6dfd5" />
        <circle cx="180" cy="85" r="62" fill="#15803d" fillOpacity=".09" stroke="#15803d" strokeDasharray="5 4" />
        <rect x="165" y="69" width="29" height="27" rx="3" fill="#0A2240" /><path d="m160 70 20-16 20 16" fill="#0A2240" /><path d="M177 96V82h8v14" fill="#c59b27" />
        <circle cx={inside ? 209 : 315} cy="111" r="11" fill="white" /><circle cx={inside ? 209 : 315} cy="111" r="7" fill="#0A2240" />
      </svg>
      <span className="absolute left-3 top-3 rounded-md bg-white px-2 py-1 text-xs font-semibold shadow-sm">Simulated location · Not live GPS</span>
      <span className="absolute bottom-3 left-3 rounded-md bg-white px-2 py-1 text-xs">150 ft geofence</span>
    </div>
    <div className="space-y-4 p-4">
      <Badge kind={override ? 'amber' : inside ? 'green' : 'red'}>{override ? 'Supervisor GPS override · Demo approved' : inside ? 'Within authorized zone' : 'Outside authorized zone'}</Badge>
      <h2 className="font-serif text-lg font-medium leading-6">{inside ? 'Within 150 ft of' : 'Move closer to'} {role === 'cna' ? 'Arthur Vance Residence — Bowie, MD' : 'Chesapeake Ridge — Annapolis, MD'}</h2>
      <p className="text-sm leading-6 text-slate-600">Demo fix checked {new Date(checked).toLocaleTimeString()} · {override ? 'GPS unavailable; training override recorded.' : '12m accuracy.'} No device location is collected.</p>
      <div className="flex gap-2"><button className={`min-h-11 flex-1 rounded-lg bg-slate-100 px-2 text-sm ${focus}`} onClick={() => setChecked(Date.now())}>Refresh demo fix</button><button aria-pressed={!inside} className={`min-h-11 flex-1 rounded-lg border border-slate-200 px-2 text-sm ${focus}`} onClick={() => { setInside(!inside); setSlide(0); }}>Test {inside ? 'outside' : 'inside'} zone</button></div>
      <label className={`block rounded-xl border p-3 ${inside ? 'border-[#d9bd68] bg-[#faf4e2]' : 'border-slate-200 bg-slate-100'}`}>
        <span className="mb-2 flex items-center justify-between text-sm font-semibold"><span>{inside ? 'Slide to clock in' : 'Clock-in blocked outside zone'}</span><Icon name="arrow" /></span>
        <input aria-label="Slide to clock in. Drag to the right or press End, then release." type="range" min="0" max="100" value={slide} disabled={!inside} onChange={e => setSlide(Number(e.target.value))} onPointerUp={finish} onKeyUp={finish} className={`h-12 w-full cursor-pointer accent-navy ${focus}`} />
      </label>
      <p className="text-sm text-slate-600">Keyboard: focus slider, press End, then release.</p>
    </div>
  </section>;
}

type FacilityTab = 'overview' | 'post-shift' | 'roster' | 'timecards' | 'billing';
type FacilityShift = { id: string; name: string; role: string; unit: string; window: string; date: string; startsAt?: string; endsAt?: string; status: 'active' | 'confirmed' | 'open' | 'completed' | 'approved' | 'cancelled'; urgent?: boolean; rate: number; clockIn?: string; clockOut?: string; autoClockedOut?: boolean; calledOut?: boolean; previousName?: string; coverageSource?: 'PENDING'|'FLOATING'|'LIVE_FEED' };
type FacilityTimecard = { id: string; name: string; role: string; unit: string; date: string; start: number; end: number; meal: number; rate: number; approved?: string; note?: string; invoice?: 'paid' | 'due'; autoClockedOut?: boolean };
const facilityTabs: { path: FacilityTab; label: string; icon: string }[] = [
  { path: 'overview', label: 'Overview', icon: 'Home' },
  { path: 'post-shift', label: 'Post Shift', icon: 'plus' },
  { path: 'roster', label: 'Roster & Audit', icon: 'Credentials' },
  { path: 'timecards', label: 'Timecards', icon: 'EVV' },
  { path: 'billing', label: 'Billing', icon: 'file' },
];
const facilityStaff = [
  { name: 'David Mensah, BSN, RN', role: 'RN', initials: 'DM', unit: 'Sub-Acute Rehab Unit', license: 'RN-DEMO-1086' },
  { name: 'Amara Okafor, CNA', role: 'CNA', initials: 'AO', unit: 'Memory Care Wing', license: 'CNA-DEMO-1042' },
  { name: 'Nadia Brooks, LPN', role: 'LPN', initials: 'NB', unit: 'Long-Term Care', license: 'LPN-DEMO-1092' },
  { name: 'Grace Adebayo, GNA', role: 'GNA', initials: 'GA', unit: 'Skilled Nursing Unit', license: 'GNA-DEMO-1064' },
  { name: 'Samuel Cole, CNA', role: 'CNA', initials: 'SC', unit: 'Memory Care Wing', license: 'CNA-DEMO-1071' },
];
const facilityRates: Record<string, number> = { RN: 74, LPN: 53, CNA: 33.5 };
const facilityHours = (t: FacilityTimecard) => Math.max(0, (t.end - t.start - t.meal) / 60);
const facilityMoney = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
function facilitySeed() {
  const today = dateKey(new Date());
  const roster: FacilityShift[] = facilityStaff.map((s, i) => ({
    id: `staff-${i}`, name: s.name, role: s.role, unit: s.unit, date: today,
    window: i === 1 ? '3:00 PM–11:30 PM' : '7:00 AM–3:30 PM',
    status: i === 1 ? 'confirmed' : 'active', rate: facilityRates[s.role] || 33.5,
  }));
  roster.splice(2, 0, { id: 'urgent-1', name: 'Open Urgent Need', role: 'RN', unit: 'Med-Surg / Telemetry', date: today, window: '11:00 PM–7:30 AM', status: 'open', urgent: true, rate: 78 });
  const timecards: FacilityTimecard[] = facilityStaff.slice(0, 4).map((s, i) => ({
    id: `card-${i}`, name: s.name, role: s.role, unit: s.unit,
    date: dateKey(shiftedDate(new Date(), -1 - i)), start: 418, end: 930, meal: 30,
    rate: facilityRates[s.role] || 33.5, ...(i > 1 ? { approved: new Date().toISOString(), invoice: i === 2 ? 'paid' as const : 'due' as const } : {}),
  }));
  return { roster, timecards, messages: [] as { body: string; at: string }[] };
}
type FacilityState = ReturnType<typeof facilitySeed>;
function loadFacility(): FacilityState {
  try { const saved = JSON.parse(localStorage.getItem('orellis-facility-demo-v1') || 'null'); if (saved && Array.isArray(saved.roster) && Array.isArray(saved.timecards) && Array.isArray(saved.messages)) return saved; } catch { /* Use synthetic defaults. */ }
  return facilitySeed();
}
function FacilityPostingCalendar({ from, to, minimumDate, days, skipped, onFrom, onTo, onToggle, onSelectAll, disabled }: {
  from: string; to: string; minimumDate: string; days: string[]; skipped: string[];
  onFrom: (date: string) => void; onTo: (date: string) => void; onToggle: (date: string) => void;
  onSelectAll: () => void; disabled: boolean;
}) {
  return <fieldset disabled={disabled} className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
    <legend className="px-1 text-sm font-semibold">Shift dates · Eastern Time</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid min-w-0 gap-2 text-sm font-semibold">From<input type="date" required min={minimumDate} value={from} onChange={e => onFrom(e.target.value)} className={`${field} min-w-0`} /></label>
      <label className="grid min-w-0 gap-2 text-sm font-semibold">To<input type="date" required min={from || minimumDate} max={lastFacilityShiftDay(from)} value={to} onChange={e => onTo(e.target.value)} className={`${field} min-w-0`} /></label>
    </div>
    <p className="text-sm leading-6 text-slate-600">All days in the range are included at first. Tap any day to skip it, or tap it again to add it back. Choose up to {facilityPostingLimits.rangeDays} calendar days.</p>
    {days.length > 0 && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm font-semibold">{days.length - skipped.length} of {days.length} {days.length === 1 ? 'day' : 'days'} selected</p>
        {skipped.length > 0 && <button type="button" onClick={onSelectAll} className={`min-h-11 rounded-lg px-2 text-sm font-semibold underline underline-offset-4 ${focus}`}>Select all days</button>}
      </div>
      <div role="group" aria-label="Days to post shifts" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {days.map(day => {
          const selected = !skipped.includes(day);
          const label = friendlyDate(new Date(`${day}T12:00:00`));
          return <button key={day} type="button" aria-label={label} aria-pressed={selected} onClick={() => onToggle(day)} className={`min-h-14 rounded-xl border px-2 py-2 text-sm ${focus} ${selected ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-slate-50 text-navy'}`}>
            <span className="block font-semibold">{label}</span><span className="block">{selected ? 'Included' : 'Skipped'}</span>
          </button>;
        })}
      </div>
    </>}
  </fieldset>;
}

function FacilityApp({ onExit }: { onExit: () => void }) {
  const cloud = useBackend(), live = cloud.mode === 'live';
  const facilityNow=useLiveClock(60000);
  const [tab, setTab] = useState<FacilityTab>(() => facilityTabs.find(t => window.location.pathname === `/facility/${t.path}`)?.path || 'overview');
  const [demoData, setData] = useState<FacilityState>(() => live ? { roster: [], timecards: [], messages: [] } : loadFacility());
  const facilityAssignments=cloud.facilityManagers.filter(item=>item.profile_id===cloud.profile?.id&&item.active);
  const authorizedIds=new Set(facilityAssignments.map(item=>item.facility_id));
  const authorizedFacilities=cloud.facilities.filter(item=>authorizedIds.has(item.id)||item.don_user_id===cloud.profile?.id);
  const [selectedFacilityId,setSelectedFacilityId]=useState('');
  const facility=authorizedFacilities.find(item=>item.id===selectedFacilityId)||authorizedFacilities[0];
  const facilityAssignment=facilityAssignments.find(item=>item.facility_id===facility?.id);
  const managerRole=facilityAssignment?.manager_title||cloud.profile?.title_badge||'Facility manager / DON';
  const assignedShifts = cloud.shifts.filter(s => s.facility_id === facility?.id);
  const staff = live ? cloud.team.filter(p => assignedShifts.some(s => s.assignee_id === p.id)).map(p => ({
    id: p.id, name: p.full_name, role: p.role === 'clinician_rn' ? 'RN' : 'CNA', initials: p.full_name.split(' ').map(n => n[0]).join('').slice(0, 2),
    unit: assignedShifts.find(s => s.assignee_id === p.id)?.unit || '', license: cloud.credentials.find(c => c.staff_id === p.id && c.license_number)?.license_number || 'Not recorded',
  })) : facilityStaff;
  const data: FacilityState = live ? {
    roster: assignedShifts.map(s => {const log=cloud.logs.find(l=>l.shift_id===s.id);return { id: s.id, name: cloud.team.find(p => p.id === s.assignee_id)?.full_name || (s.assignee_id ? 'Assigned clinician' : s.call_out_reason ? 'Replacement coverage pending' : 'Open Urgent Need'), role: s.role_required, unit: s.unit, date: s.shift_date, startsAt:s.starts_at,endsAt:s.ends_at, window: `${s.start_time}–${s.end_time}`, status: s.status as FacilityShift['status'], urgent: s.urgent, rate: Number(s.bill_rate), clockIn:log?.started_at,clockOut:log?.ended_at||undefined,autoClockedOut:log?.auto_clocked_out, calledOut:Boolean(s.call_out_reported_at||s.call_out_reason), previousName:cloud.team.find(p=>p.id===s.previous_staff_id)?.full_name, coverageSource:s.call_out_coverage_source||undefined };}),
    timecards: assignedShifts.flatMap(s => {
      const log = cloud.logs.find(l => l.shift_id === s.id && l.ended_at);
      if (!log || !(['completed', 'approved'].includes(s.status) || log.auto_clocked_out)) return [];
      const meal = log.auto_meal_minutes ?? log.meal_break_minutes;
      return [{ id: s.id, name: cloud.team.find(p => p.id === s.assignee_id)?.full_name || 'Assigned clinician', role: s.role_required, unit: s.unit, date: s.shift_date, start: 0, end: timecardHours(log,s)*60+meal, meal, rate: Number(s.bill_rate), approved: s.status === 'approved' ? s.approved_at || 'Recorded' : undefined, note: s.approval_note, autoClockedOut: log.auto_clocked_out }];
    }), messages: [],
  } : demoData;
  const [search, setSearch] = useState('');
  const [person, setPerson] = useState<(typeof facilityStaff)[number] | null>(null);
  const [dispatch, setDispatch] = useState(false);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [org, setOrg] = useState('Skilled Nursing (SNF)');
  const [needed, setNeeded] = useState('RN');
  const [unit, setUnit] = useState('');
  const postingToday = marylandDateKey(new Date(facilityNow));
  const [date, setDate] = useState(postingToday);
  const [toDate, setToDate] = useState(postingToday);
  const [skippedDates, setSkippedDates] = useState<string[]>([]);
  const [staffNeeded, setStaffNeeded] = useState('1');
  const [startTime,setStartTime]=useState('07:00'),[endTime,setEndTime]=useState('15:30');
  const [urgent, setUrgent] = useState(true);
  const [customRate, setCustomRate] = useState('');
  const [editingShiftId,setEditingShiftId]=useState('');
  const posting = useRef(false);
  const rangeDays = shiftDateRange(date, editingShiftId ? date : toDate);
  const skippedInRange = editingShiftId ? [] : skippedDates.filter(day => rangeDays.includes(day));
  const postingDates = includedFacilityShiftDays(rangeDays, skippedInRange);
  const openingCount = facilityOpeningCount(postingDates, editingShiftId ? 1 : Number(staffNeeded));
  const [shiftSection,setShiftSection]=useState<'posted'|'picked'|'coverage'|'uncovered'>('posted');
  const [shiftPeriod,setShiftPeriod]=useState<'week'|'month'>('week');
  const [shiftFromFilter,setShiftFromFilter]=useState(''),[shiftToFilter,setShiftToFilter]=useState('');
  const [queue, setQueue] = useState<'pending' | 'approved'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const scroll = useRef<HTMLDivElement>(null);
  const rates: Record<string, number> = live ? { RN: Number(facility?.rn_bill_rate || 0), LPN: Number(facility?.lpn_bill_rate || 0), CNA: Number(facility?.cna_bill_rate || 0) } : facilityRates;
  const rate = (rates[needed] || Number(customRate)) + (urgent ? 4 : 0);
  const pending = data.timecards.filter(t => !t.approved);
  const approved = data.timecards.filter(t => t.approved);
  const unbilled = approved.filter(t => !t.invoice);
  const facilityFinancialEntries: FinancialEntry[] = data.timecards.filter(t=>!live || !t.autoClockedOut || t.approved).map(t=>({
    id:t.id,date:t.date,label:`${t.role} · ${t.unit}`,detail:t.name,hours:facilityHours(t),rate:t.rate,amount:facilityHours(t)*t.rate,
  })).filter(entry=>entry.hours>0&&entry.rate>0);
  const historicalCoverage = [{ filled: 197, requested: 200 }];
  const addedRequests = data.roster.filter(s => s.id.startsWith('request-')).length;
  const filteredStaff = staff.filter(s => `${s.name} ${s.unit} ${s.role}`.toLowerCase().includes(search.toLowerCase()));
  const now=new Date(),todayKey=dateKey(now),weekStart=shiftedDate(now,-((now.getDay()+6)%7));
  const periodEnd=shiftPeriod==='week'?dateKey(shiftedDate(weekStart,6)):dateKey(new Date(now.getFullYear(),now.getMonth()+1,0));
  const periodStart=shiftPeriod==='week'?dateKey(weekStart):dateKey(new Date(now.getFullYear(),now.getMonth(),1));
  const isPastUncovered=(shift:FacilityShift)=>{
    if(!['open','confirmed'].includes(shift.status))return false;
    const startPassed=live?Date.parse(shift.startsAt||'')<=facilityNow:shift.date<todayKey;
    return startPassed&&(shift.status==='open'||!shift.clockIn);
  };
  const isPicked=(shift:FacilityShift)=>['active','confirmed','completed','approved'].includes(shift.status)&&!isPastUncovered(shift);
  const customCoverageRange=Boolean(shiftFromFilter||shiftToFilter);
  const calendarShifts=data.roster.filter(shift=>customCoverageRange
    ? (!shiftFromFilter||shift.date>=shiftFromFilter)&&(!shiftToFilter||shift.date<=shiftToFilter)
    : shift.date>=periodStart&&shift.date<=periodEnd);
  const scheduledEndPassed=(shift:FacilityShift)=>live&&Boolean(shift.endsAt)&&Date.parse(shift.endsAt!)<facilityNow;
  const inProgress=(shift:FacilityShift)=>Boolean(shift.clockIn&&!shift.clockOut&&!scheduledEndPassed(shift));
  const coverageShifts=calendarShifts.filter(shift=>shift.status!=='cancelled'&&(!live||!scheduledEndPassed(shift)));
  const active=coverageShifts.filter(inProgress).length;
  const filled=coverageShifts.filter(shift=>inProgress(shift)||isPicked(shift)).length;
  const fillRate=live?coverageShifts.length?filled/coverageShifts.length*100:0:historicalCoverage.reduce((n,r)=>n+r.filled,0)/(historicalCoverage.reduce((n,r)=>n+r.requested,0)+addedRequests)*100;
  const sectionShifts=calendarShifts.filter(shift=>
    shiftSection==='posted'?shift.status!=='cancelled':
    shiftSection==='picked'?isPicked(shift):
    shiftSection==='coverage'?shift.status==='open'&&!isPastUncovered(shift):
    isPastUncovered(shift)
  );
  const shiftSectionCounts={
    posted:calendarShifts.filter(shift=>shift.status!=='cancelled').length,
    picked:calendarShifts.filter(isPicked).length,
    coverage:calendarShifts.filter(shift=>shift.status==='open'&&!isPastUncovered(shift)).length,
    uncovered:calendarShifts.filter(isPastUncovered).length,
  };
  useEffect(() => {
    if (live) return;
    try { localStorage.setItem('orellis-facility-demo-v1', JSON.stringify(demoData)); } catch { setError('Browser storage unavailable. Changes will last only while this preview is open.'); }
  }, [demoData, live]);
  useEffect(()=>{
    if(!live||!authorizedFacilities.length)return;
    if(!authorizedFacilities.some(item=>item.id===selectedFacilityId))setSelectedFacilityId(authorizedFacilities[0].id);
  },[live,selectedFacilityId,authorizedFacilities.map(item=>item.id).join(',')]);
  useEffect(() => {
    const pop = () => { const route = facilityTabs.find(t => window.location.pathname === `/facility/${t.path}`); if (route) setTab(route.path); else onExit(); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [onExit]);
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }); }, [tab]);
  function navigate(next: FacilityTab) {
    setTab(next); setPerson(null); setDispatch(false);
    window.history.pushState({}, '', `/facility/${next}`);
  }
  function notify(title: string, detail = 'Facility demo only · Saved in this browser. No live dispatch or billing action.') {
    setFeedback(`${title} ${detail}`);
    toast(title, detail);
  }
  async function pdf(title: string, lines: string[], filename: string, onSuccess?: () => void, onFailure?: () => void) {
    setBusy(true); setError('');
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF();
      await addOrellisDocumentHeader(doc);
      doc.setTextColor(10, 34, 64); doc.setFontSize(10); doc.text(live ? 'DATABASE SUMMARY - NOT INDEPENDENT COMPLIANCE VERIFICATION' : 'SAMPLE / DEMO ONLY - NOT VERIFIED OR PAYABLE', 18, 52);
      doc.setFontSize(14); doc.text(title, 18, 65);
      doc.setFontSize(11);
      let y = 77;
      for (const line of [live?`${facility?.facility_name||'Authorized facility'} - ${facility?.city||'Location not recorded'}, ${facility?.state||'MD'}`:'Chesapeake Ridge Rehab & Nursing - Annapolis, MD', `Prepared ${new Date().toLocaleString()}`, ...lines]) {
        const wrapped = doc.splitTextToSize(line, 172);
        if (y + wrapped.length * 6 > 275) { doc.addPage(); await addOrellisDocumentHeader(doc); y = 54; }
        doc.text(wrapped, 18, y); y += wrapped.length * 6 + 4;
      }
      downloadPdf(new File([doc.output('blob')], filename, { type: 'application/pdf' }));
      onSuccess?.();
      notify(live?'Facility PDF downloaded':'Sample PDF downloaded', live?'The PDF uses the authenticated facility and visible database records. It is not independent compliance verification.':'Review the demo watermark. This is not an agency-verified packet or payable invoice.');
    } catch { const detail='Unable to create PDF. Please try again.';setError(detail);onFailure?.();toast('PDF not created',detail); } finally { setBusy(false); }
  }
  const audit = (staff: (typeof facilityStaff)[number]) => live ? cloud.credentials.filter(c => c.staff_id === ('id' in staff ? staff.id : '')).map(c => ({
    label: c.kind, value: `${c.status.toUpperCase()}${c.license_number ? ` · ${c.license_number}` : ''}`,
    detail: `Expires: ${c.expires_on || 'Not recorded'} · Reviewed by: ${c.verified_by || 'Not recorded'} · Record updated: ${c.created_at ? new Date(c.created_at).toLocaleString() : 'Not recorded'}. No primary-source timestamp is provided by this schema.`,
  })) : [
    { label: 'Maryland Board of Nursing', value: `${staff.license} · Active sample`, detail: 'Primary-source verification: Dec 1, 2026 · 9:10 AM ET (simulated)' },
    { label: 'Maryland CJIS & FBI', value: 'Clearance on file · Sample badge', detail: 'Sample reviewed: Nov 12, 2026. No real criminal record queried.' },
    { label: 'Annual TB / QuantiFERON', value: 'Negative · Sample screening', detail: 'Screened Sep 15, 2026 · Renewal Sep 15, 2027' },
    { label: 'AHA BLS / CPR', value: 'Current · Sample certification', detail: 'Expiration: Oct 31, 2027' },
    { label: 'Clinical skills & competency', value: 'Signed attestation · Sample', detail: 'Annual checklist: Nov 20, 2026 · Agency reviewer (demo)' },
  ];
  const clock = (minutes: number) => `${Math.floor(minutes / 60) % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${minutes >= 720 ? 'PM' : 'AM'}`;
  function resetPostingDates(day = postingToday) {
    setDate(day);setToDate(day);setSkippedDates([]);setStaffNeeded('1');
  }
  function changePostingRange(from: string, to: string) {
    const days = shiftDateRange(from, to);
    setDate(from);setToDate(to);setSkippedDates(previous => previous.filter(day => days.includes(day)));
    setError('');
  }
  function showPostedDates(dates: string[]) {
    setShiftSection('posted');setShiftFromFilter(dates[0]);setShiftToFilter(dates[dates.length-1]);
    navigate('overview');
  }
  function editPostedShift(id:string){
    const shift=cloud.shifts.find(item=>item.id===id);
    if(!shift)return;
    const incentive=shift.urgent?4:0;
    setEditingShiftId(id);setNeeded(shift.role_required);setUnit(shift.unit);resetPostingDates(shift.shift_date);
    setStartTime(shift.start_time.slice(0,5));setEndTime(shift.end_time.slice(0,5));setUrgent(shift.urgent);
    setCustomRate(String(Math.max(0,Number(shift.bill_rate)-incentive)));
    setError('');navigate('post-shift');
  }
  function cancelPostedShift(id:string){
    if(!window.confirm('Cancel this open shift and remove it from the clinician live feed?'))return;
    setBusy(true);setError('');
    void cloud.managePostedShift(id,null).then(()=>notify('Shift request cancelled','The open shift was removed from the clinician live feed.')).catch(cause=>setError(cloudError(cause))).finally(()=>setBusy(false));
  }
  function rosterCard(s: FacilityShift) {
    const picked=isPicked(s),pastUncovered=isPastUncovered(s),awaiting=s.status==='open'&&!pastUncovered,clockedIn=inProgress(s),autoClosePending=Boolean(s.clockIn&&!s.clockOut&&scheduledEndPassed(s));
    const missedClaim=pastUncovered&&s.status==='confirmed';
    return <article key={s.id} className={`relative rounded-2xl border p-4 transition-colors ${picked?'border-emerald-300 bg-emerald-50/70':pastUncovered?'border-slate-800 bg-slate-700 text-white':awaiting?'border-red-300 bg-red-50/80':'border-slate-200 bg-white'}`}>
      {awaiting&&<span className="absolute right-4 top-4 flex h-4 w-4 items-center justify-center rounded-full border-2 border-dotted border-red-600 shadow-[0_0_14px_rgba(220,38,38,.75)]" aria-label="Awaiting clinician pickup"><span className="absolute h-3 w-3 animate-ping rounded-full bg-red-400 opacity-70"/><span className="relative h-2 w-2 rounded-full bg-red-700"/></span>}
      <div className="flex items-start gap-3">{s.status === 'open' ? <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${pastUncovered?'bg-slate-600 text-slate-100':'bg-red-50 text-red-800'}`}><Icon name="bolt" /></span> : <Avatar name={s.name} />}<div className="min-w-0"><h3 className="text-sm font-semibold">{s.name}</h3><p className={`mt-1 text-sm ${pastUncovered?'text-slate-200':'text-slate-600'}`}>{s.unit}</p></div></div>
      <p className={`mb-3 mt-3 text-sm ${pastUncovered?'text-slate-200':'text-slate-600'}`}>{s.date === dateKey(new Date()) ? 'Today' : s.date} · {s.window}</p>
      <Badge kind={pastUncovered||autoClosePending?'slate':picked?'green':'red'}>{live ? clockedIn ? `Clocked In (${new Date(s.clockIn!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })})` : s.autoClockedOut ? 'Auto-closed · Supervisor review' : autoClosePending ? 'Scheduled end passed · No clock-out recorded' : missedClaim ? 'Past · Uncovered · No clock-in' : pastUncovered ? 'Past · Uncovered' : s.status === 'open' ? `Awaiting pickup${s.urgent ? ' · Urgent priority' : ''}` : s.status.toUpperCase() : s.status === 'active' ? 'Clocked In (6:58 AM)' : s.status === 'confirmed' ? 'Confirmed — COMAR Packet Verified' : `Dispatching${s.urgent ? ' (+$4/hr Bonus)' : ''}`}</Badge>
      {missedClaim&&<p className="mt-3 text-sm leading-6 text-slate-200">This claimed shift passed its start time without a recorded clock-in, so the clinician is no longer shown as active coverage.</p>}
      {live&&s.calledOut&&<div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950"><p className="font-semibold">Primary clinician called out{s.previousName?` · ${s.previousName}`:''}</p><p>{s.coverageSource==='FLOATING'?`Floating clinician promoted · ${s.name}`:s.coverageSource==='LIVE_FEED'?`Replacement confirmed from live shift feed · ${s.name}`:'Coverage pending on live shift feed'}</p></div>}
      {live&&s.status==='open'&&<div className="mt-3 grid grid-cols-2 gap-2"><Button secondary disabled={busy} onClick={()=>editPostedShift(s.id)}>Edit posted shift</Button><Button secondary disabled={busy} onClick={()=>cancelPostedShift(s.id)}>Cancel posted shift</Button></div>}
      {s.id.startsWith('request-') && <p className="mt-2 text-sm text-slate-600">{s.role} · {facilityMoney(s.rate)}/hr · Local request</p>}
    </article>;
  }
  return <div className="flex min-h-dvh w-full overflow-x-hidden bg-[#f4f6f9] font-sans text-navy"><div className={mobileFrame}>
    <WorkspaceNavigation items={facilityTabs.map(t=>({value:t.path,label:t.label,icon:t.icon,count:t.path==='timecards'?pending.length:undefined}))} active={tab} onNavigate={navigate} name={live?cloud.profile?.full_name||'Facility manager':'Marcus Sterling'} role={live?managerRole:'Director of Nursing'} onSupport={()=>setDispatch(true)} onExit={onExit}/>
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4">
      <AnimatedBrandMark /><Avatar name={live ? cloud.profile?.full_name || 'Facility manager' : 'Marcus Sterling'} size="sm" /><div className="min-w-0 flex-1"><p className="truncate font-serif text-sm font-semibold">{live ? cloud.profile?.full_name || 'Facility manager' : 'Marcus Sterling, DON'}</p><p className="truncate text-sm text-slate-600">{live ? managerRole : 'Director of Nursing'}</p></div>
      <NotificationCenter name={live?cloud.profile?.full_name||'Facility manager':'Marcus Sterling'} badge={live?managerRole:'Director of Nursing'} audience="facility" viewKey={tab} activeContext={facility?.id} onNotificationAction={kind=>navigate(kind.includes('TIMECARD')?'timecards':'overview')}/>
      <button aria-label="Maryland agency staffing support" onClick={() => setDispatch(true)} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-[#e9ce81] ${focus}`}><Icon name="phone" /></button>
    </header>
    <div ref={scroll} role="main" className="workspace-content mx-auto min-h-0 w-full max-w-5xl flex-1 overflow-y-auto overscroll-contain px-5 pb-7 pt-5 sm:px-8 sm:pt-8">
      <WorkspacePageHeading section={facilityTabs.find(t=>t.path===tab)?.label||tab} role="Facility workspace"/>
      <WorkspaceMotionControls/>
      <div className="mb-5 flex items-center justify-between gap-2"><Badge kind="gold">FACILITY PARTNER · {live ? 'LIVE' : 'DEMO'}</Badge><button onClick={onExit} className={`min-h-11 text-xs font-semibold underline underline-offset-4 ${focus}`}>Switch role</button></div>
      {live && <div className="mb-4 space-y-3"><ConnectionStatus />{authorizedFacilities.length>1&&<label className="block space-y-2 text-sm font-semibold"><span>Working facility</span><select disabled={busy} className={field} value={facility?.id||''} onChange={event=>{setSelectedFacilityId(event.target.value);setEditingShiftId('');setError('');}}>{authorizedFacilities.map(item=><option value={item.id} key={item.id}>{item.facility_name} · {item.facility_type}</option>)}</select><span className="block text-xs font-normal leading-5 text-slate-600">Your manager account is assigned to {authorizedFacilities.length} facilities. Records and new shift requests are scoped to the selected facility.</span></label>}{!facility && <p role="alert" className="text-sm text-red-800">No authorized facility is linked to your profile. Ask your agency administrator to assign your manager account to a facility.</p>}</div>}
      <p className="mb-2 text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">{live ? facility ? `${facility.facility_name} · ${facility.city}` : 'Facility workspace' : 'Chesapeake Ridge Rehab • Annapolis, MD'}</p>
      <h1 className="font-serif text-[28px] font-semibold leading-tight">{({ overview: 'Confidence in every shift.', 'post-shift': 'Your next shift, covered.', roster: 'Ready for the floor.', timecards: 'Review. Approve. Done.', billing: 'A clearer bottom line.' })[tab]}</h1>
      <p className="mb-5 mt-3 text-sm leading-6 text-slate-600">{({ overview: 'Your staffing picture. All in one place.', 'post-shift': 'Set the shift hours, choose the days you need, and post one opening per staff member.', roster: 'Assigned clinicians & survey-ready sample packets.', timecards: 'Supervisor review, without the paperwork.', billing: 'Your agreement and approved service hours.' })[tab]}</p>
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {feedback && <p role="status" className="mb-4 rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-3 text-sm leading-6">{feedback}</p>}
      {tab === 'overview' && <div className="desktop-dashboard">
        <MarylandLocations demo={!live} accessToken={cloud.session?.access_token} selectedCity={live ? facility?.city : undefined} />
        <section className="dashboard-half workspace-feature-card relative overflow-hidden rounded-3xl bg-navy p-5 text-white">
          <CardWatermark/>
          <p className="relative text-xs font-semibold uppercase tracking-[.16em] text-[#e9ce81]">Your coverage pulse</p>
          <div className="relative my-5 grid grid-cols-2 divide-x divide-[#506078]"><div><p className="font-serif text-4xl font-semibold text-[#e9ce81]">{fillRate.toFixed(1)}%</p><p className="mt-2 text-sm">Fill Rate</p></div><div className="pl-5"><p className="font-serif text-4xl font-semibold">{active}<span className="ml-2 inline-block h-2 w-2 rounded-full bg-emerald-300" /></p><p className="mt-2 text-sm">Clinicians On-Floor Now</p></div></div>
          <p className="mb-4 text-sm leading-6 text-slate-300">{live ? `Fill rate uses ${coverageShifts.length} current or upcoming posted shift${coverageShifts.length===1?'':'s'} in the selected calendar range. Elapsed shifts remain in history but do not affect the pulse. Picked and currently clocked-in shifts count as filled; on-floor requires a live clock-in before scheduled end without a clock-out.` : 'Sample coverage history + requests in this preview. Statuses are simulated.'}</p>
          <Button onClick={() => { if(editingShiftId)resetPostingDates();setEditingShiftId('');setUrgent(true);setError('');navigate('post-shift'); }}><Icon name="plus" />Request Urgent / Per-Diem Shift</Button>
        </section>
        <section className="dashboard-half rounded-2xl border border-[#e1d4b0] bg-[#fcf9ef] p-4"><div className="flex items-center gap-2"><Icon name="bolt" /><h2 className="font-serif text-base font-semibold">Maryland-wide staffing support.</h2></div><p className="mt-2 text-sm leading-6 text-slate-600">{live ? 'Contact agency support for staffing availability across Maryland. No fill-time guarantee is made.' : 'Maryland-wide sample staffing coverage. Illustrative average fill time: 28 mins—not a service guarantee.'}</p></section>
        <section className="space-y-4" aria-label="Facility shift status">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">Shift coverage</p><h2 className="mt-1 font-serif text-lg font-semibold">{customCoverageRange?'Shifts in selected range':shiftPeriod==='week'?'This week’s shifts':'This month’s shifts'}</h2></div><div role="group" aria-label="Shift date range" className="flex rounded-xl bg-slate-200 p-1">{(['week','month'] as const).map(period=><button type="button" key={period} aria-pressed={!customCoverageRange&&shiftPeriod===period} onClick={()=>{setShiftPeriod(period);setShiftFromFilter('');setShiftToFilter('');}} className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${focus} ${!customCoverageRange&&shiftPeriod===period?'bg-white text-navy shadow-sm':'text-slate-600'}`}>{period==='week'?'This week':'This month'}</button>)}</div></div>
          <div role="tablist" aria-label="Facility shift sections" className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-white p-2 sm:grid-cols-4">{([
            ['posted','Posted shifts'],['picked','Picked shifts'],['coverage','To be covered'],['uncovered','Uncovered']
          ] as const).map(([value,label])=><button type="button" role="tab" aria-selected={shiftSection===value} key={value} onClick={()=>setShiftSection(value)} className={`min-h-12 rounded-xl px-3 text-sm font-semibold ${focus} ${shiftSection===value?'bg-navy text-white':'bg-slate-50 text-slate-700'}`}>{label}<span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${shiftSection===value?'bg-white/20':'bg-white'}`}>{shiftSectionCounts[value]}</span></button>)}</div>
          <fieldset className="space-y-2"><legend className="text-sm font-semibold">Filter shifts by date range</legend><div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><label className="grid gap-1 text-sm font-semibold text-slate-600">From<input aria-label="Filter shifts from date" type="date" max={shiftToFilter||undefined} value={shiftFromFilter} onChange={event=>setShiftFromFilter(event.target.value)} className={field}/></label><label className="grid gap-1 text-sm font-semibold text-slate-600">To<input aria-label="Filter shifts to date" type="date" min={shiftFromFilter||undefined} value={shiftToFilter} onChange={event=>setShiftToFilter(event.target.value)} className={field}/></label>{customCoverageRange&&<Button secondary type="button" onClick={()=>{setShiftFromFilter('');setShiftToFilter('');}}>Clear range</Button>}</div></fieldset>
          <p className="text-sm text-slate-600">{sectionShifts.length} matching shift{sectionShifts.length===1?'':'s'} · {shiftFromFilter&&shiftToFilter?`${shiftFromFilter} through ${shiftToFilter}`:shiftFromFilter?`From ${shiftFromFilter}`:shiftToFilter?`Through ${shiftToFilter}`:`${periodStart} through ${periodEnd}`}</p>
          <div className="space-y-3">{sectionShifts.map(rosterCard)}</div>
          {!sectionShifts.length&&<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center"><p className="text-sm font-semibold">No shifts match this section and date range.</p><p className="mt-2 text-sm text-slate-600">Choose another status tab, clear the date filter, or switch between this week and this month.</p></div>}
        </section>
      </div>}
      {tab === 'post-shift' && <form className="space-y-5" onSubmit={async e => {
        e.preventDefault();
        if (busy || posting.current) return;
        if (!unit.trim()) { setError('Enter a unit or department.'); return; }
        const now = new Date();
        if (!postingDates.length || date < marylandDateKey(now)) { setError('Choose a valid date range and include at least one shift day.'); return; }
        if (!startTime || !endTime || startTime === endTime) { setError('Choose different start and end times.'); return; }
        const easternTime = new Intl.DateTimeFormat('en-GB', {timeZone:marylandTimeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
        if (live && postingDates.includes(marylandDateKey(now)) && startTime <= easternTime) { setError('Choose a future start time for today’s shift, or skip today.'); return; }
        if (!openingCount || openingCount > facilityPostingLimits.openings) { setError('Review the staff count and number of days. You can post up to 100 openings at once.'); return; }
        if (!live && (!Number.isFinite(rate) || rate <= (urgent ? 4 : 0))) { setError('Enter a valid demo bill rate.'); return; }
        if (live) {
          if (!facility) return;
          posting.current = true;
          setBusy(true); setError('');
          try {
            const request={ role: needed, unit: unit.trim(), dates: postingDates, start:startTime, end:endTime, urgent };
            if(editingShiftId)await cloud.managePostedShift(editingShiftId,request);else await cloud.postShifts({...request,staff_needed:Number(staffNeeded)},facility.id);
            const changed=Boolean(editingShiftId);setEditingShiftId('');setUnit('');resetPostingDates();showPostedDates(postingDates);
            notify(changed?'Posted shift updated':`${openingCount} ${openingCount === 1 ? 'opening' : 'openings'} posted`, changed?'The open shift was updated.':`${postingDates.length} selected ${postingDates.length === 1 ? 'day' : 'days'}. Review openings under Posted shifts.`);
          } catch (cause) { const detail=cloudError(cause);setError(/Authorized (active )?facility (DON|manager) required/i.test(detail)?'This account is not linked as an active manager for this facility. Ask an agency administrator to check your facility assignment.':detail); } finally { posting.current = false;setBusy(false); }
          return;
        }
        const additions: FacilityShift[] = postingDates.flatMap(day => Array.from({ length: Number(staffNeeded) }, () => ({
          id: `request-${crypto.randomUUID()}`, name: urgent ? 'Open Urgent Need' : 'Open Shift', role: needed, unit: `${unit.trim()} · ${org}`, date: day,
          window: `${startTime}–${endTime}`, urgent, rate, status: 'open',
        })));
        setData(d => ({ ...d, roster: [...additions, ...d.roster] }));setError('');setUnit('');resetPostingDates();showPostedDates(postingDates);
        notify(`${openingCount} demo ${openingCount === 1 ? 'opening' : 'openings'} saved`, 'Saved in this browser only. No live dispatch was sent.');
      }}>
        <section className="rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">{editingShiftId?'Edit live-feed shift':'Provider partner request'}</p><h2 className="mt-2 font-serif text-xl font-semibold">{live?facility?.facility_name||'Facility link required':org}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{live?editingShiftId?'Only an unassigned future shift can be edited. Changes update the clinician feed in real time.':'This request syncs to the agency dispatch board and eligible staff feed in real time.':'Demo request saved only in this browser.'}</p></section>
        <label className="block space-y-2 text-sm font-semibold"><span>Care setting</span><select value={org} onChange={e => setOrg(e.target.value)} className={field}>{['Hospital Unit', 'Skilled Nursing (SNF)', 'Assisted Living (ALF)', 'Clinic / Community Org'].map(o => <option key={o}>{o}</option>)}</select></label>
        <fieldset><legend className="mb-2 text-sm font-semibold">Role needed</legend><div className="flex flex-wrap gap-2">{['RN', 'LPN', 'CNA', 'GNA'].map(r => <button key={r} type="button" aria-pressed={needed === r} onClick={() => setNeeded(r)} className={`min-h-11 rounded-xl border px-4 text-sm font-semibold ${focus} ${needed === r ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-white'}`}>{r}</button>)}</div></fieldset>
        <label className="block space-y-2 text-sm font-semibold"><span>Unit / department</span><input required maxLength={80} value={unit} onChange={e => setUnit(e.target.value)} placeholder="e.g., Sub-Acute Rehab" className={field} /></label>
        {editingShiftId ? <label className="grid gap-2 text-sm font-semibold">Shift date<input type="date" required min={postingToday} value={date} onChange={e => setDate(e.target.value)} className={field} /><span className="font-normal text-slate-600">Changes apply to this opening only.</span></label> : <>
          <label className="grid gap-2 text-sm font-semibold">Staff needed per shift<input className={field} required type="number" inputMode="numeric" min={1} max={facilityPostingLimits.staffPerDay} step={1} value={staffNeeded} disabled={busy} onChange={e => {setStaffNeeded(e.target.value);setError('');}} /><span className="font-normal leading-6 text-slate-600">Each selected day gets this many separate openings for the role and hours you choose.</span></label>
          <FacilityPostingCalendar from={date} to={toDate} minimumDate={postingToday} days={rangeDays} skipped={skippedInRange} disabled={busy}
            onFrom={from => changePostingRange(from, from && shiftDateRange(from,toDate).length ? toDate : from)}
            onTo={to => changePostingRange(date,to)}
            onToggle={day => {setSkippedDates(previous => previous.includes(day) ? previous.filter(value => value !== day) : [...previous,day]);setError('');}}
            onSelectAll={() => {setSkippedDates([]);setError('');}} />
        </>}
        <fieldset className="rounded-2xl border border-slate-200 bg-white p-4"><legend className="px-1 text-sm font-semibold">Editable shift window · Eastern Time</legend><div className="grid grid-cols-2 gap-3"><label className="space-y-2 text-sm font-semibold"><span>Start time</span><input type="time" required value={startTime} onChange={event=>setStartTime(event.target.value)} className={field}/></label><label className="space-y-2 text-sm font-semibold"><span>End time</span><input type="time" required value={endTime} onChange={event=>setEndTime(event.target.value)} className={field}/></label></div><p className="mt-3 text-sm leading-6 text-slate-600">Overnight windows are supported when the end time is earlier than the start time.</p></fieldset>
        <button type="button" aria-pressed={urgent} onClick={() => setUrgent(v => !v)} className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4 text-left ${focus}`}><span className={`flex h-7 w-12 shrink-0 items-center rounded-full px-1 ${urgent ? 'bg-navy' : 'bg-slate-500'}`}><span className={`h-5 w-5 rounded-full bg-white ${urgent ? 'translate-x-5' : ''}`} /></span><span className="text-sm font-semibold">Urgent Call-Out Priority<span className="mt-1 block text-sm font-normal text-slate-600">{live?'Agency-managed rapid-fill incentive':'+$4/hr demo rapid-fill incentive'}</span></span></button>
        {!live&&!rates[needed] && <label className="block space-y-2 text-sm font-semibold"><span>Demo base bill rate ($/hr)</span><input type="number" required min=".01" max="999" step=".01" value={customRate} onChange={e => setCustomRate(e.target.value)} className={field} /><span className="block text-sm font-normal text-slate-600">Local demo value only.</span></label>}
        {live?<section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"><p className="font-semibold">Pricing is managed by Orellis administration</p><p className="mt-2 text-sm leading-6">Your saved account contract is applied automatically. Managers cannot enter or override staff pay, bill rates, or the agency fee. The full urgent incentive is added to staff compensation.</p></section>:<section className="rounded-2xl bg-navy p-5 text-white"><p className="text-sm text-slate-300">Demo bill-rate preview</p><p className="mt-2 font-serif text-3xl text-[#e9ce81]">{rate > (urgent ? 4 : 0) ? facilityMoney(rate) : 'Enter rate'}<span className="text-sm text-white"> /hr per opening</span></p></section>}
        {!editingShiftId && <section className="rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4" aria-label="Posting summary"><p aria-live="polite" className="text-sm font-semibold">{openingCount} total {openingCount === 1 ? 'opening' : 'openings'} · {postingDates.length} selected {postingDates.length === 1 ? 'day' : 'days'}</p><p className="mt-1 text-sm leading-6 text-slate-700">{openingCount > facilityPostingLimits.openings ? `This exceeds the ${facilityPostingLimits.openings}-opening limit. Select fewer days or lower the staff count.` : openingCount ? `${staffNeeded} ${needed} per selected day. Each opening can be claimed by one eligible clinician.` : 'Select at least one day and enter a valid staff count.'}</p></section>}
        <Button type="submit" disabled={busy || (live && !facility) || (!editingShiftId && (!openingCount || openingCount > facilityPostingLimits.openings))}><Icon name="bolt" />{busy ? 'Saving…' : editingShiftId?'Save posted shift changes':`Post ${openingCount} ${openingCount === 1 ? 'opening' : 'openings'}`}</Button>
        {editingShiftId&&<Button secondary type="button" disabled={busy} onClick={()=>{setEditingShiftId('');setUnit('');resetPostingDates();navigate('overview');}}>Cancel editing</Button>}
        <p className="text-sm leading-6 text-slate-600">{live ? 'Publishes open shifts to eligible staff and creates in-app alerts. Generic email notices require the user’s schedule-email preference, approved agency governance, Resend configuration, and the notification scheduler.' : 'Demo request only. Does not alert clinicians or change a real staffing agreement.'}</p>
      </form>}
      {tab === 'roster' && <div className="space-y-4">
        <label className="block"><span className="mb-2 block text-sm font-semibold">Find a clinician</span><input className={field} value={search} onChange={e => setSearch(e.target.value)} placeholder="Name, role, or unit" /></label>
        <p className="text-sm text-slate-600">{filteredStaff.length} assigned {live ? 'linked' : 'sample'} clinicians</p>
        <PagedRecords key={`${facility?.id}:${search}`} items={filteredStaff} label="clinicians">{page => <div className="space-y-3">{page.map(s => <button key={s.name} onClick={() => setPerson(s)} className={`flex min-h-24 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left ${focus}`}><Avatar name={s.name} /><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{s.name}</span><span className="mt-1 block text-sm text-slate-600">{s.unit}</span><span className="mt-2 block text-sm font-semibold text-emerald-800">{live ? `${audit(s).length} credential records` : 'Sample packet ready'}</span></span><Icon name="chevron" /></button>)}</div>}</PagedRecords>
        {!filteredStaff.length && <section className="rounded-2xl bg-white p-5"><p className="mb-3 text-sm">No matching clinicians.</p><Button secondary onClick={() => setSearch('')}>Clear search</Button></section>}
        <p className="text-sm leading-6 text-slate-600">Illustrative COMAR 10.07.03 packet structure. Not a legal compliance determination or primary-source verification.</p>
      </div>}
      {tab === 'timecards' && <div className="space-y-4">
        {live && facility && <ShiftOvertime key={facility.id} facilityId={facility.id} />}
        <div role="tablist" aria-label="Timecard approval status" className="flex rounded-xl bg-slate-200 p-1">{(['pending', 'approved'] as const).map(q => <button role="tab" aria-selected={queue === q} key={q} onClick={() => setQueue(q)} className={`min-h-11 flex-1 rounded-lg text-sm font-semibold ${focus} ${queue === q ? 'bg-white shadow-sm' : ''}`}>{q === 'pending' ? `Pending (${pending.length})` : `Approved (${approved.length})`}</button>)}</div>
        <PagedRecords key={`${facility?.id}:${queue}`} items={queue === 'pending' ? pending : approved} label="timecards" pageSize={5}>{page => <div className="space-y-3">{page.map(t => <RecordDisclosure key={t.id} summary={<><span className="block">{t.name} · {t.date}</span><span className="mt-1 block font-normal text-slate-600">{t.unit} · {t.approved ? 'Approved' : 'Pending review'}{t.autoClockedOut ? ' · System clock-out' : ''}</span></>}>
          <Badge kind={t.approved ? 'green' : 'gold'}>{t.approved ? 'Approved for Weekly Invoice' : 'Pending supervisor approval'}</Badge>{t.autoClockedOut&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950"><p className="font-semibold">System clock-out · {t.approved?'Reviewed':'Review required'}</p><p>Only the posted window and approved overtime are eligible. Review actual time and breaks before approving. This record remains unsigned, with no verified departure location.</p></div>}<dl className="space-y-2 text-sm">{[[live ? 'Recorded clock-in (ET)' : 'Clock-in (sample verified)', live ? new Date(cloud.logs.find(l => l.shift_id === t.id)!.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) : clock(t.start)], [live ? 'Recorded clock-out (ET)' : 'Clock-out (sample verified)', live ? new Date(cloud.logs.find(l => l.shift_id === t.id)!.ended_at!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) : clock(t.end)], ['Unpaid meal deduction', `${t.meal} minutes`], ['Billable hours', `${facilityHours(t).toFixed(2)} hrs`]].map(([a, b]) => <div key={a} className="flex justify-between gap-2"><dt className="text-slate-600">{a}</dt><dd className="font-semibold">{b}</dd></div>)}</dl>
          {!t.approved ? <><label className="block space-y-2 text-sm"><span>Adjustment / review note (optional)</span><textarea maxLength={500} value={notes[t.id] || ''} onChange={e => setNotes(n => ({ ...n, [t.id]: e.target.value }))} className={field} placeholder="Add context for the agency" /></label><Button disabled={busy} onClick={() => { if (live) { setBusy(true); setError(''); void cloud.approveShift(t.id, notes[t.id]?.trim() || '').then(() => notify('Approved for Weekly Invoice', t.autoClockedOut?'The supervisor approval was saved; the EVV record remains marked as system auto-closed and unsigned.':'The approved status and supervisor review note were saved.')).catch(e => setError(cloudError(e))).finally(() => setBusy(false)); } else { setData(d => ({ ...d, timecards: d.timecards.map(c => c.id === t.id ? { ...c, approved: new Date().toISOString(), note: notes[t.id]?.trim() || '' } : c) })); notify('Approved for Weekly Invoice', 'Supervisor: Marcus Sterling · Demo approval saved in this browser.'); } }}>{t.autoClockedOut?'Approve Auto-Closed Timecard':'Approve Timecard'} <Icon name="check" /></Button></> : <><p className="text-sm text-slate-600">Marcus Sterling · {t.approved === 'Recorded' ? 'Approval recorded; timestamp unavailable' : new Date(t.approved).toLocaleString()}</p>{t.note && <p className="text-sm">Review note: {t.note}</p>}</>}
        </RecordDisclosure>)}</div>}</PagedRecords>
        {queue === 'pending' && !pending.length && <section className="rounded-2xl bg-emerald-50 p-5 text-emerald-800"><Icon name="check" /><h2 className="mt-3 font-serif text-lg font-semibold">You’re all caught up.</h2><p className="mt-2 text-sm">Approved hours are ready in Billing’s unbilled summary.</p><Button secondary onClick={() => navigate('billing')}>View billing summary</Button></section>}
        <p className="text-sm leading-6 text-slate-600">{live ? 'Timecards use saved EVV timestamps and recorded meal deductions. Approval changes the shift to APPROVED without altering the clinical record.' : 'Notes request agency review; they do not alter source clock times. All timecards shown are synthetic.'}</p>
      </div>}
      {tab === 'billing' && <div className="space-y-5">
        <ProfileSettings roleLabel={live?managerRole:undefined}/>
        {live&&facility&&<FacilityProfileEditor facility={facility} onChanged={cloud.refresh}/>}
        <section className="rounded-3xl bg-navy p-5 text-white"><p className="text-xs uppercase tracking-[.16em] text-[#e9ce81]">Your staffing partnership</p><h2 className="mt-3 font-serif text-xl font-semibold">Backup Staffing Agreement</h2><p className="mt-3 text-sm text-emerald-200">{live ? 'Account contract managed by Orellis administration' : 'Active · Sample agreement'}</p><div className="my-4 border-t border-[#52647a]" />{!live&&<div className="space-y-3">{Object.entries(rates).map(([r, value]) => <div key={r} className="flex justify-between text-sm"><span>{r} demo bill rate</span><strong>{facilityMoney(value)}/hr</strong></div>)}</div>}<p className="mt-4 text-sm text-slate-300">{live?'Authorized totals below use the bill rate saved on each completed shift. Staff pay and agency fees remain private.':'GNA / Med Tech: by sample agreement · Urgent incentive: +$4/hr'}</p><p className="mt-4 text-sm">Payment terms: {live ? facility?.net_terms || 'Not recorded' : 'Net 30 standard · Net 15 urgent'}</p></section>
        <AccountFinancialStatement entries={facilityFinancialEntries} accountName={live?facility?.facility_name||'Authorized facility':'Chesapeake Ridge Rehab & Nursing'} kind="facility"/>
        <section className="rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-4"><h2 className="font-serif text-base font-semibold">Approved timecards</h2><p className="mt-2 text-sm text-slate-600">{unbilled.length} timecards · {unbilled.reduce((n, t) => n + facilityHours(t), 0).toFixed(2)} approved hours · {facilityMoney(unbilled.reduce((sum,t)=>sum+facilityHours(t)*t.rate,0))} pending invoicing.</p></section>
        <h2 className="font-serif text-lg font-semibold">Weekly itemized invoices</h2>
        {live && <FamilyCard title="Invoice status"><p className="text-sm leading-6 text-slate-600">The financial statement above is generated from authorized timecards. Final invoice numbers, credits, payment status, and due dates remain in the agency billing workflow. Contract payment terms: {facility?.net_terms || 'Not provided'}.</p></FamilyCard>}
        {!live && (['due', 'paid'] as const).map((status, i) => {
          const rows = data.timecards.filter(t => t.invoice === status);
          const total = rows.reduce((n, t) => n + facilityHours(t) * t.rate, 0);
          const due = dateKey(shiftedDate(new Date(), 12));
          return <section key={status} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">OCP-SAMPLE-10{24 - i}</h3><Badge kind={status === 'paid' ? 'green' : 'gold'}>{status === 'paid' ? 'Paid' : 'Due in 12 Days'}</Badge></div><p className="text-sm text-slate-600">{status === 'due' ? `Net 15 · Due ${due}` : 'Net 30 · Settled sample'}</p>{rows.map(t => <div key={t.id} className="border-t border-slate-100 pt-3 text-sm"><p className="font-semibold">{t.name}</p><p className="mt-1 text-slate-600">{t.date} · {facilityHours(t).toFixed(2)} hrs × {facilityMoney(t.rate)}</p><p className="mt-1">{facilityMoney(facilityHours(t) * t.rate)}</p></div>)}<p className="border-t border-slate-200 pt-3 text-lg font-semibold">Total {facilityMoney(total)}</p><Button secondary disabled={busy} onClick={() => { void pdf(`Invoice OCP-SAMPLE-10${24 - i}`, [status === 'due' ? `Net 15 - Due ${due}` : 'Net 30 - Paid (sample)', ...rows.map(t => `${t.date} | ${t.name} | ${facilityHours(t).toFixed(2)} hours x ${facilityMoney(t.rate)} = ${facilityMoney(facilityHours(t) * t.rate)}`), `Total: ${facilityMoney(total)}`, 'No payment is due. Synthetic invoice for demonstration only.'], `orellis-sample-invoice-${status}.pdf`); }}><Icon name="file" />Download Invoice PDF</Button></section>;
        })}
      </div>}
      <p className="mt-6 border-t border-slate-200 pt-4 text-sm leading-6 text-slate-600">{live ? `${cloud.profile?.full_name||'Facility manager'} · ${facilityAssignment?.manager_title||cloud.profile?.title_badge||'Facility manager / DON'}` : 'Marcus Sterling, BSN, RN · Director of Nursing'}<br />{live ? `${facility?.facility_name||'Facility not linked'} · ${facility?.facility_type||'Type not recorded'}` : 'Chesapeake Ridge Rehab & Nursing · Annapolis, MD'}<br />{live ? 'Account identity and facility details are maintained separately. Authorized care records only.' : 'Local demo only. Does not access Supabase clinical records.'}</p>
    </div>
    <nav aria-label="Facility navigation" className="grid shrink-0 grid-cols-5 border-t border-slate-200 bg-white px-1 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">{facilityTabs.map(t => <button key={t.path} onClick={() => navigate(t.path)} aria-label={t.label} aria-current={tab === t.path ? 'page' : undefined} className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-xs ${focus} ${tab === t.path ? 'bg-[#fcf6e5] font-semibold text-navy' : 'text-slate-600'}`}>{t.path === 'billing' ? <Avatar name={live ? cloud.profile?.full_name || 'Facility partner' : 'Marcus Sterling'} size="nav" /> : <Icon name={t.icon} className={tab === t.path ? 'text-[#795b0c]' : ''} />}<span className="whitespace-nowrap">{t.label}</span>{t.path === 'timecards' && pending.length > 0 && <span className="absolute right-2 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-navy px-1 text-xs text-white">{pending.length}</span>}</button>)}</nav>
    {person && <Sheet fullHeight title="COMAR 10.07.03 Audit Packet" close={() => setPerson(null)}><div className="space-y-4"><Badge kind="gold">{live ? 'AUTHORIZED DATABASE RECORDS' : 'SAMPLE · NOT LIVE VERIFIED'}</Badge><h3 className="font-serif text-xl font-semibold">{person.name}</h3><p className="text-sm text-slate-600">Credential summary · {live ? facility?.facility_name || 'Your facility' : 'Chesapeake Ridge Rehab & Nursing'}</p>{audit(person).length === 0 && <p className="text-sm">No credential records are available for this assigned clinician. Missing data does not imply clearance.</p>}{audit(person).map((item, i) => <section key={`${item.label}-${i}`} className="rounded-xl border border-slate-200 p-4"><p className="text-sm font-semibold">{item.label}</p><p className="mt-2 text-sm">{item.value}</p><p className="mt-2 text-sm leading-6 text-slate-600">{item.detail}</p></section>)}<Button disabled={busy} onClick={() => { void pdf('COMAR 10.07.03 - Credential Summary', [person.name, ...audit(person).map(a => `${a.label}: ${a.value}. ${a.detail}`), live ? 'Database summary only. Missing primary-source verification must be reviewed by the agency.' : 'For demonstration only. Not for submission as evidence.'], `orellis-audit-${person.initials}.pdf`, () => setPerson(null), () => setPerson(null)); }}><Icon name="file" />{busy ? 'Preparing PDF…' : 'Share / Export PDF Packet for Survey'}</Button><p className="text-sm leading-6 text-slate-600">{live ? 'Exports the records visible to this authenticated facility. Does not invent license verification, clearance, or missing dates.' : 'Downloads a sample summary for your review.'}</p>{error && <p role="alert" className="text-sm text-red-800">{error}</p>}</div></Sheet>}
    {dispatch && <Sheet fullHeight title="Agency support" close={() => setDispatch(false)}>{live ? <UrgentSupport audience="rn" name={cloud.profile?.full_name || 'Facility partner'} /> : <div className="space-y-4"><p className="text-sm leading-6 text-slate-600">Demo support channel. No live call or message will be sent. For a real emergency, use your facility’s emergency protocol.</p><Button secondary onClick={() => { setDispatch(false); notify('Demo dispatch call requested', 'No call placed. Use your contracted agency phone number for real coverage support.'); }}><Icon name="phone" />Preview dispatch call</Button><form className="space-y-4" onSubmit={e => { e.preventDefault(); if (!message.trim()) return; setData(d => ({ ...d, messages: [{ body: message.trim(), at: new Date().toISOString() }, ...d.messages] })); setMessage(''); setDispatch(false); notify('Dispatch message saved', 'Local demo history only. Not delivered or monitored.'); }}><label className="block space-y-2 text-sm font-semibold"><span>Coverage message</span><textarea required maxLength={1000} value={message} onChange={e => setMessage(e.target.value)} className={field} placeholder="Describe your staffing need (no patient details)" /></label><Button type="submit">Save demo message</Button></form>{data.messages.map((m, i) => <article className="rounded-xl bg-slate-100 p-3" key={`${m.at}-${i}`}><p className="text-sm">{m.body}</p><p className="mt-2 text-sm text-slate-600">{new Date(m.at).toLocaleString()} · Not delivered</p></article>)}</div>}</Sheet>}
    <ToastCenter />
  </div></div>;
}

type AdminTab = 'Overview' | 'People' | 'Operations' | 'Billing' | 'Payroll' | 'Messages' | 'Publishing' | 'Security' | 'Integrations' | 'Audit' | 'SQL library';
type AdminAccount = { id: string; full_name: string; email: string; phone?:string; password_setup_required?:boolean; password_changed_at?:string|null; role: AccountRole | 'admin'; city: string; access_status: 'PENDING' | 'ACTIVE' | 'SUSPENDED'; auth_user_id: string | null; email_confirmed: boolean; last_sign_in_at: string | null };
type AdminAudit = { id: string; target_profile_id: string; action: string; created_at: string; before_state: Record<string, string>; after_state: Record<string, string> };
type AdminData = { profiles: AdminAccount[]; auth_users: { id: string; email: string; confirmed: boolean }[]; audit: AdminAudit[] };
function AdminApp({ onExit }: { onExit: () => void }) {
  const cloud=useBackend();
  const capabilities=new Set(cloud.adminCapabilities);
  const platform=capabilities.has('platform.full_access');
  const canOperations=platform||capabilities.has('operations.manage');
  const canClinical=platform||capabilities.has('clinical_compliance.manage');
  const canFinance=platform||capabilities.has('finance.manage');
  const canCommunications=platform||capabilities.has('communications.manage');
  const [tab, setTab] = useState<AdminTab>(()=>canCommunications&&new URLSearchParams(window.location.search).get('view')==='messages'?'Messages':canOperations||canClinical?'People':canFinance?'Payroll':canCommunications?'Publishing':'Overview');
  const [data, setData] = useState<AdminData>({ profiles: [], auth_users: [], audit: [] });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [search, setSearch] = useState(''), [filter, setFilter] = useState('All');
  const [peopleView, setPeopleView] = useState(canOperations?'accounts':'credentials'), [roleFilter, setRoleFilter] = useState('All');
  const [onboardingContext,setOnboardingContext]=useState('');
  const [securityPerson, setSecurityPerson] = useState(''), [page, setPage] = useState(1);
  const [commandStaffId,setCommandStaffId]=useState('');
  const [details, setDetails] = useState<AdminAccount | null>(null);
  const [editing, setEditing] = useState<AdminAccount | null>(null), [create, setCreate] = useState(false);
  const [role, setRole] = useState<AccountRole>('family');
  const [access, setAccess] = useState<AdminAccount['access_status']>('PENDING');
  const [authId, setAuthId] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [loadedAt, setLoadedAt] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const tabs: { label: AdminTab; icon: string }[] = [
    ...(platform?[{label:'Overview' as const,icon:'Home'}]:[]),
    ...(canOperations||canClinical||canFinance?[{label:'People' as const,icon:'Profile'}]:[]),
    ...(canOperations?[{label:'Operations' as const,icon:'Schedule'}]:[]),
    ...(canFinance?[{label:'Billing' as const,icon:'file'},{label:'Payroll' as const,icon:'file'}]:[]),
    ...(canCommunications?[{label:'Messages' as const,icon:'mail'},{label:'Publishing' as const,icon:'file'}]:[]),
    ...(platform?[{label:'Security' as const,icon:'fingerprint'},{label:'Integrations' as const,icon:'bolt'},{label:'Audit' as const,icon:'Credentials'},{label:'SQL library' as const,icon:'file'}]:[]),
  ];
  async function load() {
    setLoading(true); setError('');
    if(!canOperations){
      const directory=await supabase.rpc('orellis_admin_staff_directory');
      if(directory.error)setError(cloudError(directory.error));
      else setData({profiles:(directory.data||[]) as AdminAccount[],auth_users:[],audit:[]});
      setLoadedAt(new Date().toLocaleTimeString());setLoading(false);return;
    }
    try {
      const result = await supabase.rpc('orellis_admin_workspace'); if (result.error) throw result.error;
      if (!result.data || !Array.isArray(result.data.profiles)) throw new Error('Unexpected admin response.');
      if (alive.current) { setData(result.data as AdminData); setLoadedAt(new Date().toLocaleTimeString()); }
    } catch (cause) { if (alive.current) setError(`${cloudError(cause)} If this is the first sign-in, apply the administrator SQL migration.`); }
    finally { if (alive.current) setLoading(false); }
  }
  useEffect(() => {
    alive.current = true; void load();
    const reload = () => { void load(); };
    let debounce:ReturnType<typeof setTimeout>;
    const channel=supabase.channel('orellis-admin-people-live');
    for(const table of ['profiles','clients','facilities'])channel.on('postgres_changes',{event:'*',schema:'public',table},()=>{clearTimeout(debounce);debounce=setTimeout(reload,150);});
    channel.subscribe();
    window.addEventListener('focus', reload);
    return () => { alive.current = false;clearTimeout(debounce);void supabase.removeChannel(channel);window.removeEventListener('focus', reload); };
  }, []);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [tab]);
  const pending = data.profiles.filter(p => p.access_status === 'PENDING');
  const active = data.profiles.filter(p => p.access_status === 'ACTIVE');
  const suspended = data.profiles.filter(p => p.access_status === 'SUSPENDED');
  const filtered = data.profiles.filter(p => `${p.full_name} ${p.email} ${p.phone||''}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'All' || p.access_status === filter) && (roleFilter === 'All' || p.role === roleFilter));
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const visibleAccounts = filtered.slice((Math.min(page,pageCount) - 1) * 10, Math.min(page,pageCount) * 10);
  useEffect(() => { setPage(1); }, [search, filter, roleFilter]);
  function security(p?: AdminAccount) { setSecurityPerson(p?.id || ''); setTab('Security'); }
  function exportDirectory() {
    const csv = (v: string) => `"${(/^[=+\-@\t\r\n]/.test(v) ? "'" : '') + v.replace(/"/g,'""')}"`;
    const rows = [['Name','Email','Role','Access status','Login linked','Email confirmed'], ...filtered.map(p => [p.full_name,p.email,p.role,p.access_status,p.auth_user_id ? 'Yes' : 'No',p.email_confirmed ? 'Yes' : 'No'])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(csv).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a'); a.href = url; a.download = 'orellis-account-directory.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  function edit(p: AdminAccount) {
    setEditing(p); setRole(p.role === 'admin' ? 'family' : p.role); setAccess(p.access_status);
    setAuthId(p.auth_user_id || ''); setConfirm(false); setNotice(''); setError('');
  }
  function accountCard(p: AdminAccount) {
    return <article key={p.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start gap-3"><Avatar name={p.full_name} /><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">{p.full_name}</h3><p className="mt-1 break-all text-sm text-slate-600">{p.email}</p></div></div>
      <div className="flex flex-wrap gap-2"><Badge kind={p.access_status === 'ACTIVE' ? 'green' : p.access_status === 'SUSPENDED' ? 'red' : 'gold'}>{p.access_status}</Badge><span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold">{p.role === 'admin' ? 'Administrator' : accountLabels[p.role]}</span></div>
      <p className="text-sm text-slate-600">{p.auth_user_id ? `Auth linked · ${p.email_confirmed ? 'Email confirmed' : 'Awaiting email confirmation'}` : 'No Auth account linked'}</p>
      <p className="text-sm text-slate-600">{p.phone||'Phone not recorded'} · {p.city||'City not recorded'}</p>
      {p.password_setup_required&&<p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">First-sign-in password change required. Protected data access remains blocked.</p>}
      {p.role === 'admin' ? <p className="text-sm leading-6 text-slate-600">Protected administrator · Manage through Supabase</p> : <Button secondary disabled={loading || busy} onClick={() => edit(p)}>Manage role & access <Icon name="arrow" /></Button>}
      {p.role !== 'admin' && <Button secondary disabled={loading || busy} onClick={() => setDetails(p)}>Edit contact & staff details</Button>}
      <Button secondary onClick={() => security(p)}>{p.role === 'admin' ? 'Your authenticator settings' : 'Invitations, passwords & MFA'}</Button>
      <p className="text-sm leading-6 text-slate-600">Last sign-in: {p.last_sign_in_at ? new Date(p.last_sign_in_at).toLocaleString() : 'Not recorded'}</p>
    </article>;
  }
  return <div className="relative flex h-[var(--orellis-mobile-height,100dvh)] min-h-0 overflow-hidden bg-[#f5f7fa] font-serif text-navy">
    <aside className="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white xl:flex">
      <div className="flex h-24 items-center gap-3 border-b border-slate-100 px-6"><AnimatedBrandMark /><div><p className="mt-1 text-xs font-semibold uppercase tracking-[.16em] text-slate-600">Administration</p></div></div>
      <div className="px-6 pb-3 pt-7 text-xs font-semibold uppercase tracking-widest text-slate-600">Agency workspace</div>
      <nav aria-label="Administration navigation" className="space-y-1 px-3">{tabs.map(t => <button key={t.label} aria-current={tab === t.label ? 'page' : undefined} onClick={() => setTab(t.label)} className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-4 text-sm font-medium ${focus} ${tab === t.label ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Icon name={t.icon} /><span>{t.label === 'People' ? 'People & access' : t.label}</span>{t.label === 'People' && pending.length > 0 && <span className={`ml-auto rounded px-2 py-1 text-xs ${tab === t.label ? 'bg-white text-navy' : 'bg-amber-50 text-amber-900'}`}>{pending.length}</span>}</button>)}</nav>
      <div className="mx-5 mt-8 rounded-xl border border-[#e6d7b1] bg-[#fcf9f0] p-4"><p className="text-sm font-semibold">One agency. Connected.</p><p className="mt-2 text-sm leading-6 text-slate-600">People, care operations, and app content in one workspace.</p><PublicWebsiteLink className={`mt-3 flex min-h-11 items-center text-sm font-semibold text-[#795b0c] ${focus}`}>View public website ↗</PublicWebsiteLink></div>
      <div className="mt-auto border-t border-slate-200 p-5"><p className="text-sm font-semibold">Agency Administrator</p><p className="mt-1 break-all text-sm text-slate-600">{cloud.session?.user.email||'Authorized account'}</p><button onClick={onExit} className={`mt-3 min-h-11 text-sm font-semibold ${focus}`}>Sign out →</button></div>
    </aside>
    <div className="relative flex min-w-0 flex-1 flex-col">
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 sm:px-8 xl:min-h-20"><div className="flex min-w-0 items-center gap-3"><span className="shrink-0"><AnimatedBrandMark /></span><p className="truncate text-sm text-slate-600">Agency workspace <span className="mx-2" aria-hidden="true">/</span><span className="font-semibold text-navy">{tab === 'People' ? 'People & access' : tab}</span></p></div><div className="flex shrink-0 items-center gap-1"><NotificationCenter name="Agency Administrator" badge="Administration" audience="admin" viewKey={tab} onNotificationAction={()=>setTab('Operations')}/><button onClick={onExit} className={`min-h-11 rounded-lg px-2 text-sm font-semibold xl:hidden ${focus}`}>Sign out</button></div></header>
    <nav aria-label="Compact administration navigation" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-white p-2 sm:px-8 xl:hidden">{tabs.map(t => <button key={t.label} aria-current={tab === t.label ? 'page' : undefined} onClick={() => setTab(t.label)} className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${focus} ${tab === t.label ? 'bg-navy text-white' : 'text-slate-600'}`}>{t.label}</button>)}</nav>
    <main ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
    <div className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">
      <div className="flex flex-wrap items-start justify-between gap-5"><div className="max-w-3xl"><p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Orellis Care Partners</p><h1 className="text-3xl font-semibold tracking-tight">{({ Overview: 'Agency overview', People: 'People & access', Operations: 'Care operations', Billing: 'Billing & invoices', Payroll: 'Payroll export', Messages: 'Enquiry inbox', Publishing: 'Website & mobile app', Security: 'Identity & security', Integrations: 'Integrations', Audit: 'Audit trail', 'SQL library':'SQL migration library' })[tab]}</h1><p className="mt-3 text-sm leading-6 text-slate-600">{tab === 'People' ? 'Your agency’s people, permissions, and account lifecycle. All in one place.' : tab === 'Security' ? 'Manage login invitations, password recovery, and multi-factor authentication.' : tab === 'Integrations' ? 'Configure supported services without changing or redeploying the app.' : tab === 'Messages' ? 'Review and manage public website enquiries in one place.' : tab==='SQL library'?'Permanent administrator reference downloads. A migration appearing here does not mean it is pending.':'A connected workspace for your people, care delivery, and digital experience.'}</p></div><div className="flex flex-wrap gap-2">{tab === 'People' && <button onClick={() => security()} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}>Manage login security</button>}{tab !== 'Messages' && tab !== 'Integrations' && <button disabled={loading || busy} onClick={() => { void load(); }} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}>Refresh data</button>}</div></div>
      {tab !== 'Messages' && tab !== 'Integrations' && <p aria-live="polite" className="text-sm text-slate-600">{loading ? 'Loading authorized records…' : loadedAt ? `Workspace data refreshed at ${loadedAt}` : 'Workspace not yet connected'}</p>}
      {error && <section role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800"><p className="break-words">{error}</p><Button secondary onClick={downloadAdminMigration}>Download admin setup SQL</Button></section>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{notice}</p>}
      {tab === 'Integrations' && platform && <AdminIntegrations onPayroll={() => setTab('Payroll')}/>}
      {tab === 'Overview' && <>
        <AdminReadiness/>
        <section aria-label="Account summary" className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[['Total accounts', data.profiles.length, 'Your agency directory'], ['Pending approval', pending.length, 'Awaiting access review'], ['Active accounts', active.length, 'Approved agency access'], ['Suspended', suspended.length, 'Application access blocked']].map(([label,value,detail]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-4 text-4xl font-semibold tracking-tight">{value}</p><p className="mt-3 text-sm text-slate-600">{detail}</p></article>)}</section>
        <Button onClick={() => { setTab('People'); setPeopleView('accounts'); setFilter('PENDING'); setRoleFilter('All'); setSearch(''); }}>Review {pending.length} pending account{pending.length === 1 ? '' : 's'} <Icon name="arrow" /></Button>
        <FamilyCard title="People management"><p className="mb-4 text-sm leading-6 text-slate-600">All user creation, roles, login approvals, contact editing, client intake, and provider management now live together.</p><Button onClick={() => { setTab('People'); setPeopleView('accounts'); setFilter('All'); }}>Open People management <Icon name="arrow" /></Button></FamilyCard>
        <section className="grid gap-4 md:grid-cols-3">{[{ title: 'Care operations', detail: 'Create shifts and coordinate assignments.', tab: 'Operations' }, { title: 'Digital publishing', detail: 'Manage your website and app welcome.', tab: 'Publishing' }, { title: 'Identity & security', detail: 'Invitations, password recovery, and MFA.', tab: 'Security' }].map(item => <button key={item.title} onClick={() => setTab(item.tab as AdminTab)} className={`rounded-xl border border-slate-200 bg-white p-5 text-left ${focus}`}><span className="flex min-h-11 items-center justify-between text-base font-semibold">{item.title}<span aria-hidden="true">→</span></span><span className="mt-2 block text-sm leading-6 text-slate-600">{item.detail}</span></button>)}</section>
        <FamilyCard title="Least privilege, by default"><p className="text-sm leading-6 text-slate-600">Create a pending profile, link the correct Auth user, then approve its role. Approval does not verify professional credentials, assign patients, or confirm email ownership.</p></FamilyCard>
        <FamilyCard title="Administrator security"><p className="text-sm leading-6 text-slate-600">This workspace requires a confirmed account, an active administrator profile, and an assigned administrative capability. Authentication administration also requires Platform Admin and recent MFA verification.</p><p className="mt-3 text-sm leading-6 text-slate-600">Suspension revokes application data access without deleting clinical history. Invitations, password resets, and lost-factor recovery are available in Identity & security after backend deployment.</p></FamilyCard>
      </>}
      {tab === 'People' && <>
        <section aria-label="Account summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[['All accounts',data.profiles.length],['Pending review',pending.length],['Active',active.length],['Suspended',suspended.length]].map(([label,value]) => <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5"><span className="text-sm text-slate-600">{label}</span><span className="text-2xl font-semibold">{value}</span></div>)}</section>
        <div role="group" aria-label="People management sections" className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">{[...(canOperations?[{ key: 'accounts', label: 'All accounts' }, {key:'staff',label:'Agency staff'}, { key: 'clients', label: 'Clients & families' }, { key: 'providers', label: 'Provider partners' }, { key: 'logins', label: 'Login identities' }]:[]),...((canClinical||canFinance)?[{ key: 'credentials', label: canClinical&&canFinance?'Compliance documents':canClinical?'Credential reviews':'Tax documents' }]:[])].map(view => <button key={view.key} aria-pressed={peopleView === view.key} onClick={() => { setPeopleView(view.key); setNotice('');setSearch('');setFilter('All');setRoleFilter('All'); }} className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold ${focus} ${peopleView === view.key ? 'bg-navy text-white' : 'text-slate-600 hover:bg-white'}`}>{view.label}</button>)}</div>
        {peopleView === 'accounts' && <>
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-base font-semibold">System-wide account directory</h2><p className="mt-2 text-sm leading-6 text-slate-600">All application and administrator accounts remain visible here. Start onboarding from Agency staff, Clients & families, or Provider partners so each person is created in the correct operational context.</p></section>
        <div className="grid items-end gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-[2fr_1fr_1fr]">
        <label className="block space-y-2 text-sm font-semibold"><span>Search name, email or phone</span><input className={field} value={search} onChange={e => setSearch(e.target.value)} placeholder="Find an account" /></label>
        <label className="block space-y-2 text-sm font-semibold"><span>Agency role</span><select className={field} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="All">All roles</option>{accountRoles.map(r => <option key={r} value={r}>{accountLabels[r]}</option>)}<option value="admin">Administrator</option></select></label>
        <label className="block space-y-2 text-sm font-semibold"><span>Access status</span><select className={field} value={filter} onChange={e => setFilter(e.target.value)}>{['All', 'PENDING', 'ACTIVE', 'SUSPENDED'].map(s => <option key={s}>{s}</option>)}</select></label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-slate-600">{filtered.length} matching account{filtered.length === 1 ? '' : 's'}</p><button disabled={!filtered.length} onClick={exportDirectory} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}>Export directory CSV</button></div>
        <div className="grid gap-3 md:hidden">{visibleAccounts.map(accountCard)}</div>
        <div className="hidden rounded-xl border border-slate-200 bg-white md:block"><table className="w-full table-fixed text-left text-sm"><caption className="sr-only">Agency accounts and management actions</caption><thead className="border-b border-slate-200 bg-slate-50 text-slate-600"><tr>{['Person','Role & status','Login','Manage'].map(label => <th scope="col" key={label} className="px-4 py-4 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{visibleAccounts.map(p => <tr key={p.id} className="align-top"><td className="px-4 py-5"><div className="flex items-start gap-3"><Avatar name={p.full_name} /><div className="min-w-0"><p className="break-words font-semibold">{p.full_name}</p><p className="mt-1 break-all leading-6 text-slate-600">{p.email}</p></div></div></td><td className="space-y-3 px-4 py-5"><p className="leading-6">{p.role === 'admin' ? 'Administrator' : accountLabels[p.role]}</p><Badge kind={p.access_status === 'ACTIVE' ? 'green' : p.access_status === 'SUSPENDED' ? 'red' : 'gold'}>{p.access_status}</Badge></td><td className="px-4 py-5"><p>{p.auth_user_id ? p.email_confirmed ? 'Email confirmed' : 'Email unconfirmed' : 'Not invited / unlinked'}</p><p className="mt-2 text-sm leading-6 text-slate-600">{p.phone||'No phone recorded'}{p.password_setup_required?' · Password setup required':p.password_changed_at?' · Password setup complete':''}</p><p className="mt-2 leading-6 text-slate-600">Last sign-in<br />{p.last_sign_in_at ? new Date(p.last_sign_in_at).toLocaleDateString() : 'Not recorded'}</p></td><td className="px-4 py-3"><div className="flex flex-col items-start">{p.role !== 'admin' && <><button disabled={busy || loading} onClick={() => edit(p)} className={`min-h-11 rounded-md px-2 text-left font-semibold ${focus}`}>Role & access</button><button disabled={busy || loading} onClick={() => setDetails(p)} className={`min-h-11 rounded-md px-2 text-left text-slate-600 ${focus}`}>Edit details</button></>}<button onClick={() => security(p)} className={`min-h-11 rounded-md px-2 text-left font-semibold text-[#795b0c] ${focus}`}>{p.role === 'admin' ? 'Your MFA settings' : 'Login & security'}</button></div></td></tr>)}</tbody></table></div>
        <div className="flex items-center justify-between gap-3"><p className="text-sm text-slate-600">Page {Math.min(page,pageCount)} of {pageCount}</p><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm disabled:opacity-50 ${focus}`}>Previous</button><button disabled={page >= pageCount} onClick={() => setPage(p => p + 1)} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm disabled:opacity-50 ${focus}`}>Next</button></div></div>
        {!loading && !filtered.length && <p className="rounded-2xl bg-white p-5 text-sm">No matching accounts.</p>}
        </>}
        {peopleView==='staff'&&<><section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-serif text-xl font-semibold">Agency staff onboarding</h2><p className="mt-2 text-sm leading-6 text-slate-600">Create W-2 care staff and registered-nurse accounts here. Credentials and assignments remain separate reviews.</p></div><div className="flex flex-wrap gap-2"><Button onClick={()=>{setRole('caregiver_cna');setCreate(true);}}>Onboard care staff</Button><Button secondary onClick={()=>{setRole('clinician_rn');setCreate(true);}}>Onboard RN</Button></div></div></section><div className="grid items-end gap-4 rounded-xl border border-slate-200 bg-white p-5 md:grid-cols-3"><label className="block space-y-2 text-sm font-semibold"><span>Search staff</span><input className={field} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Name, email, or phone"/></label><label className="block space-y-2 text-sm font-semibold"><span>Staff type</span><select className={field} value={roleFilter} onChange={event=>setRoleFilter(event.target.value)}><option value="All">All staff</option><option value="caregiver_cna">Care staff</option><option value="clinician_rn">Registered nurses</option></select></label><label className="block space-y-2 text-sm font-semibold"><span>Access status</span><select className={field} value={filter} onChange={event=>setFilter(event.target.value)}>{['All','PENDING','ACTIVE','SUSPENDED'].map(status=><option key={status}>{status}</option>)}</select></label></div><div className="grid gap-3 lg:grid-cols-2">{filtered.filter(person=>['caregiver_cna','clinician_rn'].includes(person.role)).map(accountCard)}</div></>}
        {peopleView === 'clients' && <><section className="rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-3xl"><h2 className="font-serif text-xl font-semibold">Clients, families & responsible parties</h2><p className="mt-2 text-sm leading-6 text-slate-600">Create a pending family or responsible-party login here, then approve and link it to the correct client record. Unlinked client cards also keep their contextual onboarding action.</p></div><Button onClick={()=>{setRole('family');setOnboardingContext('New family / responsible-party account');setCreate(true);}}>Onboard family / responsible party</Button></div></section><AgencyManagement key="people-clients" initialSection="clients" embedded onOnboard={(nextRole,context)=>{setRole(nextRole);setOnboardingContext(context);setCreate(true);}} onManageAccount={profileId=>{const person=data.profiles.find(item=>item.id===profileId);if(person)edit(person);}} onChanged={() => { void load(); }} /></>}
        {peopleView === 'providers' && <><section className="rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-3xl"><h2 className="font-serif text-xl font-semibold">Provider partners & account managers</h2><p className="mt-2 text-sm leading-6 text-slate-600">Create a pending DON or facility-manager login here, then approve and assign it to one or more facilities. Unlinked facility cards also keep their contextual onboarding action.</p></div><Button onClick={()=>{setRole('facility_don');setOnboardingContext('New DON / facility-manager account');setCreate(true);}}>Onboard DON / facility manager</Button></div></section><AgencyManagement key="people-providers" initialSection="facilities" embedded onOnboard={(nextRole,context)=>{setRole(nextRole);setOnboardingContext(context);setCreate(true);}} onManageAccount={profileId=>{const person=data.profiles.find(item=>item.id===profileId);if(person)edit(person);}} onChanged={() => { void load(); }} /></>}
        {peopleView === 'credentials' && <div className="space-y-6">{canClinical&&<VerificationAdmin people={data.profiles} onStaffClick={id=>{if(canOperations){setCommandStaffId(id);setTab('Operations');}}} />}{canFinance&&<TaxDocumentAdmin people={data.profiles}/>}</div>}
      </>}
      {tab === 'People' && peopleView === 'logins' && <>
        <FamilyCard title="Authentication vs. authorization"><p className="text-sm leading-6 text-slate-600">Supabase Auth owns identities, signed account links, passwords, and sessions. The verified Orellis Resend domain delivers account email. Profiles separately own agency roles and approval status; Twilio is not used for login verification.</p></FamilyCard>
        <h2 className="font-serif text-lg font-semibold">Auth users without profiles</h2>
        {data.auth_users.map(u => <section key={u.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4"><p className="break-all text-sm font-semibold">{u.email}</p><Badge kind={u.confirmed ? 'green' : 'gold'}>{u.confirmed ? 'Email confirmed' : 'Email unconfirmed'}</Badge><p className="break-all text-sm text-slate-600">Auth UID: {u.id}</p><p className="text-sm leading-6 text-slate-600">Create a pending profile with this email, then link this identity using Manage role & access.</p><Button secondary onClick={() => { setPeopleView('accounts'); setCreate(true); setRole('family'); }}>Add account profile</Button></section>)}
        {!loading && !data.auth_users.length && !error && <p className="rounded-xl bg-white p-4 text-sm">No unlinked Auth users.</p>}
        <h2 className="font-serif text-lg font-semibold">Linked accounts</h2>
        {data.profiles.filter(p => p.auth_user_id).map(accountCard)}
      </>}
      {tab === 'Audit' && <>
        <p className="text-sm leading-6 text-slate-600">Latest 100 administrative changes. Each audit row is recorded in the same transaction as its database change.</p>
        {data.audit.map(a => <article key={a.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4"><Badge kind="gold">{a.action.replace(/_/g, ' ')}</Badge><p className="text-sm font-semibold">{data.profiles.find(p => p.id === a.target_profile_id)?.full_name || a.after_state.client_name || a.after_state.facility_name || a.after_state.title || 'Agency record'}</p><p className="text-sm text-slate-600">{new Date(a.created_at).toLocaleString()}</p><details className="text-sm"><summary className={`min-h-11 cursor-pointer py-3 ${focus}`}>View recorded changes</summary><div className="space-y-2">{Object.keys(a.after_state).filter(key => !['id','created_at','auth_user_id','file_url'].includes(key) && JSON.stringify(a.before_state[key]) !== JSON.stringify(a.after_state[key])).map(key => <p key={key} className="break-words leading-6"><span className="font-semibold">{key.replace(/_/g,' ')}:</span> {String(a.before_state[key] ?? 'Not set')} → {String(a.after_state[key] ?? 'Not set')}</p>)}</div></details></article>)}
        {!loading && !data.audit.length && !error && <p className="rounded-xl bg-white p-4 text-sm">No administrator changes recorded yet.</p>}
      </>}
      {tab === 'Operations' && <>{canOperations && <ShiftOvertime />}<AgencyManagement key={`operations-${commandStaffId||'board'}`} initialSection="shifts" initialStaffId={commandStaffId||undefined} embedded onChanged={() => { void load(); }} /></>}
      {tab === 'Billing' && <ServiceBilling />}
      {tab === 'Payroll' && <PayrollExport />}
      {tab === 'Messages' && canCommunications && <div className="space-y-6"><CareCoordinatorInbox /><AdminMessages /></div>}
      {tab === 'Publishing' && <AdminPublishing onChanged={() => { void load(); }} />}
      {tab === 'Security' && <AdminSecurity key={securityPerson || 'security'} people={data.profiles} initialPerson={securityPerson} onChanged={() => { void load(); }} />}
      {tab === 'SQL library' && <AdminSqlSetup />}
    </div>
    </main>
    {details && <Sheet desktopPanel fullHeight title={`Edit ${details.full_name}`} close={() => setDetails(null)}><AgencyManagement key={details.id} initialSection="profiles" recordId={details.id} embedded onChanged={() => { void load(); }} /></Sheet>}
    {editing && <Sheet desktopPanel fullHeight title="Manage account access" close={() => { if (!busy) setEditing(null); }}><form className="space-y-4" onSubmit={async e => {
      e.preventDefault(); if (busy || !confirm) return; setBusy(true); setError('');
      try {
        const result = await supabase.rpc('orellis_admin_update_profile', { target: editing.id, requested_role: role, requested_status: access, linked_auth: authId || null });
        if (result.error) throw result.error;
        setEditing(null); setNotice('Role, Auth link, and access status saved to Supabase. Audit entry recorded.'); await load();
      } catch (cause) { setEditing(null);setError(cloudError(cause)); } finally { setBusy(false); }
    }}><p className="text-base font-semibold">{editing.full_name}</p><p className="break-all text-sm text-slate-600">{editing.email}</p>
      <label className="block space-y-2 text-sm font-semibold"><span>Agency role</span><select value={role} onChange={e => setRole(e.target.value as AccountRole)} className={field}>{accountRoles.map(r => <option key={r} value={r}>{accountLabels[r]}</option>)}</select></label>
      <label className="block space-y-2 text-sm font-semibold"><span>Access approval</span><select value={access} onChange={e => setAccess(e.target.value as AdminAccount['access_status'])} className={field}>{['PENDING', 'ACTIVE', 'SUSPENDED'].map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-2 text-sm font-semibold"><span>Linked Auth user</span><select value={authId} onChange={e => setAuthId(e.target.value)} className={field}><option value="">Not linked</option>{editing.auth_user_id && <option value={editing.auth_user_id}>Current linked account</option>}{data.auth_users.filter(u => u.email.toLowerCase() === editing.email.toLowerCase()).map(u => <option key={u.id} value={u.id}>{u.email} · {u.confirmed ? 'Confirmed' : 'Unconfirmed'}</option>)}</select></label>
      <p className="text-sm leading-6 text-slate-600">Active access requires a matching Auth link. Suspension blocks application data access. Existing patient and facility assignments are not changed by a role edit.</p>
      <label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-navy" required /><span>I verified this person’s identity and agency role and authorize this access change.</span></label>
      {error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}
      <Button type="submit" disabled={busy || !confirm || access === 'ACTIVE' && !authId}>{busy ? 'Saving…' : 'Save role & approval'}</Button>
    </form></Sheet>}
    {create && <Sheet desktopPanel fullHeight title={role==='family'?'Onboard responsible party':role==='facility_don'?'Onboard DON / facility manager':role==='clinician_rn'?'Onboard registered nurse':'Onboard care staff'} close={() => { if (!busy) {setCreate(false);setOnboardingContext('');} }}><AdminOnboarding initialRole={role} lockRole contextLabel={onboardingContext} onBusy={setBusy} onComplete={message=>{setCreate(false);setOnboardingContext('');setNotice(message);void load();}}/></Sheet>}
  </div></div>;
}

function AdminRoute() {
  const cloud = useBackend();
  const [error, setError] = useState('');
  async function exit() { try { await cloud.signOut(); window.location.assign('/'); } catch(e) { setError(cloudError(e)); } }
  if (cloud.ready && cloud.mode === 'live' && cloud.profile?.role === 'admin') return <><AdminApp onExit={() => { void exit(); }} />{error && <p role="alert" className="fixed bottom-5 right-5 z-[60] max-w-sm rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</p>}</>;
  return <main className="grid min-h-dvh bg-[#f5f7fa] font-serif text-navy lg:grid-cols-2"><section className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col xl:p-20"><p className="text-sm font-semibold uppercase tracking-[.2em] text-[#e9ce81]">Orellis Care Partners</p><div className="my-auto max-w-lg py-16"><svg viewBox="0 0 160 100" className="mb-10 h-28 w-44 text-[#e9ce81]" fill="none" aria-hidden="true"><path d="M20 85V45l35-23 35 23v40M55 85V57m35 28h50V28L110 9 80 28" stroke="currentColor" strokeWidth="2" /><path d="M17 87h126M102 45h16m-16 12h16m-16 12h16" stroke="currentColor" strokeWidth="2" /></svg><h1 className="text-5xl font-semibold leading-tight tracking-tight">Your agency.<br /><span className="text-[#e9ce81]">One connected<br />workspace.</span></h1><p className="mt-7 text-base leading-8 text-slate-200">Bring your people, care operations, and digital experience together. Built for the team behind exceptional care.</p><div className="mt-10 grid gap-5 border-t border-[#35516e] pt-8">{['People & access management','Care operations & scheduling','Identity security & audit trails'].map(text => <p key={text} className="flex items-center gap-3 text-sm"><span className="h-1.5 w-1.5 rounded-full bg-[#e9ce81]" />{text}</p>)}</div></div><p className="text-sm text-slate-200">Serving communities across Maryland.</p></section><section className="flex items-center justify-center px-5 py-10 sm:px-12"><div className="w-full max-w-md"><div className="mb-10 flex items-center gap-3"><Logo size="compact" /><div><p className="text-lg font-semibold">Orellis Administration</p><p className="mt-1 text-sm text-slate-600">Agency management console</p></div></div><Badge kind="gold">AUTHORIZED PERSONNEL ONLY</Badge><h2 className="mt-5 text-3xl font-semibold tracking-tight">Welcome to your workspace.</h2><p className="mb-7 mt-3 text-sm leading-6 text-slate-600">Sign in to manage your agency. Administrator access is separate from the staff and family app.</p>{cloud.mode === 'demo' ? <Button onClick={() => { void cloud.signOut(); }}>Exit demo to sign in</Button> : <AuthPanel adminOnly />}{cloud.session && <button className={`mt-4 min-h-11 text-sm font-semibold ${focus}`} onClick={() => { void exit(); }}>Sign out of this account</button>}{error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}<a href="/" className={`mt-6 flex min-h-11 items-center text-sm font-semibold text-slate-600 ${focus}`}>← Back to the care app</a></div></section></main>;
}

export default function OrellisApp() {
  return window.location.pathname === '/website' ? <AgencyWebsite /> : window.location.pathname === '/auth/complete' ? <CompletePassword /> : <FirstSignInGate><AuthenticationGate>{window.location.pathname.startsWith('/agencies') ? <AgencyWorkspace /> : window.location.pathname === '/account/security' ? <AccountSecurity /> : window.location.pathname.startsWith('/admin') ? <AdminRoute /> : <OrellisWorkspace />}</AuthenticationGate></FirstSignInGate>;
}
function OrellisWorkspace() {
  const cloud = useBackend(), live = cloud.mode === 'live';
  useMobileErgonomics();
  const [stage, setStage] = useState<'splash' | 'intro' | 'login' | 'app' | 'family' | 'facility' | 'admin'>(() => window.location.pathname === '/' && !window.location.search && !window.location.hash ? 'splash' : 'login');
  const [role, setRole] = useState<Role>('cna');
  const [tab, setTab] = useState<Tab>('Home');
  const [demoStore, setDemoStore] = useState<Store>(empty);
  const [modal, setModal] = useState(() => window.location.pathname.startsWith('/admin') ? 'Administrator sign-in' : '');
  const [selected, setSelected] = useState<number | string>(1);
  const [schedule, setSchedule] = useState(false);
  const [scheduleMonth, setScheduleMonth] = useState(() => { const date=marylandCalendarDate(new Date());return new Date(date.getFullYear(),date.getMonth(),1); });
  const [scheduleDate, setScheduleDate] = useState(() => marylandDateKey(new Date()));
  const [filter, setFilter] = useState('All');
  const [city, setCity] = useState('All locations');
  const [region, setRegion] = useState('All regions'), [county, setCounty] = useState('All counties');
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState('');
  const [payerInfo, setPayerInfo] = useState(false);
  const [packetBusy, setPacketBusy] = useState(false);
  const [packetError, setPacketError] = useState('');
  const [calloutReason,setCalloutReason]=useState('SICK_MEDICAL'),[calloutBusy,setCalloutBusy]=useState(false),[calloutError,setCalloutError]=useState(''),[lateCalloutAcknowledged,setLateCalloutAcknowledged]=useState(false);
  const [gpsBusy,setGpsBusy]=useState(false),[gpsError,setGpsError]=useState(''),[gpsPosition,setGpsPosition]=useState<(VisitMapPoint&{accuracy:number})|null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const prefs = read<{ availability: string[]; packetOutbox?: Store['packetOutbox'] }>('orellis-clinician-preferences', { availability: [] });
  const store: Store = live ? { claims: cloud.shifts.filter(s => s.assignee_id === cloud.profile?.id||s.floating_staff_id===cloud.profile?.id).map(s => s.id), availability: prefs.availability, packetOutbox: prefs.packetOutbox, renewals: Object.fromEntries(cloud.credentials.map(c => [c.kind, c.file_name])), visit: cloud.visit as unknown as Visit } : demoStore;
  const storeRef = useRef(store); storeRef.current = store;
  function setStore(value: Store | ((previous: Store) => Store)) {
    if (!live) { setDemoStore(value); return; }
    const next = typeof value === 'function' ? value(storeRef.current) : value;
    if (JSON.stringify(next.visit) !== JSON.stringify(storeRef.current.visit)) cloud.updateVisit(next.visit);
    persistRemoteWorkspace('orellis-clinician-preferences', { availability: next.availability, packetOutbox: next.packetOutbox || [] });
    storeRef.current = next;
  }
  const shifts: { id: number | string; name: string; city: string; distance: string; time: string; day: string; date: Date; type: string; role: string; rate: number; urgent: boolean; required: string; status?: string; floating?: boolean; is_posted_to_live_feed?:boolean; calledOut?:boolean; noShow?:boolean }[] = live ? cloud.shifts.filter(s=>!s.is_demo).map((s: ShiftRow) => ({
    id: s.id, name: s.title, city: s.city, distance: '—', time: `${marylandTime(new Date(s.starts_at))} – ${marylandTime(new Date(s.ends_at))} ET`, day: marylandDateKey(new Date(s.starts_at)) === marylandDateKey(new Date(now)) ? 'Today' : new Date(s.starts_at).toLocaleDateString('en-US', { timeZone: marylandTimeZone, weekday: 'short', month: 'short', day: 'numeric' }), date:new Date(s.starts_at), type: ({FACILITY:'Facility',HOSPITAL:'Hospital',GROUP_HOME:'Group Home',PRIVATE_HOME_CARE:'Private Home Care'} as const)[s.care_setting], role: s.required_role === 'caregiver_cna' ? 'cna' : 'rn', rate: Number(s.pay_rate), urgent: s.urgent, required: `${s.role_required} · ${s.care_setting==='PRIVATE_HOME_CARE'?'Assigned plan of care':'Facility credentials'}`, status: s.status, floating:s.floating_staff_id===cloud.profile?.id,is_posted_to_live_feed:s.is_posted_to_live_feed,calledOut:Boolean(s.call_out_reported_at)&&(s.previous_staff_id===cloud.profile?.id||s.call_out_reported_by===cloud.profile?.id),noShow:['no_show','no-show','noshow'].includes(s.status.toLowerCase())&&(s.assignee_id===cloud.profile?.id||s.previous_staff_id===cloud.profile?.id)||s.status==='confirmed'&&s.assignee_id===cloud.profile?.id&&Date.parse(s.ends_at)<now&&!cloud.logs.some(log=>log.shift_id===s.id),
  })) : demoShifts.map(shift=>({...shift,date:dateForShiftLabel(shift.day)}));
  const base = people[role], assigned = cloud.currentShift;
  const assignedRecipient=cloud.recipients.find(r=>r.id===assigned?.recipient_id);
  const assignedFacility=cloud.facilities.find(f=>f.id===assigned?.facility_id);
  const activeLog=cloud.logs.find(log=>log.shift_id===assigned?.id);
  const recordedPosition=activeLog?.ended_at&&activeLog.clock_out_latitude!=null&&activeLog.clock_out_longitude!=null
    ?{lat:activeLog.clock_out_latitude,lng:activeLog.clock_out_longitude}
    :activeLog?.clock_in_latitude!=null&&activeLog.clock_in_longitude!=null?{lat:activeLog.clock_in_latitude,lng:activeLog.clock_in_longitude}:null;
  const serviceLocation=assignedRecipient?.service_latitude!=null&&assignedRecipient.service_longitude!=null
    ? {lat:assignedRecipient.service_latitude,lng:assignedRecipient.service_longitude}
    : assignedFacility?.service_latitude!=null&&assignedFacility.service_longitude!=null
      ? {lat:assignedFacility.service_latitude,lng:assignedFacility.service_longitude}
      : null;
  const privateHomeCare=!live||assigned?.care_setting==='PRIVATE_HOME_CARE';
  const activeCareTasks=privateHomeCare?(live?assigned?.care_plan_tasks||[]:careTasks):[];
  const responsibleParty=live?cloud.team.find(person=>person.id===assignedRecipient?.guardian_id)||cloud.team.find(person=>person.id===assignedRecipient?.care_recipient_profile_id):null;
  const responsibleName=live?responsibleParty?.full_name||'Responsible family member':'Eleanor Vance';
  const responsiblePhone=dispatchPhone(live?responsibleParty?.phone:'301-555-0148');
  const responsibleEmail=publicEmail(live?responsibleParty?.email||'':'eleanor.vance@example.com');
  const assignedManagerLink=assignedFacility
    ?cloud.facilityManagers.find(link=>link.facility_id===assignedFacility.id&&link.active&&link.is_primary)
      ||cloud.facilityManagers.find(link=>link.facility_id===assignedFacility.id&&link.active)
    :undefined;
  const assignedManager=cloud.team.find(person=>person.id===assignedManagerLink?.profile_id);
  const assignedManagerName=assignedManager?.full_name||'Facility manager';
  const assignedManagerTitle=assignedManagerLink?.manager_title||assignedManager?.title_badge||'Facility manager / DON';
  const assignedManagerPhone=dispatchPhone(assignedManager?.phone);
  const assignedManagerEmail=publicEmail(assignedManager?.email||'');
  const assignedDate=assigned?new Date(assigned.starts_at).toLocaleDateString('en-US',{timeZone:marylandTimeZone,weekday:'long',month:'long',day:'numeric',year:'numeric'}):'Not scheduled';
  const assignedLocation=assignedFacility
    ?[assignedFacility.address,[assignedFacility.city,assignedFacility.state||'MD',assignedFacility.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    :assigned?`${assigned.city}, MD`:'Select an available shift';
  const p = live ? { ...base, name: cloud.profile?.full_name || '', short: cloud.profile?.full_name.split(' ')[0] || '', initials: cloud.profile?.full_name.split(' ').map(n => n[0]).join('').slice(0, 2) || '', city: cloud.profile?.city || '', id: cloud.profile?.id.slice(0, 8) || '', client: assignedRecipient?.preferred_name||assignedRecipient?.full_name || assignedFacility?.facility_name || assigned?.title || 'No assigned shift', clientPhoto:assignedRecipient?.avatar_url||'', location: assignedLocation, unit: assigned?.unit || 'No care assignment', date:assignedDate, time: assigned ? shifts.find(s => s.id === assigned.id)?.time || '' : 'Not scheduled', rate: Number(assigned?.pay_rate || 0), facilityLogo:assignedFacility?.logo_url||'',facilityType:assignedFacility?.facility_type||'',facilityName:assignedFacility?.facility_name||'',hours: [] } : {...base,date:'Today',clientPhoto:role==='cna'?'/images/demo-arthur.webp':''};
  const visit = store.visit;
  const identityRef = useRef({ role, stage });
  identityRef.current = { role, stage };
  useEffect(() => {
    if (!document.querySelector('link[rel="manifest"]')) { const link = document.createElement('link'); link.rel = 'manifest'; link.href = '/manifest.webmanifest'; document.head.appendChild(link); }
    if (!document.querySelector('link[rel="apple-touch-icon"]')) { const link = document.createElement('link'); link.rel = 'apple-touch-icon'; link.href = '/images/orellis-apple-touch-180.png'; document.head.appendChild(link); }
    if (!document.querySelector('meta[name="theme-color"]')) { const meta = document.createElement('meta'); meta.name = 'theme-color'; meta.content = '#0A2240'; document.head.appendChild(meta); }
  }, []);
  useEffect(() => { if (stage === 'app' && !live) saveClinician(role, demoStore); }, [demoStore, role, stage, live]);
  useEffect(() => {
    if (cloud.mode === 'demo' && cloud.demoRole) {
      setModal('');
      if (cloud.demoRole === 'family') { if (!window.location.pathname.startsWith('/family/')) window.history.replaceState({}, '', '/family/home'); setStage('family'); }
      else if (cloud.demoRole === 'facility_don') { if (!window.location.pathname.startsWith('/facility/')) window.history.replaceState({}, '', '/facility/overview'); setStage('facility'); }
      else { const r = cloud.demoRole === 'caregiver_cna' ? 'cna' : 'rn'; setRole(r); setDemoStore(read(`orellis-mobile-${r}`, empty)); setTab('Home'); setStage('app'); }
      return;
    }
    if (live && cloud.ready && cloud.profile) {
      setModal('');
      if (cloud.profile.role === 'admin') { window.history.replaceState({}, '', '/admin'); setStage('admin'); }
      else if (cloud.profile.role === 'facility_don') { if (!window.location.pathname.startsWith('/facility/')) window.history.replaceState({}, '', '/facility/overview'); setStage('facility'); }
      else if (cloud.profile.role === 'family') { if (!window.location.pathname.startsWith('/family/')) window.history.replaceState({}, '', '/family/home'); setStage('family'); }
      else { window.history.replaceState({}, '', '/workspace'); setRole(cloud.profile.role === 'caregiver_cna' ? 'cna' : 'rn'); setTab('Home'); setStage('app'); }
    } else if (!cloud.loading && cloud.mode === 'signed-out' && (stage === 'app' || stage === 'family' || stage === 'facility' || stage === 'admin' || /^\/(family|facility|admin)(\/|$)/.test(window.location.pathname))) setStage('login');
  }, [live, cloud.ready, cloud.profile?.id, cloud.profile?.role, cloud.loading, cloud.mode, cloud.demoRole]);
  useEffect(() => {
    const activeTimer = Boolean(visit.start && !visit.end);
    const t = setInterval(() => setNow(Date.now()), activeTimer ? 1000 : 60000);
    return () => clearInterval(t);
  }, [visit.start, visit.end]);
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }); setNotice(''); }, [tab, stage]);
  async function exit() { try { await cloud.signOut(); window.history.replaceState({}, '', '/workspace'); setModal(''); setStage('login'); } catch (e) { toast('Sign-out paused', cloudError(e)); } }
  function updateVisit(patch: Partial<Visit>) { setStore(s => ({ ...s, visit: { ...s.visit, ...patch } })); }
  useEffect(()=>{
    if(!live||role!=='cna'||!visit.start||visit.end)return;
    const authorized=visit.tasks.filter(task=>activeCareTasks.includes(task));
    if(authorized.length!==visit.tasks.length)updateVisit({tasks:authorized});
  },[live,role,visit.start,visit.end,visit.tasks,activeCareTasks]);
  const elapsed = visit.start ? Math.max(0, (visit.end || now) - visit.start) : 0;
  const seconds = Math.floor(elapsed / 1000);
  const timer = `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const breakRunning = Boolean(visit.mealStartedAt && !visit.mealEndedAt && !visit.end);
  const breakMs = visit.end && visit.recordedMealMinutes !== undefined ? visit.recordedMealMinutes * 60000 : visit.mealStartedAt ? Math.max(0, (visit.mealEndedAt || visit.end || now) - visit.mealStartedAt) : visit.meal ? 30 * 60000 : 0;
  const paidHours = live && activeLog?.auto_clocked_out && assigned
    ? timecardHours(activeLog,assigned)
    : Math.max(0, (elapsed - breakMs) / 3600000);
  const completedLogs = cloud.logs.filter(log => log.clinician_id === cloud.profile?.id && log.ended_at);
  const staffFinancialEntries: FinancialEntry[] = live ? completedLogs.map(log=>{
    const shift=cloud.shifts.find(item=>item.id===log.shift_id),entryHours=shift?.status==='approved'?timecardHours(log,shift):0,rate=Number(shift?.pay_rate||0);
    return {id:log.id,date:shift?.shift_date||log.started_at.slice(0,10),label:'Approved care shift',detail:'Recorded work time',hours:entryHours,rate,amount:entryHours*rate};
  }).filter(entry=>entry.hours>0&&entry.rate>0) : [{
    id:'demo-current',date:dateKey(new Date()),label:'Approved care shift',detail:'Recorded work time',hours:p.hours.reduce((a,b)=>a+b,0)+(visit.end?paidHours:0),rate:p.rate,amount:(p.hours.reduce((a,b)=>a+b,0)+(visit.end?paidHours:0))*p.rate,
  }];
  const activePayPeriod=payPeriodFor(new Date(now));
  const currentPayEntries=staffFinancialEntries.filter(entry=>inPeriod(entry,activePayPeriod));
  const worked = currentPayEntries.reduce((sum,entry)=>sum+entry.hours,0);
  const gross = currentPayEntries.reduce((sum,entry)=>sum+entry.amount,0);
  const ownCredentials = cloud.credentials.filter(c => c.staff_id === cloud.profile?.id);
  const readiness = live ? ownCredentials.length ? `${Math.round(ownCredentials.filter(c => c.status === 'verified' && c.expires_on >= new Date().toISOString().slice(0, 10)).length / ownCredentials.length * 100)}%` : '0%' : '100%';
  const selectedShift = shifts.find(s => s.id === selected);
  const selectedLiveShift=live&&selectedShift?cloud.shifts.find(shift=>shift.id===selectedShift.id):undefined;
  const selectedServiceLocation=selectedLiveShift?.recipient_id
    ?cloud.recipients.find(recipient=>recipient.id===selectedLiveShift.recipient_id)
    :cloud.facilities.find(facility=>facility.id===selectedLiveShift?.facility_id);
  const selectedFullAddress=selectedServiceLocation
    ?[selectedServiceLocation.address,[selectedServiceLocation.city,selectedServiceLocation.state||'MD',selectedServiceLocation.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    :'';
  const calloutNoticeMinutes=selectedShift?Math.max(0,Math.floor((selectedShift.date.getTime()-now)/60000)):0;
  const lateCallout=calloutNoticeMinutes<120;
  const visibleShifts = shifts.filter(s => {
    const inRequestedView = schedule
      ? store.claims.includes(s.id) && (!live || s.status === 'confirmed' || s.status === 'active')
      : !store.claims.includes(s.id) && (!live || s.status === 'open'&&s.is_posted_to_live_feed&&s.date.getTime()>now);
    return s.role === role && inRequestedView && (filter === 'All' || s.type === filter || filter === 'Urgent' && s.urgent) && matchesMarylandLocation(s.city,region,county,city);
  });
  const confirmedShifts=shifts.filter(s=>s.role===role&&(store.claims.includes(s.id)||Boolean(s.calledOut||s.noShow))&&(!live||['confirmed','active','completed','approved'].includes(s.status||'')||Boolean(s.calledOut||s.noShow)));
  const calendarStart=new Date(scheduleMonth);calendarStart.setDate(1-((calendarStart.getDay()+6)%7));
  const calendarDays=Array.from({length:42},(_,index)=>shiftedDate(calendarStart,index));
  const scheduleDayShifts=confirmedShifts.filter(shift=>(live?marylandDateKey(shift.date):dateKey(shift.date))===scheduleDate);
  const clearShiftFilters = () => { setFilter('All'); setCity('All locations'); setRegion('All regions'); setCounty('All counties'); };
  const resetShiftFilters = () => { clearShiftFilters(); toast('Filters reset', 'Showing all locations and shift types in this view.'); };
  const navigate = (next: Tab) => { setTab(next); if (next === 'Shifts' && tab === 'Home') { setCity('All locations'); setRegion('All regions'); setCounty('All counties'); } setModal(!live && next === 'EVV' && !visit.start && !visit.gps ? 'GPS Permission & Geofence Check' : ''); };
  const start = () => { navigate('EVV'); if (!live && !visit.start) setModal('GPS Permission & Geofence Check'); };
  async function startLiveVisit(){
    if(gpsBusy)return;setGpsBusy(true);setGpsError('');
    try{
      if(!navigator.geolocation)throw new Error('This browser does not provide location services.');
      const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}));
      setGpsPosition({lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy});
      await cloud.startVisit(position.coords.latitude,position.coords.longitude,position.coords.accuracy);
      setNow(Date.now());toast('Clock-in verified','Shift time and authorized service geofence confirmed.');
    }catch(error){const code=typeof error==='object'&&error!==null&&'code' in error?Number(error.code):0;setGpsError(code?code===1?'Location permission is required to clock in. Enable precise location and retry.':'A precise location fix was unavailable. Move near a window and retry.':cloudError(error));}
    finally{setGpsBusy(false);}
  }
  const visitPay = paidHours * p.rate;
  const canSign = Boolean(visit.start) && !visit.end && !breakRunning && (role === 'rn' || !privateHomeCare || activeCareTasks.length>0&&activeCareTasks.every(task=>visit.tasks.includes(task))&&Boolean(visit.note.trim()));
  async function preparePacket(to?: string) {
    setPacketBusy(true); setPacketError('');
    try {
      const file = await makeAuditPdf(role, store.renewals);
      if (identityRef.current.role !== role || identityRef.current.stage !== 'app') return;
      downloadPdf(file);
      if (to) setStore(s => ({ ...s, packetOutbox: [...(s.packetOutbox || []), { to, created: new Date().toISOString(), fileName: file.name }] }));
      setModal('');
      toast(to ? 'PDF prepared and request recorded' : 'PDF packet downloaded', to ? 'The popup is closed. No email was sent and no live credentials were shared.' : 'The branded sample packet is ready for review.');
    } catch { const detail='Unable to prepare the PDF. Please try again.';setPacketError(detail);setModal('');toast('PDF not prepared',detail); }
    finally { setPacketBusy(false); }
  }
  async function changeClaim(id: number | string, cancel = false) {
    try { if (live) await cloud.claimShift(String(id), cancel); else setStore(s => ({ ...s, claims: cancel ? s.claims.filter(x => x !== id) : [...s.claims, id] })); setSchedule(true); setFilter('All'); setModal(''); navigate('Shifts'); }
    catch (e) { setModal(''); toast('Shift not changed', cloudError(e)); }
  }
  async function reportStaffCallout(event:React.FormEvent){
    event.preventDefault();if(!selectedShift||calloutBusy||lateCallout&&!lateCalloutAcknowledged)return;
    setCalloutBusy(true);setCalloutError('');
    try{
      if(live){
        const result=await cloud.reportCallout(String(selectedShift.id),calloutReason,lateCalloutAcknowledged);
        setNotice(result.late_notice?'Late-notice call-out recorded for supervisor review. Dispatch and the live shift feed were updated.':'Call-out recorded within the two-hour policy. Dispatch and the live shift feed were updated.');
      }else{
        setStore(s=>({...s,claims:s.claims.filter(id=>id!==selectedShift.id)}));
        setNotice('Demo call-out recorded locally. No dispatch system or live shift feed was changed.');
      }
      setSchedule(true);setFilter('All');setLateCalloutAcknowledged(false);setModal('');navigate('Shifts');
    }catch(error){const detail=cloudError(error);setCalloutError(detail);setModal('');toast('Call-out not recorded',detail);}
    finally{setCalloutBusy(false);}
  }
  function renderShiftCard(id: number | string, compact = false) {
    const s = shifts.find(x => x.id === id)!;
    const claimed = store.claims.includes(id);
    return <article key={id} className={`workspace-shift-card shrink-0 rounded-2xl border border-slate-200 bg-white p-4 ${compact ? 'w-[278px] snap-start' : ''}`}>
      <div className="mb-3 flex items-center justify-between gap-2"><Badge kind={s.urgent ? 'red' : 'gold'}>{s.urgent ? 'Urgent call-out' : s.type}</Badge><span className="text-sm text-slate-600">{s.day}</span></div>
      <h3 className="text-base font-semibold leading-6">{s.name}</h3><p className="mt-1 flex items-center gap-1 text-sm text-slate-600"><Icon name="pin" className="!h-3.5 !w-3.5" />{s.city} · {s.distance === '—' ? 'Distance not calculated' : `${s.distance} mi · Sample distance`}</p>
      {!compact && <p className="mt-3 text-sm text-slate-600">{s.required}</p>}
      <div className="mt-3 flex items-center justify-between gap-2"><p className="text-sm text-slate-600">{s.time}</p><p className="whitespace-nowrap font-semibold">${s.rate.toFixed(2)}<span className="text-xs font-normal text-slate-600">/hr</span></p></div>
      {s.urgent && <p className="mt-3 flex items-center gap-1 text-xs font-medium text-[#896511]"><Icon name="bolt" className="!h-3.5 !w-3.5" />+$3/hr rapid fill bonus included</p>}
      <button className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold ${claimed ? 'bg-emerald-50 text-emerald-800' : 'bg-[#f3f5f8] text-navy'} ${focus}`} onClick={() => { setSelected(id); setModal(claimed ? 'Confirmed shift' : 'Claim shift'); }}>{claimed ? 'View confirmed shift' : 'View & claim shift'}<Icon name="arrow" className="!h-4 !w-4" /></button>
    </article>;
  }
  if ((stage === 'splash' || stage === 'intro') && !cloud.session) return <WelcomeExperience startAtIntroduction={stage === 'intro'} onContinue={() => setStage('login')} />;
  if (stage === 'login' || stage === 'splash' || stage === 'intro' || cloud.mode === 'signed-out') return <PublicLogin announcement={<MobileWelcome />} installation={<InstallBanner />} onIntroduction={() => setStage('intro')} />;
  if (stage === 'admin' && live && cloud.profile?.role === 'admin') return <AdminApp onExit={() => { void exit(); }} />;
  if (stage === 'facility') return <FacilityApp onExit={() => { void exit(); }} />;
  if (stage === 'family') return <FamilyApp onExit={() => { void exit(); }} />;
  return <div className="flex min-h-dvh w-full overflow-x-hidden bg-[#f4f6f9] font-sans text-navy">
    <div className={mobileFrame}>
      {stage === 'app' && <>
        <WorkspaceNavigation items={(['Home','Shifts','EVV','Credentials','Profile'] as Tab[]).map(t=>({value:t,label:t==='EVV'?'Clock-in & documentation':t==='Home'?'Overview':t,icon:t}))} active={tab} onNavigate={navigate} name={p.name} role={role==='rn'?'Nursing workspace':'Care professional workspace'} onSupport={()=>setModal('Bowie dispatch')} onExit={()=>{void exit();}}/>
        <RoleHeader name={p.name} badge={p.role} audience={role} viewKey={tab} onSwitch={() => { void exit(); }} onDispatch={() => setModal('Bowie dispatch')} onDismissPanel={() => setModal('')} onNotificationAction={kind => { if (kind === 'shift'||/SHIFT|CLOCK/.test(kind)) { setSchedule(false); clearShiftFilters(); navigate('Shifts'); } else navigate('Profile'); }} />
        <div ref={scroll} role="main" className="workspace-content mx-auto min-h-0 w-full max-w-5xl flex-1 overflow-y-auto overscroll-contain px-5 pb-7 pt-5 sm:px-8 sm:pt-8">
          <WorkspacePageHeading section={tab==='EVV'?'Clock-in & documentation':tab==='Home'?'Overview':tab} role={role==='rn'?'Nursing workspace':'Care professional workspace'}/>
          <WorkspaceMotionControls/>
          <div className="mb-5"><ConnectionStatus /></div>
          {tab === 'Home' && <div className="desktop-dashboard">
            <div className="mb-5 flex items-center justify-between gap-2"><div className="min-w-0"><p className="text-sm text-slate-600">Welcome back,</p><h1 className="mt-0.5 font-serif text-[27px] leading-tight">{p.name}</h1><p className="mt-1 text-sm text-slate-600">{p.role}</p></div><Avatar name={p.name} /></div>
            <div className="mb-5 flex items-center justify-between"><Badge kind="gold">{live && !cloud.profile?.w2_verified ? 'W-2 review pending' : 'W-2 Verified'}</Badge><time dateTime={new Date(now).toISOString()} className="text-right text-sm text-slate-600">{new Date(now).toLocaleDateString('en-US', { timeZone: marylandTimeZone, weekday: 'short', month: 'short', day: 'numeric' })}<br/><span className="text-xs">{marylandTime(new Date(now))} ET</span></time></div>
            <ActiveShiftCard p={p} visit={visit} role={role} live={live} assigned={Boolean(assigned)} onStart={start} onFind={() => navigate('Shifts')} />
            {((!live&&role==='cna')||(live&&assignedRecipient&&(assignedRecipient.guardian_id||assignedRecipient.care_recipient_profile_id)))&&<section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-3"><Avatar name={responsibleName} src={live?responsibleParty?.avatar_url||'':'/images/demo-eleanor.png'}/><div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]">Responsible party</p><h2 className="mt-1 truncate font-serif text-lg font-semibold">{responsibleName}</h2><p className="mt-1 text-sm text-slate-600">{live?responsibleParty?.city||'Contact profile not available':'Bowie, MD'} · Family contact profile</p></div></div>{responsibleParty?<button type="button" onClick={()=>setModal('Responsible party profile')} className={`mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-4 text-sm font-semibold ${focus}`}>View contact details<Icon name="arrow" className="!h-4 !w-4"/></button>:<p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">The linked responsible-party contact is not available to this account yet. Ask an administrator to apply the caregiver responsible-party access SQL and confirm the family profile is active.</p>}<p className="mt-3 text-sm leading-6 text-slate-600">This is the authorized family profile linked to the assigned care recipient, not the care recipient’s picture.</p></section>}
            {live&&assignedFacility&&<section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-3"><Avatar name={assignedManagerName} src={assignedManager?.avatar_url||''}/><div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]">Facility account manager</p><h2 className="mt-1 truncate font-serif text-lg font-semibold">{assignedManagerName}</h2><p className="mt-1 text-sm text-slate-600">{assignedManagerTitle}{assignedManager?.city?` · ${assignedManager.city}`:''}</p></div></div>{assignedManager?<button type="button" onClick={()=>setModal('Facility manager profile')} className={`mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-4 text-sm font-semibold ${focus}`}>View manager details<Icon name="arrow" className="!h-4 !w-4"/></button>:<p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">The facility manager profile is not available to this assigned staff account yet. Ask an administrator to apply the assigned staff facility-access migration.</p>}<p className="mt-3 text-sm leading-6 text-slate-600">This is the active DON or facility manager responsible for the facility account on your assigned shift.</p></section>}
            <aside className="desktop-shortcuts hidden flex-col rounded-2xl border border-slate-200 bg-white p-6 lg:flex"><p className="text-sm font-semibold uppercase tracking-[.12em] text-[#795b0c]">Your next step</p><h2 className="mt-3 font-serif text-2xl font-semibold">Everything you need.<br/>Right here in your browser.</h2><p className="mb-5 mt-4 text-sm leading-7 text-slate-600">Use the same workspace for your schedule, documentation, and account. No app download is needed.</p><div className="mt-auto space-y-3">{[{label:'Your confirmed schedule',detail:`${store.claims.filter(id=>shifts.some(s=>s.id===id&&s.role===role)).length} confirmed shifts`,icon:'Shifts',action:()=>{setSchedule(true);setFilter('All');navigate('Shifts');}},{label:'Credentials & documents',detail:live?'Review your agency records':'Explore sample credential records',icon:'Credentials',action:()=>navigate('Credentials')},{label:'Profile & earnings',detail:'Account details and estimated gross pay',icon:'Profile',action:()=>navigate('Profile')}].map(item=><button type="button" key={item.label} onClick={item.action} className={`flex min-h-16 w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 ${focus}`}><Icon name={item.icon} className="text-[#795b0c]"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-1 block text-sm leading-6 text-slate-600">{item.detail}</span></span><Icon name="arrow" className="!h-4 !w-4"/></button>)}</div></aside>
            <section className="desktop-metrics my-5 grid grid-cols-3 divide-x divide-slate-200 rounded-2xl border border-slate-200 bg-white py-4 text-center">{[[`${worked.toFixed(1)}`, 'Current pay-period hours'], [`$${gross.toFixed(0)}`, 'Current period gross'], [readiness, live ? 'Credentials current' : 'OHCQ ready']].map(([v, t], i) => <div key={t}><p className={`text-xl font-semibold ${i === 2 ? 'text-emerald-700' : ''}`}>{v}</p><p className="mt-1 text-sm text-slate-600">{t}</p></div>)}</section>
            <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 font-serif text-xl"><Icon name="bolt" className="!h-5 !w-5 text-[#9a7416]" />A little extra, nearby.</h2><button className={`min-h-11 text-xs font-semibold ${focus}`} onClick={() => { setFilter('Urgent'); navigate('Shifts'); }}>View all →</button></div><div className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-3">{shifts.filter(s => s.urgent && !store.claims.includes(s.id) && (!live || s.status === 'open'&&s.is_posted_to_live_feed&&s.date.getTime()>now)).map(s => renderShiftCard(s.id, true))}</div><p className="mt-2 text-center text-sm text-slate-600">Your next opportunity is closer than you think.</p>
          </div>}
          {tab === 'Shifts' && <>
            <p className="text-xs font-semibold uppercase tracking-[.15em] text-[#826214]">Work that works for you</p><h1 className="mb-5 mt-2 font-serif text-3xl">Find your next shift.</h1>
            <div role="tablist" aria-label="Shift view" className="mb-5 flex rounded-xl bg-[#e7ebf0] p-1">{['Available Shifts', 'Confirmed Schedule'].map((t, i) => <button role="tab" aria-selected={schedule === Boolean(i)} key={t} onClick={() => setSchedule(Boolean(i))} className={`min-h-12 flex-1 rounded-lg px-2 text-sm font-medium ${focus} ${schedule === Boolean(i) ? 'bg-white shadow-sm' : 'text-slate-600'}`}>{t}</button>)}</div>
            {schedule ? <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/50">
              <div className="mb-4 flex items-center justify-between gap-3"><button type="button" aria-label="Previous month" onClick={()=>setScheduleMonth(month=>new Date(month.getFullYear(),month.getMonth()-1,1))} className={`flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 ${focus}`}><Icon name="chevron" className="rotate-90"/></button><div className="text-center"><h2 className="font-serif text-xl font-semibold">{scheduleMonth.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</h2><p className="mt-1 text-xs text-slate-600">{confirmedShifts.length} confirmed shift{confirmedShifts.length===1?'':'s'}</p></div><button type="button" aria-label="Next month" onClick={()=>setScheduleMonth(month=>new Date(month.getFullYear(),month.getMonth()+1,1))} className={`flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 ${focus}`}><Icon name="chevron" className="-rotate-90"/></button></div>
              <div className="grid grid-cols-7 text-center">{['M','T','W','T','F','S','S'].map((day,index)=><span key={`${day}-${index}`} className="pb-2 text-xs font-semibold text-slate-500">{day}</span>)}{calendarDays.map(day=>{const key=dateKey(day),dayShifts=confirmedShifts.filter(shift=>(live?marylandDateKey(shift.date):dateKey(shift.date))===key),outside=day.getMonth()!==scheduleMonth.getMonth(),today=key===marylandDateKey(new Date(now)),disrupted=dayShifts.some(shift=>shift.calledOut||shift.noShow),completed=dayShifts.length>0&&dayShifts.every(shift=>['completed','approved'].includes(shift.status||'')),unfinishedToday=today&&dayShifts.length>0&&!completed&&!disrupted,statusLabel=disrupted?'call-out or no-show':completed?'completed':unfinishedToday?'today, awaiting completion':dayShifts.length?'confirmed':'';const marker=disrupted?'bg-red-600 text-white':completed?'bg-emerald-600 text-white':unfinishedToday?'bg-[#f3c94f] text-navy':'border border-[#c9a84e] bg-[#fcf9ef] text-navy';return <button type="button" key={key} aria-label={`${friendlyDate(day)}${dayShifts.length?`, ${dayShifts.length} shift${dayShifts.length===1?'':'s'}, ${statusLabel}`:', no schedule'}`} onClick={()=>{setScheduleDate(key);setModal('Schedule day');}} className={`relative flex min-h-12 items-center justify-center rounded-xl text-sm ${focus} ${outside?'text-slate-400':'text-navy'}`}><span className={`flex h-8 w-8 items-center justify-center rounded-full ${dayShifts.length?`font-semibold ${marker}`:today?'ring-1 ring-[#C59B27]':''}`}>{day.getDate()}</span></button>;})}</div>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-emerald-600"/>Completed</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-red-600"/>Call-out / no-show</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#f3c94f]"/>Today / unfinished</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full border border-[#c9a84e] bg-[#fcf9ef]"/>Confirmed</span><button type="button" onClick={()=>{const today=marylandCalendarDate(new Date(now));setScheduleMonth(new Date(today.getFullYear(),today.getMonth(),1));setScheduleDate(marylandDateKey(new Date(now)));}} className={`ml-auto min-h-11 font-semibold underline decoration-gold underline-offset-4 ${focus}`}>Today</button></div>
            </section> : <>
              <div className="-mx-5 mb-5 flex gap-2 overflow-x-auto px-5">{['All', 'Facility', 'Hospital', 'Group Home', 'Private Home Care', 'Urgent'].map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-12 shrink-0 rounded-full border px-4 text-sm ${focus} ${filter === f ? 'border-navy bg-navy text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{f === 'Urgent' ? 'High Pay / Urgent' : f}</button>)}</div>
              <MarylandLocationFilters value={{region,county,city}} extraCities={shifts.map(s=>s.city)} onChange={v=>{setRegion(v.region);setCounty(v.county);setCity(v.city);}} />
              <MarylandLocations demo={!live} accessToken={cloud.session?.access_token} selectedCity={city==='All locations'?undefined:city} onCitySelect={value=>{setRegion('All regions');setCounty('All counties');setCity(value);}} />
              {!live && <p className="mb-4 text-sm leading-7 text-slate-600">Statewide sample shifts are fictional—not current vacancies or confirmed service availability.</p>}
              <div className="mb-3 flex items-center justify-between"><p aria-live="polite" className="text-sm text-slate-600">{visibleShifts.length} matching available shifts · {p.role}</p><button onClick={resetShiftFilters} className={`min-h-12 text-sm font-semibold underline decoration-gold underline-offset-4 ${focus}`}>Reset Filters</button></div>
              <PagedRecords key={`${filter}:${region}:${county}:${city}`} items={visibleShifts} label="available shifts">{page => <div className="my-3 grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{page.map(s => renderShiftCard(s.id))}</div>}</PagedRecords>
              {visibleShifts.length === 0 && <section role="status" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f8f1dd] text-[#826214]"><Icon name="Shifts" className="!h-7 !w-7" /></span><h2 className="font-serif text-xl">A quieter moment, closer to home.</h2><p className="text-sm leading-6 text-slate-600">{filter === 'Urgent' && city === 'Bowie' ? 'No urgent bonus shifts in Bowie right now — check Annapolis or Largo.' : `No ${filter === 'Urgent' ? 'urgent bonus ' : ''}shifts match ${city === 'All locations' ? 'these filters' : `your search in ${city}`}. Try nearby communities or reset your filters.`}</p><Button onClick={resetShiftFilters}>Reset Filters <Icon name="arrow" /></Button></section>}
            </>}
          </>}
          {tab === 'EVV' && <div className="space-y-5">
            <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.15em] text-[#826214]">{p.name} · {role === 'cna' ? 'CNA' : 'RN'}</p><h1 className="font-serif text-2xl font-medium">{visit.end ? 'A visit well cared for.' : 'Your shift, in focus.'}</h1></div>
            {live && assigned && activeLog?.started_at && !activeLog.ended_at && <ShiftOvertime key={assigned.id} shiftId={assigned.id} postedEnd={assigned.ends_at} now={now} />}
            {live && activeLog?.auto_clocked_out && <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><p className="font-semibold">System clock-out · {assigned?.status==='approved'?'Reviewed':'Pending supervisor review'}</p><p>The system recorded the scheduled or approved overtime end as the clock-out time. It did not record a signature or verify departure. Report missed time, interrupted breaks, or any additional work to your supervisor for correction.</p></section>}
            <ol aria-label="Visit progress" className="flex items-center justify-between gap-2 text-xs">{['Check in', 'Document', 'Sign off'].map((s, i) => <li key={s} className={`flex items-center gap-1.5 ${i <= (visit.end ? 2 : visit.start ? 1 : 0) ? 'font-semibold text-navy' : 'text-slate-600'}`}><span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${i <= (visit.end ? 2 : visit.start ? 1 : 0) ? 'bg-navy text-white' : 'bg-slate-200'}`}>{i + 1}</span>{s}</li>)}</ol>
            {live && !assigned ? <FamilyCard title="No confirmed shift to clock into"><p className="mb-4 text-sm text-slate-600">Select an eligible shift before recording a visit.</p><Button onClick={() => navigate('Shifts')}>View Available Shifts</Button></FamilyCard> : !visit.start && live ? <><FamilyCard title="Verify location & clock in"><p className="mb-4 text-sm leading-6 text-slate-600">Clock-in opens 15 minutes before the scheduled start and requires precise location inside the configured geofence.</p>{gpsError&&<div role="alert" className="mb-4 space-y-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800"><p>{/orellis_v2_start_evv|schema cache/i.test(gpsError)?'Verified clock-in is not ready for this account. Contact Orellis support before this visit begins.':gpsError}</p></div>}<Button disabled={gpsBusy} onClick={startLiveVisit}>{gpsBusy?'Checking location…':'Verify GPS & clock in'}<Icon name="EVV" /></Button></FamilyCard><LiveVisitMap browserPosition={gpsPosition} serviceLocation={serviceLocation} accuracy={gpsPosition?.accuracy} verified={false}/></> : !visit.start ? <Geofence role={role} override={visit.gps?.method === 'override'} onStart={() => { if (!visit.gps) { setModal('GPS Permission & Geofence Check'); return; } const at = Date.now(); setNow(at); updateVisit({ start: at }); if (!live) toast('Shift clock-in saved', 'Demo EVV started · Saved on this device, not sent to dispatch.'); }} /> : <>
              <section className="rounded-2xl bg-navy p-5 text-white">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#e5c876]">{visit.end ? 'Visit complete' : 'Live shift timer'}</p><Badge>{visit.end ? 'Saved' : breakRunning ? 'On meal break' : 'Active shift'}</Badge></div>
                {role === 'cna' && <div className="mt-4"><Badge kind="gold">{live ? activeLog?.location_verified ? 'Visit documentation · Verified arrival' : 'Visit documentation · Location not verified' : 'Private-Pay EVV (Orellis Verified)'}</Badge><button aria-expanded={payerInfo} aria-controls="payer-guidance" onClick={() => setPayerInfo(!payerInfo)} className={`mt-2 min-h-12 w-full rounded-xl border border-[#52647a] px-3 text-left text-sm text-white ${focus}`}>ⓘ Medicaid Waiver dual clock-in guidance {payerInfo ? '−' : '+'}</button>{payerInfo && <p id="payer-guidance" className="mt-3 rounded-xl bg-white p-3 text-sm leading-6 text-navy">Medicaid Waiver Clients: Log Dual Clock-In via LTSSMaryland App<span className="mt-2 block text-sm text-slate-600">{live?'Use the authorized LTSSMaryland workflow separately when required by the payer. Orellis records this agency EVV visit but does not submit to LTSSMaryland.':'Use the authorized LTSSMaryland workflow separately. This private-pay demo does not connect to or submit Medicaid EVV.'}</span></p>}</div>}
                <p className="my-4 text-center font-serif text-4xl tabular-nums tracking-wide">{timer}</p><h2 className="text-center text-sm">{p.client}</h2><p className="mt-3 text-center text-xs text-[#b4e3c3]">{live ? activeLog?.location_verified ? 'Server-verified shift window and service geofence' : 'Arrival recorded · location not verified' : `Geofence Verified — ${role === 'cna' ? 'Bowie' : 'Annapolis'}, MD · Demo`}</p>
                {role === 'rn' && <div className="mt-4 rounded-xl border border-[#52647a] bg-[#173451] p-4"><p className="text-sm font-semibold">30-Minute Unpaid Meal Break</p><div className="my-3 flex items-end justify-between"><p className="font-serif text-2xl tabular-nums">{elapsedLabel(breakMs)}</p><span className="text-xs text-slate-300">Target 30:00</span></div><p className="mb-3 text-sm leading-6 text-slate-300">{breakRunning ? `Break started ${new Date(visit.mealStartedAt!).toLocaleTimeString()} · Actual time deducted live.` : visit.mealEndedAt ? `Ended ${new Date(visit.mealEndedAt).toLocaleTimeString()}. ${breakMs < 1800000 ? 'Under 30 minutes — supervisor review needed.' : 'Recorded for supervisor review.'}` : visit.meal ? 'Full 30-minute break recorded manually.' : 'Shift timer continues while the meal timer runs.'}</p>{!visit.end && <Button disabled={Boolean(visit.mealEndedAt) || visit.meal && !visit.mealStartedAt} onClick={() => { const at = Date.now(); setNow(at); updateVisit(breakRunning ? { mealEndedAt: at } : { meal: true, mealStartedAt: at, mealEndedAt: 0 }); }}>{breakRunning ? 'End Meal Break' : visit.mealEndedAt ? 'Meal Break Recorded' : 'Start Meal Break'}<Icon name="EVV" /></Button>}</div>}
              </section>
              {live && <LiveVisitMap browserPosition={recordedPosition||gpsPosition} serviceLocation={serviceLocation} accuracy={(visit.end?activeLog?.clock_out_accuracy_m:activeLog?.clock_in_accuracy_m)??gpsPosition?.accuracy} verified={Boolean(visit.end?activeLog?.clock_out_location_verified:activeLog?.location_verified)}/>}
              <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm"><div className="flex justify-between gap-2"><span>Clock-in</span><strong>{new Date(visit.start).toLocaleTimeString()}</strong></div>{visit.end > 0 && <div className="mt-3 flex justify-between gap-2"><span>Clock-out</span><strong>{new Date(visit.end).toLocaleTimeString()}</strong></div>}<div className="mt-3 flex justify-between border-t border-slate-100 pt-3"><span>Paid hours</span><strong>{paidHours.toFixed(4)} hrs</strong></div><div className="mt-3 flex justify-between"><span>Payroll estimate</span><strong>${visitPay.toFixed(2)}</strong></div><p className="mt-2 text-sm leading-6 text-slate-600">{role === 'rn' && visit.meal ? `${(breakMs / 60000).toFixed(2)} unpaid meal minutes deducted. ` : ''}Actual paid time × ${p.rate.toFixed(2)}/hr · Before deductions.</p></section>
              {!visit.end && (role === 'cna'&&privateHomeCare ? <section className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-serif text-lg font-medium">Authorized care plan</h2><span className="text-xs">{activeCareTasks.filter(task=>visit.tasks.includes(task)).length}/{activeCareTasks.length}</span></div><p className="mb-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{live ? assignedRecipient?.care_plan.summary||'The agency has not published care plan instructions for this client.' : 'COMAR 10.07.05 demo · Complete all six authorized tasks and a note before sign-off.'}</p>{activeCareTasks.length>0?<><div role="progressbar" aria-label="Care plan completion" aria-valuenow={activeCareTasks.filter(task=>visit.tasks.includes(task)).length} aria-valuemin={0} aria-valuemax={activeCareTasks.length} className="mb-4 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-gold transition-[width] motion-reduce:transition-none" style={{ width: `${activeCareTasks.filter(task=>visit.tasks.includes(task)).length/activeCareTasks.length*100}%` }} /></div>
                {activeCareTasks.map(t => <label key={t} className="flex min-h-14 items-center gap-3 border-t border-slate-100 text-sm"><input type="checkbox" checked={visit.tasks.includes(t)} onChange={() => updateVisit({ tasks: visit.tasks.includes(t) ? visit.tasks.filter(x => x !== t) : [...visit.tasks, t] })} className="h-5 w-5 shrink-0 accent-navy" />{t}</label>)}</>:<p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">No active care plan is assigned to this client. Contact the supervising RN or administrator before documenting care or signing the visit.</p>}
                <div className="my-4 rounded-xl border border-slate-200 bg-slate-50 p-3"><Button secondary onClick={() => setModal('Vital Signs Quick Entry')}>{visit.vitals ? 'Review / update vital signs' : 'Enter Vital Signs'}<Icon name="plus" /></Button>{visit.vitals && <><p className="mt-3 text-sm">BP {visit.vitals.systolic}/{visit.vitals.diastolic} · Pulse {visit.vitals.pulse}<br />Temp {visit.vitals.temp}°F · SpO₂ {visit.vitals.spo2}% · Pain {visit.vitals.pain}/10</p><p className="mt-2 text-sm text-slate-600">Recorded {new Date(visit.vitals.at).toLocaleTimeString()}</p>{flaggedVitals(visit.vitals).length > 0 && <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[#B91C1C]"><p className="text-sm font-semibold">{flaggedVitals(visit.vitals).map(f => f.label).join(', ')} outside {live?'review':'demo'} range</p>{live?<p className="mt-2 text-sm leading-6">Supervisor review is required. Follow the agency escalation protocol now; this screen does not automatically contact a clinician.</p>:<><button className={`mt-2 min-h-12 w-full text-left text-sm font-semibold underline ${focus}`} onClick={() => { const at = new Date().toISOString(); updateVisit({ vitals: { ...visit.vitals!, alertedAt: at } }); setNotice(`Demo alert for Grace Adeyemi saved at ${new Date(at).toLocaleTimeString()}. No RN was contacted.`); }}>{visit.vitals.alertedAt ? 'Repeat demo alert to Grace Adeyemi' : 'Alert Supervising RN Grace Adeyemi'}</button>{visit.vitals.alertedAt && <p className="mt-2 text-sm leading-6">Demo alert logged {new Date(visit.vitals.alertedAt).toLocaleTimeString()} · No RN contacted</p>}</>}</div>}</>}</div>
                <label className="mt-4 grid gap-2 text-sm font-semibold">Caregiver progress note (required)<textarea value={visit.note} onChange={e => updateVisit({ note: e.target.value })} rows={4} className={field} placeholder={live ? 'Document care provided and relevant observations…' : 'Use fictional demo notes only…'} /></label>
              </section> : <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="mb-3 font-serif text-lg font-medium">{live?`${assigned?.care_setting==='HOSPITAL'?'Hospital':assigned?.care_setting==='GROUP_HOME'?'Group-home':'Facility'} timecard`:'Facility timecard'}</h2><p className="mb-4 text-sm text-slate-600">{live?`${assigned?.unit||'Assigned unit'} · ${assignedFacility?.city||assigned?.city||'Service location'}`:'Sub-Acute Rehab Wing · Annapolis'}</p>{!visit.mealStartedAt && <label className="flex min-h-12 items-center justify-between gap-3 text-sm"><span>Record full 30-minute break manually</span><input type="checkbox" checked={visit.meal} onChange={e => updateVisit({ meal: e.target.checked })} className="h-6 w-6 shrink-0 accent-navy" /></label>}<p className="mt-2 text-sm leading-6 text-slate-600">Use either the meal timer or the manual full-break record, never both. A charge nurse or authorized site supervisor signs before submission.</p></section>)}
              {visit.end ? (live && activeLog?.auto_clocked_out ? null : <section role="status" className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800"><Icon name="check" className="!h-8 !w-8" /><h2 className="font-serif text-xl font-medium">{live ? 'Visit record submitted' : 'Verified visit submitted · Demo'}</h2><p className="text-sm">{paidHours.toFixed(4)} hours · ${visitPay.toFixed(2)} estimated gross</p><p className="text-sm">Signed by {visit.signature}</p>{visit.signatureImage && <img src={visit.signatureImage} alt={`Signature from ${visit.signature}`} className="h-20 w-full rounded-lg bg-white object-contain" onError={e => { e.currentTarget.removeAttribute('src'); e.currentTarget.alt = 'Signature image unavailable; signer recorded above.'; }} />}<p className="text-sm leading-6">{live ? activeLog?.clock_out_location_verified?'Visit saved with verified service-geofence clock-in and clock-out. Payroll processing is not connected.':'Visit completed without a staff-verified clock-out location; supervisor review is required.':'Synced to your local payroll preview. No real payroll system was contacted.'}</p>{role === 'cna' && visit.vitals && <Button secondary onClick={() => setModal('Vital Signs Quick Entry')}>View recorded vital signs</Button>}<Button secondary onClick={() => navigate('Profile')}>View updated pay summary</Button>{!live && <Button secondary onClick={() => { setModal('New demo visit'); }}>Start another demo visit</Button>}</section>) : <><Button disabled={!canSign} onClick={() => {setGpsError('');setModal('Verify & sign visit');}}>{role === 'cna' ? 'Verify location, review & sign' : 'Verify location & charge nurse sign-off'}<Icon name="arrow" /></Button>{!canSign && <p className="text-sm leading-6 text-slate-600">{role === 'rn' ? 'End your meal break before requesting charge nurse sign-off.' : activeCareTasks.length?'Complete every assigned care-plan task and add a progress note to continue.':'An administrator or supervising RN must publish the client care plan before sign-off.'}</p>}</>}
            </>}
            {live && activeLog?.ended_at && <ReportEvvTime key={activeLog.shift_id} shiftId={activeLog.shift_id} />}
            {!live && role === 'rn' && <Button secondary onClick={() => { setPacketError(''); setModal('Compliance packet'); }}>Show Facility Check-In Packet <Icon name="Credentials" /></Button>}
            <p className="flex items-start gap-2 text-sm leading-6 text-slate-600"><Icon name="Credentials" className="!h-4 !w-4" />{live ? 'Clock-in time and geofence are securely validated. Care documentation is saved to the shared visit record; clinical escalation and payroll approval remain separate supervised workflows.' : 'Local demo only. GPS, clinical verification, and payroll syncing are simulated. Do not enter real health information.'}</p>
          </div>}
          {tab === 'Credentials' && (live ? <LiveCredentialVault onUpload={kind => setModal(`Renew: ${kind}`)} /> : <><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#826214]">Ready for every opportunity</p><h1 className="mb-5 mt-2 font-serif text-3xl">Your credential vault.</h1><div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800"><Icon name="Credentials" className="mb-3 !h-7 !w-7" /><h2 className="text-base font-semibold">100% compliant. Cleared for dispatch.</h2><p className="mt-2 text-sm leading-6">COMAR 10.07.03 & 10.07.05 · Demo readiness, not live source verification.</p></div><div className="space-y-3">{credentialNames.map((name, i) => <section className="rounded-2xl border border-slate-200 bg-white p-4" key={name}><div className="flex items-start gap-3"><span className="rounded-xl bg-slate-100 p-2.5"><Icon name="file" /></span><div className="min-w-0 flex-1"><h2 className="text-sm font-semibold leading-6">{i === 0 ? p.credential : name}</h2><p className="mb-2 mt-1 text-sm text-slate-600">{store.renewals[name] ? `Renewal selected: ${store.renewals[name]}` : i === 0 ? 'Primary-source verified · Demo' : 'Document on file · Demo'}</p><Badge kind={store.renewals[name] ? 'amber' : i === 2 ? 'amber' : 'green'}>{store.renewals[name] ? 'Pending review' : i === 2 ? 'Expiring in 28 days' : 'Active'}</Badge></div></div><button className={`mt-2 min-h-11 w-full text-right text-sm font-semibold underline decoration-gold underline-offset-4 ${focus}`} onClick={() => setModal(`Renew: ${name}`)}>Upload renewal</button></section>)}</div><div className="mt-5"><Button onClick={() => setModal('Compliance packet')}>Share Facility Compliance Packet <Icon name="arrow" /></Button></div></>)}
          {tab === 'Profile' && <>
            <ProfileSettings onVerification={() => navigate('Credentials')} />
            <section className="mt-5 space-y-4 rounded-[20px] border border-slate-200 bg-white p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-serif text-base font-semibold">Your agency membership</h2><Icon name="Credentials" className="text-[#795b0c]" /></div><div className="flex flex-wrap items-center gap-2"><Badge kind={live && !cloud.profile?.w2_verified ? 'amber' : 'gold'}>{live ? cloud.profile?.w2_verified ? 'Employment classification reviewed' : 'Employment review pending' : 'Employment review · Demo'}</Badge></div><p className="text-sm leading-6 text-slate-600">Account ID <span className="font-serif font-medium">{p.id}</span><br />Employment review is separate from W-2 issuance and professional-license verification.</p></section>
            <StaffTaxDocuments/>
            <StaffEarningsPanel entries={staffFinancialEntries} staffName={p.name} demo={!live}/>
            <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-serif text-xl">Make space for what matters.</h2><p className="mb-4 mt-2 text-sm text-slate-600">Your weekly availability · {live ? 'Session-only preference' : 'Saved in this browser'}</p><div className="grid grid-cols-4 items-center gap-1 text-center text-xs"><span /><span>Day</span><span>Evening</span><span>Night</span>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="contents"><span className="text-left text-sm">{d}</span>{['Day', 'Evening', 'Night'].map(t => { const key = `${d}-${t}`; const on = store.availability.includes(key); return <button key={key} aria-label={`${d} ${t}`} aria-pressed={on} className={`m-0.5 flex min-h-11 items-center justify-center rounded-lg ${focus} ${on ? 'bg-navy text-[#e5c876]' : 'bg-slate-100 text-slate-600'}`} onClick={() => setStore(s => ({ ...s, availability: on ? s.availability.filter(x => x !== key) : [...s.availability, key] }))}>{on ? <Icon name="check" className="!h-4 !w-4" /> : '—'}</button>; })}</div>)}</div></section>
            <div className="mt-5"><Button onClick={() => setModal('Bowie dispatch')}><Icon name="phone" />24/7 On-Call Coordinator / SOS</Button></div><button onClick={() => { void exit(); }} className={`mt-3 min-h-12 w-full text-sm font-semibold ${focus}`}>Switch account →</button>
          </>}
          {live && tab === 'Profile' && <div className="mt-5"><LiveCareMessages /></div>}
          {live && tab === 'Credentials' && <div className="mt-5"><ProviderVerification /></div>}
          {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
          <p className="mt-6 text-center text-sm leading-6 text-slate-600">Better Care. Stronger Workforce.<br />Healthier Communities.</p>
        </div>
        <nav aria-label="Primary navigation" className="relative z-40 grid shrink-0 grid-cols-5 border-t border-slate-200 bg-white px-2 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">{(['Home', 'Shifts', 'EVV', 'Credentials', 'Profile'] as Tab[]).map(t => <button key={t} aria-label={t === 'EVV' ? 'EVV / Clock-In' : t} aria-current={tab === t ? 'page' : undefined} onClick={() => navigate(t)} className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-xs ${focus} ${tab === t ? 'font-semibold text-navy' : 'text-slate-600'}`}>{tab === t && <span className="absolute -top-2 h-0.5 w-7 rounded-full bg-gold" />}<span className={tab === t ? 'rounded-lg bg-[#f6f0df] px-3 py-1 text-navy' : 'px-3 py-1'}>{t === 'Profile' ? <Avatar name={p.name} size="nav" /> : <Icon name={t} />}</span>{t === 'EVV' ? 'Clock-In' : t}</button>)}</nav>
      </>}
      {modal && <Sheet fullHeight={modal === 'Preview Demo Accounts' || modal === 'Administrator sign-in'} title={modal.startsWith('Renew:') ? 'Keep your credentials current.' : modal === 'Bowie dispatch' ? '24/7 Urgent Support' : modal==='Schedule day'?friendlyDate(new Date(`${scheduleDate}T12:00:00`)):modal} close={() => setModal('')}>
        {modal==='Schedule day'&&<div className="space-y-4">{scheduleDayShifts.length?<>{scheduleDayShifts.map(shift=>{const disrupted=shift.calledOut||shift.noShow,completed=['completed','approved'].includes(shift.status||'');return <article key={shift.id} className={`space-y-3 rounded-2xl border bg-white p-4 ${disrupted?'border-red-200':completed?'border-emerald-200':'border-slate-200'}`}><div className="flex items-center justify-between gap-2"><Badge kind={disrupted?'red':completed?'green':'gold'}>{shift.type}</Badge><span className={`text-xs font-semibold ${disrupted?'text-red-700':completed?'text-emerald-700':'text-[#795b0c]'}`}>{shift.noShow?'No-show':shift.calledOut?'Called out':completed?'Completed':'Confirmed'}</span></div><div><h3 className="font-serif text-xl font-semibold">{shift.name}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{shift.city}, MD<br/>{shift.time}</p></div><div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm"><span><span className="block text-xs text-slate-500">Rate</span><strong>${shift.rate.toFixed(2)}/hr</strong></span><span><span className="block text-xs text-slate-500">Role</span><strong>{shift.role.toUpperCase()}</strong></span></div><p className="text-sm leading-6 text-slate-600">Required: {shift.required}</p>{disrupted?<p className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-900">This shift remains in your schedule history and cannot be reclaimed from this screen.</p>:<Button secondary onClick={()=>{setSelected(shift.id);setModal('Confirmed shift');}}>Open shift actions <Icon name="arrow"/></Button>}</article>;})}</>:<div className="py-6 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f8f1dd] text-[#826214]"><Icon name="Shifts" className="!h-7 !w-7"/></span><h3 className="mt-4 font-serif text-xl font-semibold">No schedule for you on this day.</h3><p className="mt-2 text-sm leading-6 text-slate-600">There are no confirmed assignments on this date. Check available shifts if you would like to work.</p><Button onClick={()=>{setModal('');setSchedule(false);}}>Explore available shifts <Icon name="arrow"/></Button></div>}</div>}
        {modal === 'Confirmed shift' && live && selectedShift && !selectedShift.floating && <div className="mb-5"><Button onClick={() => { try { cloud.selectShift(String(selected)); setTab('EVV'); setModal(''); } catch (e) { setModal('');toast('Cannot switch visit', cloudError(e)); } }}>Open Assigned Shift / Clock-In <Icon name="EVV" /></Button></div>}
        {modal === 'GPS Permission & Geofence Check' && <GpsPermissionCheck key={role} role={role} pending={visit.gpsOverride} onRequestOverride={reason => { updateVisit({ gpsOverride: { requestedAt: new Date().toISOString(), reason, status: 'Pending supervisor review' } }); setModal(''); }} onVerified={gps => { updateVisit({ gps, ...(gps.method === 'override' ? { gpsOverride: { requestedAt: visit.gpsOverride?.requestedAt || new Date().toISOString(), reason: visit.gpsOverride?.reason || 'Demo indoor signal loss', status: 'Approved in demo' } as GpsOverride } : {}) }); setModal(''); }} />}
        {modal === 'Vital Signs Quick Entry' && <VitalsDrawer visit={visit} live={live} recipientName={p.client||'Care recipient'} onSave={(vitals, alert) => { const saved = { ...vitals, ...(alert ? { alertedAt: new Date().toISOString() } : {}) },markVitalsTask=activeCareTasks.includes('Vital Signs Log')&&!visit.tasks.includes('Vital Signs Log'); updateVisit({ vitals: saved, tasks: markVitalsTask?[...visit.tasks,'Vital Signs Log']:visit.tasks }); setModal(''); setNotice(live ? alert ? 'Vitals recorded and flagged for supervisor review. Follow your agency escalation protocol now.' : 'Vitals recorded. Save status appears in the connection panel.' : alert ? 'Vitals saved and demo alert logged for Grace Adeyemi. No RN was contacted.' : 'Vital signs saved locally. Vital Signs Log marked complete.'); }} />}
        {(modal === 'Claim shift' || modal === 'Confirmed shift') && selectedShift && <div className="space-y-4"><Badge kind="gold">{selectedShift.type} · {selectedShift.role.toUpperCase()}</Badge><h3 className="font-serif text-2xl">{selectedShift.name}</h3><p className="text-sm text-slate-600">{selectedShift.city}, MD · {selectedShift.day}<br />{selectedShift.time}</p><p className="text-2xl font-semibold">${selectedShift.rate.toFixed(2)}<span className="text-sm text-slate-600"> / hour</span></p><p className="text-sm text-slate-600">Required: {selectedShift.required}</p>{selectedShift.role !== role ? <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">This shift requires a {selectedShift.role.toUpperCase()} profile.</p> : store.claims.includes(selected) ? <><Badge>{selectedShift.floating?'Confirmed floating support assignment':live ? 'Confirmed in your schedule' : 'Confirmed in your demo schedule'}</Badge>{live&&<section className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]"><Icon name="pin" className="!h-4 !w-4"/>Shift location</p><address className="mt-2 not-italic text-sm font-semibold leading-6">{selectedFullAddress||'Full service address is not available. Contact Orellis dispatch before traveling.'}</address></section>}{selectedShift.floating&&<p className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-950">You are the optional floating staff member for this confirmed shift. The primary assignee owns EVV clock-in and call-out reporting; contact the agency for assignment changes.</p>}<Button secondary onClick={() => { setSchedule(true); setFilter('All'); setModal(''); navigate('Shifts'); }}>View confirmed schedule</Button>{!selectedShift.floating&&<button className={`min-h-12 w-full text-sm font-semibold text-red-700 ${focus}`} onClick={()=>{setCalloutError('');setLateCalloutAcknowledged(false);setModal('Staff call-out');}}>Report call-out</button>}</> : <><p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Please provide at least 2 hours’ notice for cancellations. {live ? 'Availability and role eligibility are checked before confirmation.' : 'Demo confirmation does not book a real shift.'}</p><Button onClick={() => { void changeClaim(selected); }}>Confirm Shift <Icon name="check" /></Button></>}</div>}
        {modal==='Staff call-out'&&selectedShift&&<form className="space-y-5" onSubmit={reportStaffCallout}><div className="rounded-xl border border-[#dfc77d] bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">Two-hour call-out policy</p><h3 className="mt-2 font-serif text-xl font-semibold">{selectedShift.name}</h3><p className="mt-2 text-sm leading-6 text-slate-700">{selectedShift.day} · {selectedShift.time}<br/>{calloutNoticeMinutes>=60?`${Math.floor(calloutNoticeMinutes/60)}h ${calloutNoticeMinutes%60}m`:`${calloutNoticeMinutes} minutes`} before scheduled start</p></div><p className={`rounded-xl p-4 text-sm leading-6 ${lateCallout?'border border-red-200 bg-red-50 text-red-900':'border border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{lateCallout?'This is inside the required two-hour notice window. You can still report the call-out, but it will be marked late and sent for supervisor review.':'This call-out is within the established notice policy.'}</p><label className="grid gap-2 text-sm font-semibold">Reason<select className={field} value={calloutReason} onChange={event=>setCalloutReason(event.target.value)}><option value="SICK_MEDICAL">Sick / medical</option><option value="EMERGENCY">Emergency</option><option value="SCHEDULE_CONFLICT">Schedule conflict</option></select></label>{lateCallout&&<label className="flex items-start gap-3 rounded-xl border border-red-200 p-4 text-sm leading-6"><input required type="checkbox" checked={lateCalloutAcknowledged} onChange={event=>setLateCalloutAcknowledged(event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-navy"/><span>I understand this call-out is inside the required two-hour notice window and will be reviewed by a supervisor.</span></label>}<p className="text-sm leading-6 text-slate-600">For an assigned caregiver or RN, submitting immediately releases the shift to dispatch and the live coverage feed. It does not contact emergency services.</p>{calloutError&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-900">{calloutError}</p>}<Button type="submit" disabled={calloutBusy||lateCallout&&!lateCalloutAcknowledged}>{calloutBusy?'Reporting call-out…':'Confirm call-out & notify dispatch'}</Button><Button secondary type="button" disabled={calloutBusy} onClick={()=>setModal('Confirmed shift')}>Keep my assignment</Button></form>}
        {modal === 'Verify & sign visit' && <><div className="mb-5 space-y-2 rounded-xl bg-slate-50 p-4 text-sm"><p className="font-semibold">{p.client}</p><p>{paidHours.toFixed(4)} paid hours · ${visitPay.toFixed(2)} estimated pay</p><p className="text-slate-600">{role === 'cna'&&privateHomeCare ? `${activeCareTasks.filter(task=>visit.tasks.includes(task)).length}/${activeCareTasks.length} care-plan tasks complete` : visit.meal ? `${(breakMs / 60000).toFixed(2)} unpaid meal minutes deducted` : 'No unpaid meal break recorded'}</p>{role === 'cna'&&privateHomeCare && <p className="whitespace-pre-wrap break-words text-slate-600">{visit.note}</p>}</div>{live&&<p className="mb-5 rounded-xl border border-[#ddcd9b] bg-[#fcf9ef] p-4 text-sm leading-6">Submitting requests a fresh precise device location. Clock-out succeeds only inside the same authorized service geofence used for clock-in.</p>}{gpsError&&<p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-900">{gpsError}</p>}<Signature role={role} defaultName={!live && role === 'cna' ? 'Eleanor Vance' : ''} submitLabel={live?'Verify location, sign & clock out':undefined} onError={detail=>{setModal('');toast('Visit not submitted',detail);}} onSave={async (signature, signatureImage) => { if (!canSign) return; const end = Date.now(); const updated = { ...visit, signature, signatureImage, end }; if(live){try{if(!navigator.geolocation)throw new Error('This browser does not provide location services.');const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:15000,maximumAge:0}));setGpsPosition({lat:position.coords.latitude,lng:position.coords.longitude,accuracy:position.coords.accuracy});await cloud.finishVisit(updated as unknown as Parameters<typeof cloud.finishVisit>[0],position.coords.latitude,position.coords.longitude,position.coords.accuracy);}catch(error){const code=typeof error==='object'&&error!==null&&'code' in error?Number(error.code):0;const detail=code?code===1?'Location permission is required to clock out. Enable precise location and retry.':'A precise location fix was unavailable. Stay at the service location, move near a window, and retry.':cloudError(error);setGpsError(detail);throw new Error(detail);}}else{setStore({...store,visit:updated});saveClinician(role,{...store,visit:updated});}setNow(end);setModal('');scroll.current?.scrollTo({top:0});}} /></>}
        {modal === 'Responsible party profile'&&<div className="space-y-5"><div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-[#fcf9ef] p-4"><Avatar name={responsibleName} src={live?responsibleParty?.avatar_url||'':'/images/demo-eleanor.png'} size="lg"/><div className="min-w-0"><Badge kind="gold">Responsible family member</Badge><h3 className="mt-3 break-words font-serif text-2xl font-semibold">{responsibleName}</h3><p className="mt-1 text-sm text-slate-600">{live?responsibleParty?.city||'Location not provided':'Bowie, MD'}</p></div></div><section className="rounded-xl border border-slate-200 p-4"><h3 className="font-serif text-lg font-semibold">Family profile</h3><p className="mt-3 text-sm leading-7 text-slate-600">{live?responsibleParty?.title_badge||'Responsible party for the assigned care recipient':'Responsible party for Arthur Vance · Fictional demo profile'}</p>{(responsibleParty?.bio||!live)&&<p className="mt-3 whitespace-pre-wrap break-words border-t border-slate-100 pt-3 text-sm leading-7 text-slate-600">{responsibleParty?.bio||'Helps coordinate Arthur’s schedule and communicates with the care team.'}</p>}</section><section className="rounded-xl border border-[#dccb97] bg-[#fcf8ec] p-4"><h3 className="font-serif text-lg font-semibold">Contact responsible party</h3><p className="mt-2 text-sm leading-6 text-slate-600">Use these details for care coordination or an urgent concern involving the assigned care recipient.</p><div className="mt-4 grid gap-3">{responsiblePhone&&<a href={`tel:${responsiblePhone}`} className={`flex min-h-12 items-center gap-3 rounded-xl bg-navy px-4 text-sm font-semibold text-white ${focus}`}><Icon name="phone"/><span className="break-all">{live?responsibleParty?.phone:'(301) 555-0148 · Demo'}</span></a>}{responsibleEmail&&<a href={`mailto:${encodeURIComponent(responsibleEmail)}`} className={`flex min-h-12 items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}><Icon name="mail"/><span className="min-w-0 break-all">{responsibleEmail}{!live?' · Demo':''}</span></a>}{!responsiblePhone&&!responsibleEmail&&<p className="rounded-lg bg-white p-3 text-sm leading-6 text-slate-600">No responsible-party contact details are available. Use agency support for assistance.</p>}</div><p className="mt-4 text-sm font-semibold leading-6 text-red-800">For a medical emergency, call 911. This app does not automatically contact the responsible party or emergency services.</p></section><p className="flex items-start gap-2 text-sm leading-6 text-slate-600"><Icon name="lock" className="mt-0.5 !h-4 !w-4"/>Contact details are shown only for the responsible party linked to this assigned care recipient. Security settings and unrelated family records remain hidden.</p></div>}
        {modal === 'Facility manager profile'&&assignedFacility&&<div className="space-y-5"><div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-[#fcf9ef] p-4"><Avatar name={assignedManagerName} src={assignedManager?.avatar_url||''} size="lg"/><div className="min-w-0"><Badge kind="gold">Facility account manager</Badge><h3 className="mt-3 break-words font-serif text-2xl font-semibold">{assignedManagerName}</h3><p className="mt-1 text-sm text-slate-600">{assignedManagerTitle}{assignedManager?.city?` · ${assignedManager.city}`:''}</p></div></div><section className="rounded-xl border border-slate-200 p-4"><h3 className="font-serif text-lg font-semibold">{assignedFacility.facility_name}</h3><p className="mt-3 text-sm leading-7 text-slate-600">{assignedFacility.facility_type} · Manager for this assigned facility shift</p>{assignedManager?.bio&&<p className="mt-3 whitespace-pre-wrap break-words border-t border-slate-100 pt-3 text-sm leading-7 text-slate-600">{assignedManager.bio}</p>}</section><section className="rounded-xl border border-[#dccb97] bg-[#fcf8ec] p-4"><h3 className="font-serif text-lg font-semibold">Contact facility manager</h3><p className="mt-2 text-sm leading-6 text-slate-600">Use these details for shift coordination at the assigned facility.</p><div className="mt-4 grid gap-3">{assignedManagerPhone&&<a href={`tel:${assignedManagerPhone}`} className={`flex min-h-12 items-center gap-3 rounded-xl bg-navy px-4 text-sm font-semibold text-white ${focus}`}><Icon name="phone"/><span className="break-all">{assignedManager?.phone}</span></a>}{assignedManagerEmail&&<a href={`mailto:${encodeURIComponent(assignedManagerEmail)}`} className={`flex min-h-12 items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold ${focus}`}><Icon name="mail"/><span className="min-w-0 break-all">{assignedManagerEmail}</span></a>}{!assignedManagerPhone&&!assignedManagerEmail&&<p className="rounded-lg bg-white p-3 text-sm leading-6 text-slate-600">No direct manager contact details are available. Use agency support for assistance.</p>}</div><p className="mt-4 text-sm font-semibold leading-6 text-red-800">For a medical emergency, call 911. This app does not automatically contact the facility manager or emergency services.</p></section><p className="flex items-start gap-2 text-sm leading-6 text-slate-600"><Icon name="lock" className="mt-0.5 !h-4 !w-4"/>Manager details are shown only for the facility on your current confirmed assignment. Unrelated facility accounts remain hidden.</p></div>}
        {modal === 'New demo visit' && <div className="space-y-4"><p className="text-sm leading-6 text-slate-600">This replaces the current local visit, including its note, vitals, meal record, and signature. The completed visit is not archived; its hours will no longer appear in the weekly preview.</p><Button onClick={() => { setStore(s => ({ ...s, visit: { ...empty.visit, tasks: [] } })); setModal(''); scroll.current?.scrollTo({ top: 0 }); }}>Reset & begin a new demo</Button><Button secondary onClick={() => setModal('')}>Keep completed visit</Button></div>}
        {modal.startsWith('Renew:') && <CredentialUpload key={modal} kind={modal.replace('Renew: ', '')} onDemo={name => { setStore(s => ({ ...s, renewals: { ...s.renewals, [modal.replace('Renew: ', '')]: name } })); setNotice('Demo filename saved; no file uploaded.'); }} close={() => setModal('')} />}
        {modal === 'Compliance packet' && <div className="space-y-4">
          <div className="rounded-2xl bg-navy p-5 text-center text-white"><p className="mb-4 text-xs font-semibold uppercase tracking-[.15em] text-[#e5c876]">Facility reception · Demo badge</p><CheckInQR value={`ORELLIS DEMO | ${p.id} | ${p.name} | ${p.role} | COMAR 10.07.03 | NOT LIVE VERIFIED`} /><p className="mt-4 text-base font-semibold">{p.name} · {role === 'cna' ? 'CNA' : 'RN'}</p><p className="mt-1 text-sm text-slate-300">{p.id} · W-2 employee preview</p></div>
          <p className="text-sm leading-6 text-slate-600">Scan to read a demo identity payload. This QR does not verify credentials, authorize access, or transmit employee records.</p>
          <h3 className="font-serif text-lg font-medium">COMAR 10.07.03 compliance packet</h3>
          {auditRecords(role).map((r, i) => <div key={r.label} className="border-b border-slate-100 py-3 text-sm"><div className="mb-2 flex items-start justify-between gap-2"><p className="font-semibold">{r.label}</p><Badge kind={store.renewals[credentialNames[i]] || i === 2 ? 'amber' : 'green'}>{store.renewals[credentialNames[i]] ? 'Review' : r.status}</Badge></div><p>{r.value}</p><p className="mt-1 text-sm leading-6 text-slate-600">{r.detail}{store.renewals[credentialNames[i]] ? ' · Renewal pending review' : ''}</p></div>)}
          <p className="text-sm leading-6 text-slate-600">All license numbers and records shown are fictional samples, not active primary-source verification.</p>
          <Button disabled={packetBusy} onClick={() => { void preparePacket(); }}>{packetBusy ? 'Preparing PDF…' : 'Download sample PDF packet'}<Icon name="file" /></Button>
          {role === 'rn' && <Button secondary onClick={() => { setPacketError(''); setModal('Send PDF Packet to Unit Scheduler'); }}>Send PDF Packet to Unit Scheduler <Icon name="arrow" /></Button>}
          {packetError && <p role="alert" className="text-sm text-[#B91C1C]">{packetError}</p>}
        </div>}
        {modal === 'Send PDF Packet to Unit Scheduler' && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void preparePacket(String(new FormData(e.currentTarget).get('email'))); }}><Badge kind="gold">Demo send · David Mensah, RN</Badge><p className="text-sm leading-6 text-slate-600">Prepare David’s sample COMAR 10.07.03 packet for Chesapeake Ridge’s unit scheduler. The PDF downloads and an outbox entry is saved locally. No email or employee records are transmitted.</p><label className="grid gap-2 text-sm font-semibold">Unit scheduler email<input required name="email" type="email" defaultValue="scheduler@chesapeake-ridge.example" className={field} /></label><label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" />I understand this is a local demo, not a secure email service.</label><Button type="submit" disabled={packetBusy}>{packetBusy ? 'Preparing PDF…' : 'Prepare PDF & simulate send'}</Button>{packetError && <p role="alert" className="text-sm text-[#B91C1C]">{packetError}</p>}</form>}
        {modal === 'Packet prepared' && <div role="status" className="space-y-4"><Icon name="check" className="!h-10 !w-10 text-emerald-700" /><h3 className="font-serif text-xl">PDF prepared. Demo send recorded.</h3><p className="break-words text-sm leading-6 text-slate-600">To: {store.packetOutbox?.[store.packetOutbox.length - 1]?.to}<br />Recorded: {new Date(store.packetOutbox?.[store.packetOutbox.length - 1]?.created || Date.now()).toLocaleString()}</p><p className="text-sm leading-6 text-slate-600">The sample PDF was downloaded. No email was sent and no live credentials were shared.</p><Button onClick={() => setModal('')}>Done</Button></div>}
        {modal === 'Bowie dispatch' && <UrgentSupport key={role} audience={role} name={p.name} onComplete={(title, detail) => { setModal(''); toast(title, detail); }} />}
      </Sheet>}
    </div>
  </div>;
}
