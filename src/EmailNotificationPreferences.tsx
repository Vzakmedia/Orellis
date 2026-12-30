import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';

type Purpose='ACCOUNT'|'SCHEDULE';
type Workspace={email:string;preferences:{purpose:Purpose;status:string}[]};
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:opacity-60';
export function EmailNotificationPreferences(){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[selected,setSelected]=useState<Record<Purpose,boolean>>({ACCOUNT:false,SCHEDULE:false});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){
  setLoading(true);const result=await supabase.rpc('orellis_self_email_workspace');
  if(result.error)setError('Email notification preferences are not configured yet.');else{const data=result.data as Workspace;setWorkspace(data);setSelected({ACCOUNT:data.preferences.some(p=>p.purpose==='ACCOUNT'&&p.status==='GRANTED'),SCHEDULE:data.preferences.some(p=>p.purpose==='SCHEDULE'&&p.status==='GRANTED')});setError('');}
  setLoading(false);
 }
 useEffect(()=>{void load();},[]);
 async function save(){
  if(!workspace)return;setBusy(true);setError('');setNotice('');
  try{
   for(const purpose of ['ACCOUNT','SCHEDULE'] as Purpose[]){const current=workspace.preferences.some(p=>p.purpose===purpose&&p.status==='GRANTED');if(current===selected[purpose])continue;const result=await supabase.rpc('orellis_self_save_email_preference',{email_purpose:purpose,granted:selected[purpose]});if(result.error)throw result.error;}
   await load();setNotice('Your optional operational email preferences were saved.');
  }catch(cause){setError(cause instanceof Error?cause.message:'Email preferences could not be saved.');}finally{setBusy(false);}
 }
 return <section className="space-y-4 rounded-[20px] border border-slate-200 bg-white p-4 sm:p-5"><div><h2 className="font-serif text-base font-semibold">Email notifications</h2><p className="mt-1 text-sm leading-6 text-slate-600">Optional account and schedule notices contain no medical details and direct you to sign in securely. Schedule notices include new eligible shifts, assignments, reminders, shift starts, coverage changes, clock-ins, clock-outs, and approved hours when relevant to your account. Authentication emails for invitations, verification, and password resets are separate security messages.</p></div>
  {loading?<p role="status" className="text-sm text-slate-600">Loading email preferences…</p>:workspace&&<><p className="break-all rounded-xl bg-slate-50 p-3 text-sm">{workspace.email}</p>{([['ACCOUNT','Account notices'],['SCHEDULE','All schedule & shift activity']] as [Purpose,string][]).map(([purpose,label])=><label key={purpose} className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" checked={selected[purpose]} onChange={event=>setSelected(value=>({...value,[purpose]:event.target.checked}))} className="mt-1 h-5 w-5 shrink-0 accent-navy"/><span><strong>{label}</strong><br/><span className="text-slate-600">Email me when a general {purpose==='ACCOUNT'?'account':'schedule or shift activity'} update is available in my secure workspace.</span></span></label>)}<button className={`${button} !border-navy !bg-navy !text-white`} disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save email preferences'}</button></>}
  {error&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-900">{notice}</p>}
 </section>;
}
