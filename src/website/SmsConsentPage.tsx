import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AppIcon } from '../AppIcon';
import { supabase } from '../lib/backend';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import './homepage.css';

type Purpose='ACCOUNT'|'SCHEDULE';
type Consent={purpose:Purpose;status:'GRANTED'|'REVOKED'};
type Workspace={name:string;phone_e164:string;consents:Consent[];suppressed:boolean;suppression_reason:string|null};
const wrap='mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-12';
const button='inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
const choices:[Purpose,string,string][]=[
 ['ACCOUNT','Account notices','Security, access, and general account updates are available in your secure workspace.'],
 ['SCHEDULE','Schedule notices','A schedule update is available in your secure workspace.'],
];
function message(error:unknown){return error&&typeof error==='object'&&'message'in error?String(error.message):'Unable to update SMS preferences. Please try again.';}

export function SmsConsentPage(){
 const [session,setSession]=useState<Session|null>(null),[workspace,setWorkspace]=useState<Workspace|null>(null);
 const [selected,setSelected]=useState<Record<Purpose,boolean>>({ACCOUNT:false,SCHEDULE:false});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(activeSession:Session|null){
  setLoading(true);setError('');setWorkspace(null);
  if(!activeSession){setLoading(false);return;}
  const result=await supabase.rpc('orellis_self_sms_workspace');
  if(result.error){setError('SMS preference management is not available yet. An administrator must apply the self-service consent migration.');setLoading(false);return;}
  const data=result.data as Workspace;setWorkspace(data);
  setSelected({ACCOUNT:data.consents.some(item=>item.purpose==='ACCOUNT'&&item.status==='GRANTED'),SCHEDULE:data.consents.some(item=>item.purpose==='SCHEDULE'&&item.status==='GRANTED')});
  setLoading(false);
 }
 useEffect(()=>{
  const previous=document.title;document.title='SMS Consent | Orellis Care Partners';
  let active=true;
  void supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);void load(data.session);}});
  const {data}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);void load(next);}});
  return()=>{active=false;data.subscription.unsubscribe();document.title=previous;};
 },[]);
 async function save(event:FormEvent){
  event.preventDefault();if(!workspace||busy)return;setBusy(true);setError('');setNotice('');
  try{
   for(const [purpose] of choices){
    const current=workspace.consents.some(item=>item.purpose===purpose&&item.status==='GRANTED');
    if(current===selected[purpose])continue;
    const result=await supabase.rpc('orellis_self_save_sms_consent',{consent_purpose:purpose,granted:selected[purpose]});
    if(result.error)throw result.error;
   }
   await load(session);setNotice('Your purpose-specific SMS choices were recorded. A prior STOP, carrier, or manual block remains in effect until it is validly cleared.');
  }catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 return <div className="orellis-website min-h-dvh bg-[#faf9f5] font-sans text-navy">
  <WebsiteHeader page="sms"/>
  <main id="website-main">
   <section className="border-b border-[#d9d0ba] bg-[#f0ecdf]"><div className={`${wrap} grid gap-8 py-12 lg:grid-cols-[1.1fr_.9fr] lg:items-end lg:py-16`}>
    <div><p className="text-sm font-semibold uppercase tracking-[.14em] text-[#795b16]">Optional communications</p><h1 className="mt-4 font-serif text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.08] tracking-[-.045em]">Orellis SMS consent</h1><p className="mt-6 max-w-3xl text-base leading-8 text-slate-700">Choose whether Orellis Care Partners may send general account notices and schedule notices to the phone associated with your authenticated profile. Each purpose is optional and controlled separately.</p></div>
    <div className="rounded-2xl border border-[#d5c8a5] bg-white p-5"><p className="flex items-start gap-3 text-sm font-semibold leading-7"><AppIcon name="shield" className="mt-1 shrink-0 text-[#795b16]"/>No diagnoses, medications, care notes, or other sensitive health information are included in SMS.</p></div>
   </div></section>
   <div className={`${wrap} grid items-start gap-8 py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)] lg:py-16`}>
    <section aria-labelledby="program-details"><h2 id="program-details" className="font-serif text-3xl font-semibold">Program disclosures</h2>
     <dl className="mt-6 divide-y divide-[#ded8c8] border-y border-[#ded8c8]">{[
      ['Program','Orellis Care Partners account and schedule notifications.'],
      ['Frequency','Message frequency varies based on account and schedule activity.'],
      ['Charges','Message and data rates may apply.'],
      ['Opt out','Reply STOP to opt out.'],
      ['Help','Reply HELP for help.'],
      ['Choice','Consent is not a condition of receiving care or services.'],
      ['Safety','SMS is not monitored for emergencies. Call 911 for emergencies.'],
     ].map(([term,detail])=><div key={term} className="grid gap-2 py-5 sm:grid-cols-[140px_1fr]"><dt className="text-sm font-semibold text-[#795b16]">{term}</dt><dd className="text-sm leading-7 text-slate-700">{detail}</dd></div>)}</dl>
     <p className="mt-6 text-sm leading-7 text-slate-600">Review the <a className="font-semibold underline decoration-[#C59B27] underline-offset-4" href="/website/terms">messaging terms</a> and <a className="font-semibold underline decoration-[#C59B27] underline-offset-4" href="/website/privacy">privacy notice</a>. For non-emergency help, use the <a className="font-semibold underline decoration-[#C59B27] underline-offset-4" href="/website#contact">agency-published contact information</a>.</p>
    </section>
    <section className="rounded-3xl border border-[#d5c8a5] bg-white p-6 shadow-sm sm:p-8" aria-labelledby="preferences">
     <p className="text-sm font-semibold uppercase tracking-[.14em] text-[#795b16]">Authenticated self-service</p><h2 id="preferences" className="mt-3 font-serif text-2xl font-semibold">Manage your choices</h2>
     {loading?<p role="status" className="mt-5 text-sm leading-7 text-slate-600">Checking your secure session…</p>:!session?<div className="mt-5"><p className="text-sm leading-7 text-slate-700">Sign in with your personal Orellis account, then return to this page. Anonymous visitors cannot submit a phone number or consent for another person.</p><a href="/workspace" className={`${button} mt-5 bg-navy text-white`}>Sign in to manage SMS consent<AppIcon name="arrow"/></a></div>:workspace?<form className="mt-6 space-y-5" onSubmit={save}>
      <div className="rounded-xl bg-[#f6f3eb] p-4"><p className="text-sm font-semibold">{workspace.name}</p><p className="mt-1 break-all text-sm text-slate-600">{workspace.phone_e164}</p><p className="mt-2 text-xs leading-5 text-slate-600">The phone stored on this signed-in account is used; this form cannot target another person.</p></div>
      <fieldset className="space-y-3"><legend className="text-sm font-semibold">Optional notice purposes</legend>{choices.map(([purpose,label,detail])=><label key={purpose} className="flex items-start gap-3 rounded-xl border border-slate-200 p-4"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={selected[purpose]} onChange={event=>setSelected(value=>({...value,[purpose]:event.target.checked}))}/><span><span className="block text-sm font-semibold">{label}</span><span className="mt-1 block text-sm leading-6 text-slate-600">{detail}</span></span></label>)}</fieldset>
      {workspace.suppressed&&<p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">Messaging is currently blocked ({workspace.suppression_reason}). Saving consent does not override a STOP, carrier, or manual suppression.</p>}
      <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-navy"/><span>I have reviewed the disclosures above and am choosing separately for each checked notice purpose.</span></label>
      <button disabled={busy} className={`${button} w-full bg-[#C59B27] text-navy disabled:cursor-wait disabled:opacity-60`}>{busy?'Saving choices…':'Save SMS preferences'}</button>
     </form>:null}
     {error&&<p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">{error}</p>}{notice&&<p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{notice}</p>}
    </section>
   </div>
  </main>
  <WebsiteFooter page="sms"/>
 </div>;
}
