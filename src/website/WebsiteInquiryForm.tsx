import { useRef, useState, type FormEvent } from 'react';
import { AppIcon } from '../AppIcon';
import { projectId, publicAnonKey } from '../../utils/supabase/info';

const field='min-h-11 w-full rounded-lg border border-[#c9c1ae] bg-white px-3 py-2 text-base text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy';
const unavailable='Online enquiries are unavailable right now. Please use the email or phone link above.';
const liveContact='https://www.orellis.org/website#contact';
const kinds=[['HOME_CARE','Home care inquiry'],['FACILITY_STAFFING','Facility staffing inquiry'],['CAREERS','Care professional opportunity'],['ACCOUNT_HELP','Existing account help'],['OTHER','Other general inquiry']];
const pathwayKinds=new Map([['home-care','HOME_CARE'],['facility-staffing','FACILITY_STAFFING'],['careers','CAREERS']]);
export function WebsiteInquiryForm(){
 const context=new URLSearchParams(window.location.search).get('inquiry')||'';
 const defaultKind=pathwayKinds.get(context)||'';
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),request=useRef(crypto.randomUUID());
 const [originBlocked,setOriginBlocked]=useState(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');setOriginBlocked(false);
  const form=event.currentTarget,values=new FormData(form);
  const payload={requestId:request.current,name:String(values.get('name')||'').trim(),email:String(values.get('email')||'').trim(),kind:String(values.get('kind')||''),message:String(values.get('message')||'').trim(),privacyAccepted:values.get('privacy')==='on',website:String(values.get('website')||''),pathway:defaultKind?context:'general'};
  try{
   const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/inquiries`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${publicAnonKey}`},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
   const body=await response.json().catch(()=>({}));
   const reference=typeof body?.reference==='string'&&body.reference===payload.requestId?` Reference: ${body.reference}.`:'';
   if(!response.ok){
    if(response.status===403&&body?.error==='This inquiry must be submitted from the Orellis website.'){
     setOriginBlocked(true);return;
    }
    const message=typeof body?.error==='string'&&response.status!==401?body.error:unavailable;
    const fallback=response.status>=500?' Your entries are still in the form. Please use the email or phone link above to contact Orellis.':'';
    setError(`${message}${fallback}${reference}`);return;
   }
   if(!reference||typeof body?.message!=='string'){setError(unavailable);return;}
   setNotice(`${body.message}${reference}`);form.reset();request.current=crypto.randomUUID();
  }catch{setError(unavailable);}
  finally{setBusy(false);}
 }
 return <form className="space-y-3 border-t border-[#e4dfd2] pb-4 pt-3" onSubmit={submit}>
  <p className="text-sm leading-6 text-slate-700">This form is for general enquiries only. It does not book care or reserve staff.</p>
  <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-sm font-semibold">Your name<input className={field} name="name" autoComplete="name" required minLength={2} maxLength={100}/></label><label className="grid gap-2 text-sm font-semibold">Reply email<input className={field} name="email" type="email" autoComplete="email" required maxLength={254}/></label></div>
  <label className="grid gap-2 text-sm font-semibold">What can we help with?<select className={field} name="kind" required defaultValue={defaultKind}><option value="" disabled>Choose an inquiry type</option>{kinds.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  <label className="grid gap-2 text-sm font-semibold">General message<textarea className={field} name="message" required minLength={20} maxLength={1500} rows={3}/><span className="font-normal leading-6 text-slate-700">Do not include patient names, diagnoses, medications, medical records, Social Security numbers, or urgent care requests.</span></label>
  <label className="sr-only" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
  <label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input name="privacy" type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-navy"/><span>I am sending a general enquiry without sensitive health information and have reviewed the <a href="/website/privacy" className="font-semibold underline decoration-[#C59B27] underline-offset-4">privacy notice</a>.</span></label>
  <button className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:bg-[#52647b] sm:w-auto" disabled={busy}>{busy?'Sending enquiry…':<>Send enquiry<AppIcon name="arrow" className="!h-4 !w-4"/></>}</button>
  {originBlocked&&<div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
   {window.location.origin===new URL(liveContact).origin
    ? <p role="alert">The enquiry service isn’t accepting messages from this site right now. Nothing was sent. Please use the email or phone link above.</p>
    : <><p role="alert">This version of the site can’t send enquiries. Nothing was sent. Submit from the live Orellis site or use the email link above.</p><a href={liveContact} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Open live contact page (new tab)</a></>}
  </div>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">{error}</p>}{notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{notice}</p>}
 </form>;
}
