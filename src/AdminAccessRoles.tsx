import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import authRecovery from '../supabase/migrations/20261220000000_auth_action_reservation_recovery.sql?raw';
import foundation from '../supabase/migrations/20270129000000_administrative_role_foundation.sql?raw';
import delegated from '../supabase/migrations/20270131000000_delegated_admin_rpc_conversion.sql?raw';
import management from '../supabase/migrations/20270201000000_administrator_onboarding_and_role_management.sql?raw';
import companyStaff from '../supabase/migrations/20270202000000_administrators_as_company_staff.sql?raw';

type Role={role_key:string;label:string;description:string;capabilities:string[]};
type Assignment={profile_id:string;name:string;email:string;role_key:string;active:boolean;assignment_note:string;updated_at:string};
type Administrator={profile_id:string;name:string;email:string;access_status:string;auth_user_id:string|null;email_confirmed:boolean;mfa_verified:boolean};
type Workspace={roles:Role[];assignments:Assignment[];administrators:Administrator[]};
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:cursor-wait disabled:opacity-60';
const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14]';
function message(error:unknown){return error&&typeof error==='object'&&'message'in error?String(error.message):'Unable to complete this request.';}
function download(){const sql=[authRecovery,foundation,delegated,management,companyStaff].join('\n\n'),url=URL.createObjectURL(new Blob([sql],{type:'text/plain'})),link=document.createElement('a');link.href=url;link.download='orellis-current-administrator-role-management.sql';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function AdminAccessRoles(){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [identity,setIdentity]=useState({name:'',email:'',note:''}),[decision,setDecision]=useState({profile:'',role:'operations_admin',note:'',active:true});
 const [setupNotes,setSetupNotes]=useState<Record<string,string>>({});
 async function load(){setLoading(true);const result=await supabase.rpc('orellis_admin_access_workspace');if(result.error){setError(result.error.message);setWorkspace(null);}else{setWorkspace(result.data as Workspace);setError('');}setLoading(false);}
 useEffect(()=>{void load();},[]);
 async function onboard(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const created=await supabase.rpc('orellis_platform_onboard_admin',{person_name:identity.name.trim(),person_email:identity.email.trim().toLowerCase(),onboarding_note:identity.note.trim()});
   if(created.error)throw created.error;
   const session=await supabase.auth.getSession();if(!session.data.session)throw new Error('Profile saved, but the session ended. Sign in and invite the pending administrator from Identity & security.');
   const invited=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-auth`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${session.data.session.access_token}`},body:JSON.stringify({action:'invite',profileId:created.data,requestId:crypto.randomUUID(),reason:identity.note.trim()})});
   const body=await invited.json().catch(()=>({}));
   if(!invited.ok)throw new Error(`Pending administrator profile saved, but invitation failed: ${body.error||'Redeploy the Edge Function from Make settings and retry through Identity & security.'}`);
   setIdentity({name:'',email:'',note:''});setNotice(body.message||'Pending administrator profile created and invitation submitted.');
   await load();
  }catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 async function assign(event:React.FormEvent){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await supabase.rpc('orellis_platform_assign_admin_role',{target:decision.profile,requested_role:decision.role,turn_on:decision.active,note:decision.note.trim()});
   if(result.error)throw result.error;
   setDecision(value=>({...value,note:''}));setNotice(`Administrative role ${decision.active?'activated':'deactivated'} and audited.`);await load();
  }catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 async function resendSetup(item:Administrator){
  const reason=(setupNotes[item.profile_id]||'').trim();if(busy||reason.length<10)return;
  setBusy(true);setError('');setNotice('');
  try{
   const session=await supabase.auth.getSession();if(!session.data.session)throw new Error('Sign in again.');
   const result=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-auth`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${session.data.session.access_token}`},body:JSON.stringify({action:'password_reset',profileId:item.profile_id,requestId:crypto.randomUUID(),reason})});
   const body=await result.json().catch(()=>({}));
   if(!result.ok)throw new Error(body.error||'Replacement setup link could not be issued. Redeploy the Edge Function from Make settings and retry.');
   setSetupNotes(values=>({...values,[item.profile_id]:''}));setNotice(body.message||'Replacement setup link submitted.');
  }catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 return <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-4" aria-label="Administrative roles">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#795b0c]">Least-privilege access</p><h3 className="mt-2 font-serif text-lg font-semibold">Administrative role management</h3><p className="mt-2 max-w-3xl text-sm leading-7 text-slate-600">Use dedicated administrator accounts. Platform Admin remains the only role with legacy full-console access; delegated roles receive only their named domain.</p></div><button className={button} disabled={loading||busy} onClick={()=>void load()}>{loading?'Loading…':'Reload roles'}</button></div>
  {error&&<div role="alert" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-950"><p>{error}</p><button className={button} onClick={download}>Download administrator role-management SQL</button></div>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{notice}</p>}
  {workspace&&<>
   <div className="rounded-xl border border-[#d9cba5] bg-[#faf6e9] p-4 text-sm leading-7"><p className="font-semibold">Company staff classification</p><p className="mt-1 text-slate-700">Administrators are Orellis company staff and may be mapped to payroll-provider employee records. <strong>vzakmedia@gmail.com</strong> remains the current Super Administrator. Administrative compensation is managed in Gusto and is not calculated from clinical shifts.</p></div>
   <div className="grid gap-3 lg:grid-cols-2">{workspace.roles.map(role=><article key={role.role_key} className="rounded-xl border border-slate-200 p-4"><h4 className="font-semibold">{role.label}</h4><p className="mt-2 text-sm leading-6 text-slate-600">{role.description}</p><p className="mt-3 text-xs font-semibold uppercase tracking-wider text-[#795b0c]">{role.capabilities.length} capability {role.capabilities.length===1?'group':'groups'}</p></article>)}</div>
   <div className="grid gap-5 xl:grid-cols-2">
    <form className="space-y-4 rounded-xl border border-slate-200 p-4" onSubmit={e=>void onboard(e)}>
     <div><h4 className="font-serif font-semibold">Onboard a dedicated administrator</h4><p className="mt-2 text-sm leading-6 text-slate-600">Creates a pending admin profile and sends a signed setup invitation. It grants no administrative access.</p></div>
     <label className="grid gap-2 text-sm font-semibold">Full name<input required minLength={2} maxLength={100} className={field} value={identity.name} onChange={e=>setIdentity(v=>({...v,name:e.target.value}))}/></label>
     <label className="grid gap-2 text-sm font-semibold">Login email<input required type="email" maxLength={254} className={field} value={identity.email} onChange={e=>setIdentity(v=>({...v,email:e.target.value}))}/></label>
     <label className="grid gap-2 text-sm font-semibold">Authorization note<input required minLength={10} maxLength={500} className={field} placeholder="Identity and employment review reference" value={identity.note} onChange={e=>setIdentity(v=>({...v,note:e.target.value}))}/></label>
     <button className={`${button} !border-navy !bg-navy !text-white`} disabled={busy} type="submit">{busy?'Processing…':'Create profile & send invitation'}</button>
    </form>
    <form className="space-y-4 rounded-xl border border-slate-200 p-4" onSubmit={e=>void assign(e)}>
     <div><h4 className="font-serif font-semibold">Assign or remove a role</h4><p className="mt-2 text-sm leading-6 text-slate-600">Activation requires a matching confirmed Auth identity and verified authenticator. Every decision is audited.</p></div>
     <label className="grid gap-2 text-sm font-semibold">Administrator<select required className={field} value={decision.profile} onChange={e=>setDecision(v=>({...v,profile:e.target.value}))}><option value="">Select an administrator</option>{workspace.administrators.map(item=><option key={item.profile_id} value={item.profile_id}>{item.name} · {item.email}</option>)}</select></label>
     <label className="grid gap-2 text-sm font-semibold">Administrative role<select className={field} value={decision.role} onChange={e=>setDecision(v=>({...v,role:e.target.value}))}>{workspace.roles.map(role=><option key={role.role_key} value={role.role_key}>{role.label}</option>)}</select></label>
     <label className="grid gap-2 text-sm font-semibold">Decision<select className={field} value={decision.active?'activate':'deactivate'} onChange={e=>setDecision(v=>({...v,active:e.target.value==='activate'}))}><option value="activate">Activate role</option><option value="deactivate">Deactivate role</option></select></label>
     <label className="grid gap-2 text-sm font-semibold">Decision note<input required minLength={10} maxLength={500} className={field} placeholder="Approved scope and ticket reference" value={decision.note} onChange={e=>setDecision(v=>({...v,note:e.target.value}))}/></label>
     <button className={`${button} !border-navy !bg-navy !text-white`} disabled={busy||!decision.profile} type="submit">{busy?'Saving…':'Record role decision'}</button>
    </form>
   </div>
   <section className="space-y-3"><h4 className="font-serif font-semibold">Administrator readiness</h4>{workspace.administrators.map(item=><article key={item.profile_id} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">{item.name}</p><p className="mt-1 break-all text-sm text-slate-600">{item.email}</p></div><span className="text-xs font-semibold uppercase tracking-wider text-[#795b0c]">{item.access_status}</span></div><p className="mt-3 text-sm text-slate-600">{item.auth_user_id?'Login linked':'Invitation not linked'} · {item.email_confirmed?'Email confirmed':'Email not confirmed'} · {item.mfa_verified?'MFA verified':'MFA not verified'}</p>{item.access_status==='PENDING'&&item.auth_user_id&&<div className="mt-4 grid gap-3 border-t border-slate-200 pt-4"><label className="grid gap-2 text-sm font-semibold">Replacement-link reason<input className={field} minLength={10} maxLength={500} placeholder="Prior setup link expired or could not be completed" value={setupNotes[item.profile_id]||''} onChange={e=>setSetupNotes(values=>({...values,[item.profile_id]:e.target.value}))}/></label><button className={button} disabled={busy||(setupNotes[item.profile_id]||'').trim().length<10} onClick={()=>void resendSetup(item)}>Send replacement setup link</button><p className="text-sm leading-6 text-slate-600">Use only when the original signed link expired or failed. This does not activate the administrator or assign a role.</p></div>}</article>)}</section>
   <section className="space-y-3"><h4 className="font-serif font-semibold">Active assignments</h4>{!workspace.assignments.filter(item=>item.active).length&&<p className="text-sm text-slate-600">No active assignments were found. Apply the migration while the original administrator profile is active.</p>}{workspace.assignments.filter(item=>item.active).map(item=><article key={`${item.profile_id}-${item.role_key}`} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap justify-between gap-2"><p className="text-sm font-semibold">{item.name}</p><span className="text-xs font-semibold uppercase tracking-wider text-[#795b0c]">{workspace.roles.find(role=>role.role_key===item.role_key)?.label||item.role_key}</span></div><p className="mt-2 break-all text-sm text-slate-600">{item.email}</p><p className="mt-2 text-sm leading-6 text-slate-600">{item.assignment_note}</p></article>)}</section>
  </>}
  <p className="text-sm leading-7 text-slate-600">Do not reuse a caregiver, family, or facility account. The invited administrator must accept the invitation, enroll MFA, and then receive an explicit role assignment before access becomes active.</p>
 </section>;
}
