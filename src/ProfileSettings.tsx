import { useEffect, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { supabase, useBackend, seededAccounts } from './lib/backend';
import profileSql from '../supabase/migrations/20261206000000_profiles_verification.sql?raw';
import { EmailNotificationPreferences } from './EmailNotificationPreferences';
import { credentialAttachment, credentialQueueStatus } from './lib/credential-review-queue';
import { credentialTypeLabel, credentialTypes } from './lib/credential-submission';
import { PagedRecords, RecordDisclosure } from './PagedRecords';
import { BrowserLink } from './website/PublicWebsiteLink';

const field = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:bg-slate-100';
const button = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
const card = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';
const check = 'mt-1 h-5 w-5 shrink-0 accent-navy focus-visible:ring-2 focus-visible:ring-gold';
type ProfileDetails = { id: string; full_name: string; email: string; role: string; city: string; phone: string; title_badge: string; bio: string; avatar_path: string | null; profile_revision: number };
type VerificationRequest = { id: string; staff_id: string; kind: string; credential_id: string | null; status: string; note: string; created_at: string };
type RawCredential = { id: string; staff_id: string; credential_type: string; license_number: string; expires_at: string; status: string; file_url: string | null; updated_at: string; _version: string };
type Evidence = { id: string; credential_id: string; decision: string; source_name: string; source_url: string; note: string; reviewed_at: string; jurisdiction?: string; verification_method?: string; provider_name?: string; provider_reference?: string };
const checkrCandidatePortal = 'https://candidate.checkr.com/';
const queueFilters = [{ id: 'pending', title: 'Awaiting review' }, { id: 'needs-info', title: 'Needs information' }, { id: 'records', title: 'Other records' }] as const;
function message(e: unknown) { return e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Unable to complete this request. Please retry.'; }
const label = (status: string) => ({ AWAITING_SERVICE: 'Screening service not connected', PENDING_REVIEW: 'Awaiting manual review', NEEDS_INFO: 'More information requested', MANUALLY_REVIEWED: 'Manual review completed', REJECTED: 'Not accepted', VERIFIED: 'Agency-reviewed credential' } as Record<string,string>)[status] || status;
function SetupDownload() {
  return <button className={button} onClick={() => { const url = URL.createObjectURL(new Blob([profileSql], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = 'orellis-profiles-verification.sql'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }}>Download profile & verification setup SQL</button>;
}
export async function photoBlob(file: File, zoom = 1, position = 50) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5242880 || !file.size) throw new Error('Choose a JPG, PNG, or WebP photo up to 5 MB.');
  let bitmap: ImageBitmap | null = null, url = '', timer: ReturnType<typeof setTimeout> | undefined;
  try {
    let image: ImageBitmap | HTMLImageElement;
    if (typeof createImageBitmap === 'function') { bitmap = await createImageBitmap(file); image=bitmap; }
    else { const element = new Image(); url=URL.createObjectURL(file); element.src=url; await Promise.race([element.decode(),new Promise<never>((_resolve,reject) => { timer=setTimeout(() => reject(new Error('This photo could not be decoded. Try a different JPG or PNG.')),10000); })]); image=element; }
    const width = 'naturalWidth' in image ? image.naturalWidth : image.width, height = 'naturalHeight' in image ? image.naturalHeight : image.height;
    const side = Math.min(width,height) / zoom;
    const size = Math.max(1,Math.round(Math.min(768,side)));
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
    const context = canvas.getContext('2d'); if (!context) throw new Error('Photo processing is unavailable in this browser.');
    context.fillStyle = '#ffffff'; context.fillRect(0,0,size,size);
    context.drawImage(image,(width-side)/2,(height-side)*position/100,side,side,0,0,size,size);
    return await new Promise<Blob>((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Unable to process this photo.')), 'image/jpeg',0.88));
  } finally { bitmap?.close(); if (url) URL.revokeObjectURL(url); clearTimeout(timer); }
}
function photoDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve,reject) => { const reader=new FileReader(); reader.onload=() => resolve(String(reader.result)); reader.onerror=() => reject(new Error('Unable to preview this photo.')); reader.readAsDataURL(blob); });
}
const ProfileGlyph = AppIcon;
const profileFocus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2';
const demoProfiles = {
  family: { city: 'Bowie, MD', title: 'Family / responsible party', photo: 'eleanor' },
  facility_don: { city: 'Annapolis, MD', title: 'Director of Nursing', photo: 'marcus' },
  caregiver_cna: { city: 'Bowie, MD', title: 'CNA / Home Health Aide', photo: 'amara' },
  clinician_rn: { city: 'Crofton, MD', title: 'Registered Nurse', photo: 'david' },
};
function SettingsRow({ icon, title, description, onClick, href }: { icon: string; title: string; description: string; onClick?: () => void; href?: string }) {
  const content = <><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f2f5f8] text-navy"><ProfileGlyph name={icon} /></span><span className="min-w-0 flex-1"><span className="block font-serif text-sm font-semibold">{title}</span><span className="mt-1 block text-sm leading-5 text-slate-600">{description}</span></span><ProfileGlyph name="arrow" className="!h-4 !w-4 text-slate-600" /></>;
  const style = `flex min-h-20 w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-slate-50 ${profileFocus}`;
  return href ? <a className={style} href={href}>{content}</a> : <button type="button" className={style} onClick={onClick}>{content}</button>;
}
export function ProfileSettings({ expanded = false, onVerification, roleLabel }: { expanded?: boolean; onVerification?: () => void; roleLabel?: string }) {
  const cloud = useBackend(), demo = cloud.mode === 'demo', live = cloud.mode === 'live';
  const demoRole = cloud.demoRole || 'family', demoPerson = demoProfiles[demoRole];
  const role = cloud.profile?.role || demoRole;
  const roleName = roleLabel || ({ family: 'Client & family', facility_don: 'Facility partner', caregiver_cna: 'Care professional', clinician_rn: 'Registered nurse', admin: 'Administrator' })[role];
  const fallback: ProfileDetails = { id: cloud.profile?.id || seededAccounts[demoRole].id, full_name: live ? cloud.profile?.full_name || 'Your profile' : seededAccounts[demoRole].name, email: cloud.session?.user.email || '', role, city: live ? cloud.profile?.city || '' : demoPerson.city, phone: cloud.profile?.phone || '', title_badge: live ? cloud.profile?.title_badge || '' : demoPerson.title, bio: cloud.profile?.bio || '', avatar_path: cloud.profile?.avatar_path || null, profile_revision: 0 };
  const [open, setOpen] = useState(expanded), [details, setDetails] = useState<ProfileDetails | null>(null), [baseline, setBaseline] = useState<ProfileDetails | null>(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(live), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [photo, setPhoto] = useState<File | null>(null), [preview, setPreview] = useState(''), [removePhoto, setRemovePhoto] = useState(false), [imageFailed, setImageFailed] = useState(false);
  const [zoom, setZoom] = useState(1), [position, setPosition] = useState(50), [processing, setProcessing] = useState(false);
  const [demoAvatar, setDemoAvatar] = useState<string | null>(null), [discard, setDiscard] = useState(false), [info, setInfo] = useState('');
  const fileInput = useRef<HTMLInputElement>(null), editor = useRef<HTMLFormElement>(null), editButton = useRef<HTMLButtonElement>(null), discardPrompt = useRef<HTMLDivElement>(null), generation = useRef(0);
  const saved = baseline || fallback, draft = details || fallback;
  let demoPhoto = `/images/demo-${demoPerson.photo}.png`;
  if (demo) { try { const key = seededAccounts[demoRole].name.toLowerCase().replace(/,/g,'').split(/\s+/).slice(0,2).join('-'); demoPhoto = JSON.parse(localStorage.getItem('orellis-owner-photos-v1') || '{}')[key] || demoPhoto; } catch { /* Optional demo owner photo. */ } }
  const basePhoto = demo ? demoAvatar === null ? demoPhoto : demoAvatar : cloud.profile?.avatar_url || '';
  const image = removePhoto ? '' : preview || basePhoto;
  const changed = Boolean(photo || removePhoto && Boolean(basePhoto) || details && baseline && ['full_name','phone','city','title_badge','bio'].some(k => (details[k as keyof ProfileDetails] || '') !== (baseline[k as keyof ProfileDetails] || '')));
  const complete = [saved.full_name,saved.city,saved.phone,saved.title_badge,saved.bio,basePhoto].filter(v => typeof v === 'string' && v.trim()).length;
  async function load() {
    const request = ++generation.current; setLoading(true); setError('');
    try {
      const result = await supabase.rpc('orellis_self_profile');
      if (request !== generation.current) return;
      if (result.error) throw result.error;
      setDetails(result.data); setBaseline(result.data); setPhoto(null); setRemovePhoto(false);
    } catch(e) { if (request === generation.current) setError(message(e)); }
    finally { if (request === generation.current) setLoading(false); }
  }
  useEffect(() => {
    if (live) void load(); else if (demo) { setDetails(fallback); setBaseline(fallback); setLoading(false); }
    return () => { generation.current++; };
  }, [cloud.profile?.id,cloud.demoRole,cloud.mode]);
  useEffect(() => {
    if (!photo) { setPreview(''); setProcessing(false); return; }
    let active = true; setProcessing(true);
    const timer = setTimeout(() => { void photoBlob(photo,zoom,position).then(photoDataUrl).then(url => { if (active) setPreview(url); }).catch(e => { if (active) { setError(message(e)); setPhoto(null); } }).finally(() => { if (active) setProcessing(false); }); },100);
    return () => { active = false; clearTimeout(timer); };
  }, [photo,zoom,position]);
  useEffect(() => { setImageFailed(false); }, [image]);
  useEffect(() => { if (photo) editor.current?.scrollIntoView({ block: 'start' }); }, [photo]);
  useEffect(() => { if (discard) { discardPrompt.current?.scrollIntoView({ block: 'center' }); discardPrompt.current?.querySelector('button')?.focus({ preventScroll: true }); } }, [discard]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (changed || busy) { e.preventDefault(); e.returnValue=''; } };
    window.addEventListener('beforeunload',warn); return () => window.removeEventListener('beforeunload',warn);
  }, [changed,busy]);
  function beginEdit() { setOpen(true); setInfo(''); setNotice(''); setTimeout(() => { editor.current?.scrollIntoView({ block: 'start' }); editor.current?.querySelector<HTMLInputElement>('input[name="full_name"]')?.focus({ preventScroll: true }); },0); }
  function reset() { setDetails(baseline); setPhoto(null); setRemovePhoto(false); setDiscard(false); setOpen(false); setError(''); if (fileInput.current) fileInput.current.value=''; editButton.current?.focus(); }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!details || busy || processing || !changed) return;
    if (details.full_name.trim().length < 2 || details.city.trim().length < 2) { setError('Please enter your full name and city using at least two characters each.'); return; }
    setBusy(true); setError(''); setNotice(''); let uploaded = '', committed = false;
    const oldPath = details.avatar_path;
    try {
      const payload = { full_name: details.full_name.trim(),city: details.city.trim(),phone: (details.phone || '').trim(),title_badge: (details.title_badge || '').trim(),bio: (details.bio || '').trim(),avatar_path: removePhoto ? null : oldPath };
      if (demo) {
        if (photo) setDemoAvatar(await photoDataUrl(await photoBlob(photo,zoom,position))); else if (removePhoto) setDemoAvatar('');
        const next = { ...details,...payload }; setDetails(next); setBaseline(next); setNotice('Demo profile updated for this open preview only. No real account was changed.');
      } else {
        if (!cloud.session) throw new Error('Please sign in to save your profile.');
        if (photo) {
          const blob = await photoBlob(photo,zoom,position); uploaded = `${cloud.session.user.id}/${crypto.randomUUID()}.jpg`;
          const result = await supabase.storage.from('profile-photos').upload(uploaded,blob,{ contentType: 'image/jpeg',upsert: false });
          if (result.error) throw result.error; payload.avatar_path=uploaded;
        }
        const result = await supabase.rpc('orellis_save_self_profile',{ target: details.id,details: payload,expected_revision: details.profile_revision });
        if (result.error) throw result.error;
        committed=true; setDetails(result.data); setBaseline(result.data);
        let feedback = 'Your profile is up to date. Changes are saved to your account.';
        if (oldPath && oldPath !== payload.avatar_path) { const cleanup = await supabase.storage.from('profile-photos').remove([oldPath]); if (cleanup.error) feedback='Profile saved. Ask the agency to help remove the old photo from storage.'; }
        try { await cloud.refresh(); } catch { feedback='Profile saved. Refresh the app to update the name and photo elsewhere.'; }
        setNotice(feedback);
      }
      setPhoto(null); setRemovePhoto(false); setOpen(false); setDiscard(false); if (fileInput.current) fileInput.current.value=''; editButton.current?.focus();
    } catch(e) { if (uploaded && !committed) await supabase.storage.from('profile-photos').remove([uploaded]); setError(message(e)); } finally { setBusy(false); }
  }
  return <section className="space-y-5 text-navy" aria-label="Your profile">
    <div className="flex items-start justify-between gap-3"><div><p className="font-serif text-xs font-semibold uppercase tracking-[.18em] text-[#795b0c]">My account</p><h1 className="mt-2 font-serif text-[28px] font-semibold tracking-tight">Your profile</h1><p className="mt-2 text-sm leading-6 text-slate-600">Manage your personal details and account settings.</p></div><span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white"><ProfileGlyph name="user" /></span></div>
    <article className="workspace-profile-card overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-sm">
      <div className="relative h-24 overflow-hidden bg-navy px-5 pt-4"><p className="relative z-10 font-serif text-xs font-medium uppercase tracking-[.17em] text-[#e9ce81]">Orellis care network</p><svg className="workspace-card-art pointer-events-none absolute -right-2 -top-5 h-40 w-64 text-[#59708a]" viewBox="0 0 260 160" fill="none" aria-hidden="true" focusable="false"><path d="M5 150C20 30 80 0 150 15s80 80 100 135M45 165C50 75 100 40 155 50s60 45 65 115M90 170c0-70 25-90 65-85s35 45 30 85" stroke="currentColor" /><path d="M5 145c70 5 60-95 130-85s75 70 130 30" stroke="#C59B27" strokeWidth="2" /><path className="workspace-card-trace" pathLength="1" strokeDasharray=".1 .9" d="M5 145c70 5 60-95 130-85s75 70 130 30" stroke="#efd58d" strokeWidth="2"/></svg></div>
      <div className="relative px-5 pb-5"><div className="-mt-9 flex items-end justify-between gap-3"><div className="relative"><div className="flex h-[88px] w-[88px] items-center justify-center overflow-hidden rounded-[24px] border-[5px] border-white bg-[#edf1f5] shadow-sm">{image && !imageFailed ? <img src={image} onError={() => setImageFailed(true)} alt={demo && image.startsWith('/images/demo-') ? 'Fictional AI-generated demo portrait' : 'Your profile photo preview'} className="h-full w-full object-cover" /> : <ProfileGlyph name="user" className="!h-10 !w-10 text-slate-600" />}</div><button disabled={busy || loading || (!live && !demo)} aria-label="Change profile photo" className={`absolute -bottom-2 -right-3 flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-white bg-navy text-white ${profileFocus} disabled:opacity-60`} onClick={() => { setOpen(true); fileInput.current?.click(); }}><ProfileGlyph name="camera" className="!h-4 !w-4" /></button></div></div>
        <div className="mt-5"><h2 className="break-words font-serif text-[23px] font-semibold leading-tight tracking-tight">{saved.full_name}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{saved.title_badge || roleName}</p><div className="mt-3 flex min-w-0 items-center gap-2 whitespace-nowrap"><span className="shrink-0 rounded-md bg-[#f8f1dd] px-2 py-1 font-serif text-xs font-semibold text-[#795b0c]">{roleName}</span>{saved.city && <span title={saved.city} className="flex min-w-0 items-center gap-1 truncate text-sm text-slate-600"><ProfileGlyph name="location" className="!h-4 !w-4 shrink-0" /><span className="truncate">{saved.city}</span></span>}{!open && <button ref={editButton} disabled={busy || loading || (!live && !demo)} aria-expanded={open} className={`min-h-9 shrink-0 px-0.5 text-xs font-semibold text-[#795b0c] underline decoration-[#c59b27] underline-offset-4 disabled:opacity-60 ${profileFocus}`} onClick={beginEdit}>Edit profile</button>}</div>{saved.bio && !open && <p className="mt-4 whitespace-pre-wrap break-words border-t border-slate-100 pt-4 text-sm leading-6 text-slate-600">{saved.bio}</p>}</div>
      </div>
    </article>
    <input ref={fileInput} className="sr-only" tabIndex={-1} aria-label="Choose profile picture" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { const file=e.target.files?.[0]; if (!file) return; if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>5242880) { setError('Choose a JPG, PNG, or WebP photo up to 5 MB.'); e.target.value=''; return; } setPhoto(file); setZoom(1); setPosition(50); setRemovePhoto(false); setOpen(true); setError(''); setNotice(''); }} />
    {demo && <p className="rounded-xl border border-[#e7d9b6] bg-[#fcf9f0] px-4 py-3 text-sm leading-6 text-[#795b0c]">Demo profile · Edits stay in this open preview, not a real account. Default demo portraits are fictional.</p>}
    {loading && <p role="status" className="text-sm text-slate-600">Refreshing your saved profile…</p>}
    {notice && <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900"><ProfileGlyph name="check" className="mt-0.5" /><p>{notice}</p></div>}
    {discard && <div ref={discardPrompt} role="alert" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="font-serif text-sm font-semibold">Keep your changes?</p><p className="text-sm leading-6">You have unsaved edits. Keep editing or discard them to close.</p><div className="flex flex-wrap gap-2"><button className={button} onClick={() => { setDiscard(false); editor.current?.querySelector<HTMLInputElement>('input[name="full_name"]')?.focus(); }}>Keep editing</button><button className={`${button} !text-red-800`} onClick={reset}>Discard changes</button></div></div>}
    {error && <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-800"><p>{live ? 'Your profile could not be updated or loaded. Review your entries and connection, then retry. Contact Orellis if the problem continues.' : error}</p>{live && <button disabled={busy || loading} className={button} onClick={() => { if (!changed || window.confirm('Reload the saved profile and discard your unsaved changes?')) void load(); }}>Reload saved profile</button>}</div>}
    {open && details && <form ref={editor} onSubmit={save} className="scroll-mt-5 space-y-5">
      <section className={`${card} !rounded-[20px]`}><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f2f5f8]"><ProfileGlyph name="camera" /></span><div><h2 className="font-serif text-base font-semibold">Make a great first impression</h2><p className="mt-1 text-sm text-slate-600">A familiar face makes care more personal.</p></div></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={button} onClick={() => fileInput.current?.click()}>{image ? 'Change photo' : 'Upload a photo'}</button><button type="button" disabled={busy || (!image && !draft.avatar_path)} className={`${button} !border-transparent !text-slate-600`} onClick={() => { setPhoto(null); setRemovePhoto(true); if (fileInput.current) fileInput.current.value=''; }}>Remove</button></div><p className="text-sm leading-6 text-slate-600">JPG, PNG, or WebP up to 5 MB. We crop, resize, and remove image metadata before saving.</p>
        {photo && <div className="space-y-3 rounded-xl bg-slate-50 p-4"><p className="font-serif text-sm font-semibold">Fine-tune your photo</p><div className="mx-auto flex h-40 w-40 items-center justify-center overflow-hidden rounded-[24px] border-4 border-white bg-slate-200 shadow-sm">{image && !imageFailed ? <img src={image} onError={() => setImageFailed(true)} className="h-full w-full object-cover" alt="Live square crop preview" /> : <ProfileGlyph name="user" className="!h-10 !w-10 text-slate-600" />}</div>{processing && <p role="status" className="text-sm text-slate-600">Updating photo preview…</p>}<label className="block text-sm"><span className="flex justify-between gap-2">Zoom<span>{zoom.toFixed(1)}×</span></span><input disabled={busy} className={`min-h-11 w-full accent-navy ${profileFocus}`} type="range" min="1" max="2" step="0.1" value={zoom} onChange={e => setZoom(Number(e.target.value))} /></label><label className="block text-sm"><span>Vertical framing</span><input disabled={busy} className={`min-h-11 w-full accent-navy ${profileFocus}`} type="range" min="0" max="100" step="1" value={position} onChange={e => setPosition(Number(e.target.value))} /></label></div>}
      </section>
      <section className={`${card} !rounded-[20px]`}><div><h2 className="font-serif text-lg font-semibold">Personal information</h2><p className="mt-1 text-sm leading-6 text-slate-600">The essentials your care network should know.</p></div><div className="grid gap-4">{[{ key: 'full_name',label: 'Full name',required: true,max: 100,autocomplete: 'name',placeholder: 'Your first and last name' },{ key: 'phone',label: 'Phone number',type: 'tel',max: 40,autocomplete: 'tel',placeholder: 'Add your contact number' },{ key: 'city',label: 'City / service area',required: true,max: 100,autocomplete: 'address-level2',placeholder: 'City, state' },{ key: 'title_badge',label: 'Professional title / description',max: 100,autocomplete: 'organization-title',placeholder: 'How would you describe your role?' }].map(item => <label key={item.key} className="block space-y-2 font-serif text-sm font-medium"><span>{item.label}{!item.required && <span className="ml-2 font-normal text-slate-600">Optional</span>}</span><input name={item.key} disabled={busy} className={`${field} !rounded-xl !border-slate-200 !bg-[#fafbfc] font-serif`} autoComplete={item.autocomplete} type={item.type || 'text'} placeholder={item.placeholder} maxLength={item.max} required={item.required} minLength={item.required ? 2 : undefined} value={draft[item.key as keyof ProfileDetails] as string || ''} onChange={e => setDetails(v => v && ({ ...v,[item.key]: e.target.value }))} /></label>)}</div></section>
      <section className={`${card} !rounded-[20px]`}><div><h2 className="font-serif text-lg font-semibold">Your story, in a few words</h2><p className="mt-1 text-sm leading-6 text-slate-600">Share your approach to care or what matters to you.</p></div><label className="block space-y-2 font-serif text-sm font-medium"><span>About you <span className="ml-2 font-normal text-slate-600">Optional</span></span><textarea disabled={busy} rows={4} maxLength={1000} className={`${field} !border-slate-200 !bg-[#fafbfc] font-serif`} value={draft.bio || ''} placeholder="A little about your experience, interests, or care preferences…" onChange={e => setDetails(v => v && ({ ...v,bio: e.target.value }))} /></label><p className="text-right font-serif text-xs text-slate-600">{draft.bio?.length || 0} / 1,000</p><p className="flex items-start gap-2 text-sm leading-6 text-slate-600"><ProfileGlyph name="shield" className="mt-0.5 !h-4 !w-4" />Keep patient information, care instructions, and sensitive identity numbers out of your bio. Titles are self-described, not credential verification.</p></section>
      <div className="sticky bottom-0 z-10 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg shadow-navy/5"><p aria-live="polite" className="flex items-center gap-2 font-serif text-sm text-slate-600"><span className={`h-2 w-2 rounded-full ${changed ? 'bg-[#9c7417]' : 'bg-slate-400'}`} />{busy ? 'Saving your changes…' : changed ? 'You have unsaved changes' : 'Everything is up to date'}</p><div className="grid grid-cols-[1fr_auto] gap-2"><button disabled={busy || loading || processing || !changed} type="submit" className={`${button} !border-navy !bg-navy !text-white`}>{busy ? 'Saving…' : demo ? 'Save demo profile' : 'Save changes'}</button><button disabled={busy} type="button" className={button} onClick={() => changed ? setDiscard(true) : reset()}>Cancel</button></div></div>
    </form>}
    {!open && <><section className="rounded-[20px] border border-[#e6d9b8] bg-[#fcf9f1] p-4"><div className="flex items-center justify-between gap-3"><h2 className="font-serif text-sm font-semibold">{complete === 6 ? 'A profile that feels like you.' : 'Make yourself at home.'}</h2><span className="font-serif text-xs font-semibold text-[#795b0c]">{complete}/6 details</span></div><p className="mt-2 text-sm leading-6 text-[#6c5520]">{complete === 6 ? 'Your profile details are complete. You can update them anytime.' : 'A photo and a few details help your care network get to know you.'}</p><div role="progressbar" aria-label="Profile detail completion, not verification" aria-valuemin={0} aria-valuemax={6} aria-valuenow={complete} className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#e9dfc6]"><div className="h-full rounded-full bg-[#946e14]" style={{ width: `${complete/6*100}%` }} /></div><p className="text-sm text-[#6c5520]">Profile completion is not a screening or credential status.</p></section>
      <section className={`${card} !rounded-[20px]`}><div className="flex items-center justify-between gap-3"><h2 className="font-serif text-base font-semibold">Personal details</h2></div><div className="divide-y divide-slate-100">{[{ icon: 'phone',title: 'Phone',value: saved.phone || 'Not added yet' },{ icon: 'location',title: 'Location',value: saved.city || 'Not added yet' },{ icon: 'mail',title: 'Login email',value: saved.email || 'Not connected in demo' }].map(item => <div key={item.title} className="flex items-start gap-3 py-3"><ProfileGlyph name={item.icon} className="mt-1 !h-[18px] !w-[18px] text-slate-600" /><div className="min-w-0"><p className="font-serif text-xs font-medium text-slate-600">{item.title}</p><p className="mt-1 break-words text-sm leading-6">{item.value}</p></div></div>)}</div></section>
      <section className="rounded-[20px] border border-slate-200 bg-white p-3"><h2 className="px-2 pb-2 pt-1 font-serif text-base font-semibold">Your account, your control</h2><div className="divide-y divide-slate-100"><SettingsRow icon="shield" title="Security & sign-in" description="Password and authenticator settings" href={live ? '/account/security' : undefined} onClick={() => setInfo('Security controls require a real signed-in account. Demo edits do not change passwords, MFA, or login access.')} />{onVerification && <SettingsRow icon="file" title="Credentials & verification" description="Documents, expiry dates, and review status" onClick={onVerification} />}<SettingsRow icon="lock" title="Privacy & agency access" description="Understand what you can edit and share" onClick={() => setInfo(info ? '' : 'Your profile is visible to your authorized care network. You control your photo and basic details. The agency controls roles, login-email changes, access approvals, employment review, and credential decisions. Background screening requires a connected service.')} /></div>{info && <p role="status" className="m-2 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">{info}</p>}</section>{live&&<EmailNotificationPreferences/>}</>}
    <p className="flex items-center justify-center gap-2 px-2 text-center text-sm leading-6 text-slate-600"><ProfileGlyph name="lock" className="!h-4 !w-4" />{demo ? 'A safe space to explore. No live account changes.' : 'Your personal details stay within your care network.'}</p>
  </section>;
}

export function ProviderVerification() {
  const cloud = useBackend();
  const [requests, setRequests] = useState<VerificationRequest[]>([]), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [askScreening, setAskScreening] = useState(false);
  const [feedbackArea, setFeedbackArea] = useState<'credential' | 'screening'>('credential');
  const provider = ['caregiver_cna','clinician_rn'].includes(cloud.profile?.role || '');
  async function load() {
    const result = await supabase.from('verification_requests').select('*').order('created_at',{ ascending: false });
    if (result.error) setError(message(result.error)); else setRequests(result.data || []);
  }
  useEffect(() => { if (cloud.mode === 'live' && provider) void load(); }, [cloud.profile?.id,cloud.mode,provider]);
  if (!provider || cloud.mode !== 'live') return null;
  async function request(kind: string,credential: string | null = null) {
    setFeedbackArea(credential ? 'credential' : 'screening');
    setBusy(true); setError(''); setNotice('');
    try {
      if (credential) await cloud.requestCredentialReview(credential);
      else {
        const result = await supabase.rpc('orellis_request_verification',{ request_kind: kind,credential: null });
        if (result.error) throw result.error;
      }
      setNotice(kind === 'BACKGROUND_SCREENING' ? 'Your coordination request was saved. No background check was ordered because a screening service is not connected.' : 'Credential review requested. An agency administrator must review the document and primary source.');
      await load();
    } catch(e) { setError(message(e)); } finally { setBusy(false); }
  }
  const credentials = cloud.credentials.filter(c => c.staff_id === cloud.profile?.id).map(c => ({ ...c, kind: credentialTypeLabel(c.kind) }));
  const credentialRequests = requests.filter(r => r.kind === 'CREDENTIAL_REVIEW');
  return <div className="space-y-4"><section className={card}><h2 className="font-serif text-xl font-semibold">Internal credential review</h2><p className="text-sm leading-6 text-slate-600">Submit licenses and certificates to your agency here. These files are not sent to Checkr, and uploading a document does not verify it.</p>
    <form id="submit-credential" aria-labelledby="submit-credential-title" tabIndex={-1} className="scroll-mt-24 space-y-4 rounded-xl bg-slate-50 p-4" onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      const form = e.currentTarget, values = new FormData(form);
      const file = (form.elements.namedItem('file') as HTMLInputElement).files?.[0];
      setFeedbackArea('credential'); setError(''); setNotice('');
      if (!file?.size) { setError('Choose a non-empty credential document before submitting.'); return; }
      setBusy(true);
      try {
        const result = await cloud.uploadCredential(String(values.get('kind')),file,String(values.get('expires')),String(values.get('license')));
        form.reset();
        if (result.reviewError) setError(result.reviewError);
        else setNotice('Credential submitted for internal review. It has not been verified.');
        if (!result.reviewError) await load();
      } catch(e) { setError(message(e)); } finally { setBusy(false); }
    }}>
      <h3 id="submit-credential-title" className="font-serif text-base font-semibold">Submit a credential</h3>
      <label className="block space-y-2 text-sm font-semibold"><span>Credential type</span><select disabled={busy} className={field} name="kind" required defaultValue=""><option value="" disabled>Select a credential type</option>{credentialTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
      <label className="block space-y-2 text-sm font-semibold"><span>License / certificate number · if applicable</span><input disabled={busy} className={field} name="license" maxLength={100} /></label><label className="block space-y-2 text-sm font-semibold"><span>Expiration date</span><input disabled={busy} className={field} name="expires" type="date" required /></label><label className="block space-y-2 text-sm font-semibold"><span>Private document · PDF, JPG, PNG · up to 10 MB</span><input disabled={busy} className={field} name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required /></label><label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input disabled={busy} className={check} type="checkbox" required /><span>I confirm this is my credential and authorize agency review. I have not included patient information.</span></label><button className={button} disabled={busy} type="submit">{busy ? 'Processing…' : 'Submit for internal review'}</button>
      {feedbackArea === 'credential' && error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}{feedbackArea === 'credential' && notice && <p role="status" className="text-sm leading-6 text-emerald-800">{notice}</p>}
    </form>
    <PagedRecords items={credentials} label="saved credentials">{page => <div className="space-y-3">{page.map(c => <RecordDisclosure key={c.id} summary={`${c.kind} · ${label(c.status.toUpperCase())}`}><p className="text-sm leading-6 text-slate-600">Expires: {c.expires_on || 'Not recorded'}{c.license_number && <><br />Number: {c.license_number}</>}</p><button disabled={busy} className={button} onClick={() => { void request('CREDENTIAL_REVIEW',c.id); }}>Request credential review</button></RecordDisclosure>)}</div>}</PagedRecords>
    {!!credentialRequests.length && <RecordDisclosure summary={`Internal review requests (${credentialRequests.length})`}><PagedRecords items={credentialRequests} label="internal review requests">{page => <div className="space-y-3">{page.map(r => <article key={r.id} className="rounded-xl bg-slate-50 p-4"><p className="text-sm font-semibold">{credentials.find(c => c.id === r.credential_id)?.kind || 'Credential review'} · {label(r.status)}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{r.note}</p><p className="mt-2 text-sm text-slate-600">{new Date(r.created_at).toLocaleString()}</p></article>)}</div>}</PagedRecords></RecordDisclosure>}
  </section>
  <section className={card}><h2 className="font-serif text-xl font-semibold">Checkr background screening</h2><p className="text-sm leading-6 text-slate-600">If you received a Checkr invitation, follow its secure link or use the Checkr Candidate Portal for documents Checkr requests. Do not upload screening documents, identity records, or Social Security numbers to Orellis. Orellis does not order reports or receive screening results.</p><BrowserLink href={checkrCandidatePortal} referrerPolicy="no-referrer" className={button}>Open Checkr Candidate Portal</BrowserLink>
    <div className="space-y-3 border-t border-slate-200 pt-4"><label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input disabled={busy} className={check} type="checkbox" checked={askScreening} onChange={e => setAskScreening(e.target.checked)} /><span>Ask the agency to contact me about screening. This does not send anything to Checkr or authorize a background report.</span></label><button disabled={busy || !askScreening} className={button} onClick={() => { void request('BACKGROUND_SCREENING'); }}>Request screening coordination</button>
    {requests.some(r => r.kind === 'BACKGROUND_SCREENING') && <p className="text-sm text-slate-600">Latest coordination request: {label(requests.find(r => r.kind === 'BACKGROUND_SCREENING')!.status)}</p>}
    {feedbackArea === 'screening' && error && <p role="alert" className="text-sm leading-6 text-red-800">{error}</p>}{feedbackArea === 'screening' && notice && <p role="status" className="text-sm leading-6 text-emerald-800">{notice}</p>}</div>
  </section></div>;
}

export function VerificationAdmin({ people,onStaffClick }: { people: { id: string; full_name: string }[];onStaffClick?:(id:string)=>void }) {
  const [credentials, setCredentials] = useState<RawCredential[]>([]), [requests, setRequests] = useState<VerificationRequest[]>([]), [evidence, setEvidence] = useState<Evidence[]>([]);
  const [editing, setEditing] = useState<RawCredential | null>(null), [search, setSearch] = useState(''), [decision, setDecision] = useState('NEEDS_INFO');
  const [queue, setQueue] = useState<'pending' | 'needs-info' | 'records'>('pending');
  const reviewForm = useRef<HTMLFormElement>(null);
  useEffect(() => { if (editing) { reviewForm.current?.scrollIntoView({ block: 'start' }); reviewForm.current?.querySelector('select')?.focus(); } }, [editing]);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true);
    const result = await supabase.rpc('orellis_verification_workspace');
    if (result.error) setError(message(result.error)); else { setCredentials((result.data.credentials as RawCredential[]).map(c => ({ ...c, credential_type: credentialTypeLabel(c.credential_type) }))); setRequests(result.data.requests); setEvidence(result.data.evidence); }
    setLoading(false);
  }
  useEffect(() => { void load(); }, []);
  const person = (id: string) => people.find(p => p.id === id)?.full_name || 'Provider';
  const entries = credentials.map(credential => {
    const latest = evidence.find(item => item.credential_id === credential.id);
    return { credential, latest, status: credentialQueueStatus(credential, requests, latest?.decision) };
  });
  const visible = entries.filter(({ credential: c, status }) => status === queue
    && `${person(c.staff_id)} ${c.credential_type} ${c.status}`.toLowerCase().includes(search.trim().toLowerCase()));
  const screeningRequests = requests.filter(r => r.kind === 'BACKGROUND_SCREENING');
  async function download(c: RawCredential) {
    setBusy(true); setError(''); setNotice('');
    try {
      const attachment = credentialAttachment(c.file_url);
      if (!attachment) throw new Error('No supported private attachment is available for this credential.');
      // The authenticated Storage request enforces access; no public or signed URL is issued.
      const { data, error } = await supabase.storage.from('staff-credentials').download(attachment.path);
      if (error) throw error;
      if (!data.size || data.size > 10485760 || (data.type && data.type !== 'application/octet-stream' && data.type !== attachment.type)) throw new Error('This attachment could not be downloaded as a supported credential document.');
      const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
      const a = document.createElement('a');
      a.href = url; a.download = attachment.filename;
      document.body.append(a);
      try { a.click(); setNotice('Private download requested. Keep the file on an agency-approved device.'); }
      finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
    } catch(e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <section className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-serif text-xl font-semibold">Internal credential review queue</h2><p className="mt-2 text-sm leading-6 text-slate-600">Receive provider submissions, download private documents, and record evidence-backed decisions. Checkr documents and screening results do not appear here.</p></div><button disabled={busy || loading} className={button} onClick={() => { setError(''); void load(); }}>Refresh queue</button></div>
    {loading && <p role="status" className="text-sm">Loading authorized verification records…</p>}
    {error && <div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800"><p>{error}</p><SetupDownload /></div>}{notice && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">{notice}</p>}
    <div role="group" aria-label="Filter credential queue" className="flex flex-wrap gap-2">{queueFilters.map(filter => <button key={filter.id} type="button" aria-pressed={queue === filter.id} disabled={busy} className={`${button} ${queue === filter.id ? '!border-navy !bg-navy !text-white' : ''}`} onClick={() => { setQueue(filter.id); setEditing(null); }}>{filter.title} ({entries.filter(entry => entry.status === filter.id).length})</button>)}</div>
    <label className="block space-y-2 text-sm font-semibold"><span>Search provider or credential</span><input className={field} value={search} onChange={e => setSearch(e.target.value)} /></label>
    <PagedRecords key={`${queue}:${search}`} items={visible} label="credentials">{page => <div className="grid gap-4 xl:grid-cols-2">{page.map(({ credential: c, latest: e, status }) => <article key={c.id} className={card}>
      <div><h3 className="font-serif text-base font-semibold">{c.credential_type}</h3>
        {onStaffClick ? <button type="button" onClick={() => onStaffClick(c.staff_id)} className={`${button} mt-2`}>{person(c.staff_id)} · Staff schedule</button> : <p className="mt-2 text-sm font-semibold">{person(c.staff_id)}</p>}
        <p className="mt-2 text-sm leading-6 text-slate-600">{status === 'needs-info' ? label('NEEDS_INFO') : label(c.status)}<br />License / certificate: {c.license_number || 'Not supplied'}<br />Expires: {c.expires_at || 'Not supplied'}</p>
      </div>
      {credentialAttachment(c.file_url) ? <div className="flex flex-wrap gap-3"><button disabled={busy || loading} className={button} onClick={() => { void download(c); }}>Download private document</button><button disabled={busy || loading} className={button} onClick={() => { setEditing(c); setDecision('NEEDS_INFO'); setNotice(''); }}>Record source review</button></div> : <p className="text-sm text-slate-600">No supported private attachment is available. External and legacy links are not opened here.</p>}
      {e && <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">Latest source review: {label(e.decision)}<br />Jurisdiction: {e.jurisdiction || 'Not recorded'}<br />Source: {e.source_name}<br />Reference: {e.source_url || 'Not supplied'}<br />{new Date(e.reviewed_at).toLocaleString()}<br />{e.note}</p>}
    </article>)}</div>}</PagedRecords>
    {!loading && !visible.length && !error && <p className="text-sm text-slate-600">{search.trim() ? 'No credentials match your search in this queue.' : 'No credentials in this queue.'}</p>}
    {editing && <form ref={reviewForm} key={editing.id} className={`${card} !border-[#d6bd72]`} onSubmit={async e => {
      e.preventDefault(); const values = new FormData(e.currentTarget); setBusy(true); setError(''); setNotice('');
      try { const result = await supabase.rpc('orellis_review_credential_v2',{ credential: editing.id,decision,source_name: String(values.get('source')),source_url: String(values.get('url') || ''),review_note: String(values.get('note')),expected_version: editing._version,jurisdiction:String(values.get('jurisdiction')),verification_method:String(values.get('method')),provider_name:String(values.get('provider')||''),provider_reference:String(values.get('provider_reference')||'') }); if (result.error) throw result.error; setEditing(null); setNotice('Credential decision and primary-source evidence recorded. This is not background clearance or a claim beyond the cited source.'); await load(); } catch(e) { setError(message(e)); } finally { setBusy(false); }
    }}><h3 className="font-serif text-lg font-semibold">Review {editing.credential_type} · {person(editing.staff_id)}</h3><label className="block space-y-2 text-sm font-semibold"><span>Decision</span><select disabled={busy} className={field} value={decision} onChange={e => setDecision(e.target.value)}><option value="NEEDS_INFO">Request more information</option><option value="VERIFIED">Primary source checked · accept credential</option><option value="REJECTED">Do not accept credential</option></select></label><label className="block space-y-2 text-sm font-semibold"><span>Jurisdiction</span><input disabled={busy} required minLength={2} maxLength={100} className={field} name="jurisdiction" placeholder="Maryland" /></label><label className="block space-y-2 text-sm font-semibold"><span>Verification method</span><select disabled={busy} className={field} name="method" defaultValue="MANUAL_PRIMARY_SOURCE"><option value="MANUAL_PRIMARY_SOURCE">Manual primary-source lookup</option><option value="API_PRIMARY_SOURCE">Connected primary-source provider API</option></select></label><label className="block space-y-2 text-sm font-semibold"><span>Review source / issuing authority</span><input disabled={busy} required minLength={2} maxLength={150} className={field} name="source" placeholder="Maryland Board of Nursing, issuing organization…" /></label><label className="block space-y-2 text-sm font-semibold"><span>HTTPS primary-source reference {decision === 'VERIFIED' ? '· required' : '· if available'}</span><input disabled={busy} type="url" required={decision === 'VERIFIED'} maxLength={1000} className={field} name="url" placeholder="https://…" /></label><label className="block space-y-2 text-sm font-semibold"><span>Verification provider · required only for API method</span><input disabled={busy} maxLength={150} className={field} name="provider" placeholder="Vendor name" /></label><label className="block space-y-2 text-sm font-semibold"><span>Provider result reference · required only for API method</span><input disabled={busy} maxLength={200} className={field} name="provider_reference" autoComplete="off" /></label><label className="block space-y-2 text-sm font-semibold"><span>Review findings / requested corrections</span><textarea disabled={busy} required minLength={10} maxLength={1000} rows={4} className={field} name="note" /></label><label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input disabled={busy} type="checkbox" required className={check} /><span>I inspected the submitted document and cited primary source. I am recording evidence, not self-certifying a license or background clearance.</span></label><div className="flex flex-wrap gap-3"><button disabled={busy} className={`${button} !bg-navy !text-white`} type="submit">{busy ? 'Recording…' : 'Save reviewed decision'}</button><button disabled={busy} type="button" className={button} onClick={() => setEditing(null)}>Cancel review</button></div></form>}
    <RecordDisclosure summary={`Checkr & screening coordination (${screeningRequests.length})`}><p className="text-sm leading-6 text-slate-600">Checkr is not connected. These are agency follow-up requests only, not Checkr cases or proof of clearance. Handle Checkr documents and results in Checkr, not in this queue.</p>{!screeningRequests.length && <p className="text-sm text-slate-600">No screening coordination requests received.</p>}<PagedRecords items={screeningRequests} label="screening requests">{page => <div className="space-y-3">{page.map(r => <article key={r.id} className="border-t border-slate-200 pt-3"><p className="text-sm font-semibold">{person(r.staff_id)} · {label(r.status)}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{r.note}</p></article>)}</div>}</PagedRecords></RecordDisclosure>
  </section>;
}
