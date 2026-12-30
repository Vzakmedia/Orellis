import { useState } from 'react';
import { supabase, type AccountRole } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { validTemporaryPassword } from '../supabase/functions/server/onboarding-rules';

const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14]';
const button='inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:cursor-wait disabled:opacity-60';
const roles:{value:AccountRole;label:string}[]=[{value:'family',label:'Family / responsible party'},{value:'facility_don',label:'Facility manager'},{value:'caregiver_cna',label:'CNA / care staff'},{value:'clinician_rn',label:'Registered nurse'}];
export function AdminOnboarding({initialRole,lockRole=false,contextLabel='',onBusy,onComplete}:{initialRole:AccountRole;lockRole?:boolean;contextLabel?:string;onBusy:(value:boolean)=>void;onComplete:(message:string)=>void}){
 const [profile,setProfile]=useState(''),[role,setRole]=useState(initialRole),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [method,setMethod]=useState<'invite'|'temporary_password'>('invite'),[password,setPassword]=useState(''),[show,setShow]=useState(false),[reason,setReason]=useState(''),[verified,setVerified]=useState(false),[handoff,setHandoff]=useState(false);
 const [identity,setIdentity]=useState({name:'',email:'',phone:'',city:''});
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);onBusy(true);setError('');
  try{
   if(!profile){
    const result=await supabase.rpc('orellis_admin_onboard_profile',{person_name:identity.name.trim(),person_email:identity.email.trim().toLowerCase(),person_phone:identity.phone.trim(),person_city:identity.city.trim(),requested_role:role});
    if(result.error)throw new Error(['PGRST202','42883'].includes(result.error.code||'')?'Family and facility-manager onboarding is not installed. Apply the current onboarding repair from the administrator SQL library, then retry.':result.error.message);
    if(typeof result.data!=='string')throw new Error('Unexpected onboarding response. Refresh accounts before retrying.');
    setProfile(result.data);
   }else{
    if(!verified||reason.trim().length<10)throw new Error('Confirm identity verification and add an authorization reason.');
    if(method==='temporary_password'&&(!validTemporaryPassword(password)||!handoff))throw new Error('Review password requirements and the secure handoff confirmation.');
    const session=await supabase.auth.getSession();if(!session.data.session)throw new Error('Sign in again.');
    const result=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-auth`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${session.data.session.access_token}`},body:JSON.stringify({action:method,profileId:profile,requestId:crypto.randomUUID(),reason:reason.trim(),...(method==='temporary_password'?{temporaryPassword:password,emailOwnershipVerified:verified}:{})})});
    const body=await result.json().catch(()=>({}));setPassword('');
    if(!result.ok)throw new Error(body.error||'Onboarding endpoint unavailable. Check deployment and refresh the account before retrying.');
    onComplete(body.message||'Login provisioned. Review role and access before activation.');
   }
  }catch(e){setError(e instanceof Error?e.message:'Onboarding could not be completed. Review the existing account before retrying.');}
  finally{setBusy(false);onBusy(false);}
 }
 return <form onSubmit={e=>void submit(e)} className="space-y-5">
  <ol aria-label="Onboarding progress" className="flex flex-wrap gap-3 text-sm font-semibold"><li aria-current={!profile?'step':undefined}>1. Contact & role</li><li aria-current={profile?'step':undefined}>2. Login setup</li><li>3. Review & approve</li></ol>
  {contextLabel&&<div className="rounded-xl border border-[#d9cba5] bg-[#faf6e9] p-4 text-sm leading-6"><p className="font-semibold">Onboarding for</p><p className="mt-1 text-slate-700">{contextLabel}</p><p className="mt-2 text-slate-600">After the account is active, return to this record and select it as the linked account manager or responsible party.</p></div>}
  <p className="text-sm leading-7 text-slate-600">New accounts stay pending until an administrator reviews and approves access. Professional credentials and care assignments are separate reviews.</p>
  {!profile?<>
   {([{key:'name',label:'Full name',type:'text',min:2,max:100},{key:'email',label:'Login email',type:'email',min:5,max:254},{key:'phone',label:'Phone number',type:'tel',min:7,max:40},{key:'city',label:'City / service area',type:'text',min:2,max:100}] as const).map(item=><label key={item.key} className="grid gap-2 text-sm font-semibold">{item.label}<input required type={item.type} minLength={item.min} maxLength={item.max} disabled={busy} className={field} value={identity[item.key]} onChange={e=>setIdentity(v=>({...v,[item.key]:e.target.value}))}/></label>)}
   {lockRole?<div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"><p className="font-semibold">Account type</p><p className="mt-1 text-slate-600">{roles.find(item=>item.value===role)?.label}</p></div>:<label className="grid gap-2 text-sm font-semibold">Agency role<select className={field} value={role} disabled={busy} onChange={e=>setRole(e.target.value as AccountRole)}>{roles.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select></label>}
  </>:<>
   <div className="rounded-xl border border-[#d9cba5] bg-[#faf6e9] p-4 text-sm leading-7"><p className="font-semibold">{identity.name}</p><p className="break-all">{identity.email}</p><p>{identity.phone} · {identity.city}</p><p>Pending profile saved. If setup fails, do not create another profile; resume through this person’s Login & security tools.</p></div>
   <label className="grid gap-2 text-sm font-semibold">Login setup method<select disabled={busy} value={method} className={field} onChange={e=>{setMethod(e.target.value as typeof method);setPassword('');setHandoff(false);}}><option value="invite">Email invitation — recommended</option><option value="temporary_password">Temporary password — recovery fallback</option></select></label>
   {method==='temporary_password'?<div className="space-y-3 rounded-xl border border-slate-200 p-4">
    <p className="text-sm leading-7 text-slate-600">The password is used only to create this new Auth identity. It is never saved in profiles, browser storage, or audit logs. The user must replace it before protected data access. No password is emailed or texted.</p>
    <label className="grid gap-2 text-sm font-semibold">Temporary password<input required autoComplete="new-password" type={show?'text':'password'} minLength={16} maxLength={128} value={password} onChange={e=>{setPassword(e.target.value);setHandoff(false);}} className={field}/></label>
    <p className="text-sm leading-6 text-slate-600">16–128 characters: uppercase, lowercase, number, symbol, and no spaces.</p>
    <div className="flex flex-wrap gap-2"><button className={button} type="button" aria-pressed={show} onClick={()=>setShow(v=>!v)}>{show?'Hide password':'Show password'}</button><button className={button} type="button" onClick={()=>{const bytes=crypto.getRandomValues(new Uint8Array(24));setPassword('Oa9!'+Array.from(bytes,b=>'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%&*'[b%60]).join(''));setHandoff(false);}}>Generate strong password</button></div>
    <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={handoff} onChange={e=>setHandoff(e.target.checked)}/>I have arranged an approved secure handoff. This password will be cleared from the form after submission.</label>
   </div>:<p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">Supabase generates the signed account-setup link and the verified Orellis Resend domain delivers it. The user chooses their password; the invitation does not approve agency access.</p>}
   <label className="grid gap-2 text-sm font-semibold">Authorization / support reason<input required minLength={10} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className={field} placeholder="Identity checked · onboarding case reference"/></label>
   <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={verified} onChange={e=>setVerified(e.target.checked)}/>I verified this person’s identity, role, and control of this email address. Temporary-password provisioning records the email as administratively confirmed based on this attestation.</label>
   <p className="text-sm leading-7 text-slate-600">Login provisioning requires your administrator authenticator to have been verified within the last 15 minutes. Twilio is not used for account verification.</p>
  </>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800">{error}</p>}
  <button disabled={busy} type="submit" className={`${button} w-full !bg-navy !text-white`}>{busy?'Saving…':!profile?'Save pending profile & continue':method==='invite'?'Send login invitation':'Create temporary login'}</button>
  {profile&&<button type="button" disabled={busy} className={`${button} w-full`} onClick={()=>onComplete('Pending contact profile saved. Login setup is not complete. Continue through Login & security; do not create a duplicate account.')}>Finish login setup later</button>}
 </form>;
}
