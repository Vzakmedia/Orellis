import { useRef, useState, type FormEvent } from 'react';
import { AppIcon } from '../AppIcon';
import { projectId, publicAnonKey } from '../../utils/supabase/info';

const field='min-h-12 w-full rounded-xl border border-[#c9c1ae] bg-white px-4 py-3 text-base text-navy focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15';
const kinds=[['HOME_CARE','Home care inquiry'],['FACILITY_STAFFING','Facility staffing inquiry'],['CAREERS','Care professional opportunity'],['ACCOUNT_HELP','Existing account help'],['OTHER','Other general inquiry']];
export function WebsiteInquiryForm(){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),request=useRef(crypto.randomUUID());
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  const form=event.currentTarget,values=new FormData(form);
  const payload={requestId:request.current,name:String(values.get('name')||'').trim(),email:String(values.get('email')||'').trim(),kind:String(values.get('kind')||''),message:String(values.get('message')||'').trim(),privacyAccepted:values.get('privacy')==='on',website:String(values.get('website')||'')};
  try{
   const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/email/contact`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(typeof body.error==='string'?body.error:'The inquiry service is unavailable.');
   setNotice(`${body.message} Reference: ${body.reference}.`);form.reset();request.current=crypto.randomUUID();
  }catch(cause){setError(cause instanceof Error&&cause.name!=='TimeoutError'?cause.message:'The inquiry service did not respond. Use the published phone or email instead.');}
  finally{setBusy(false);}
 }
 return <form className="mt-6 space-y-4 border-t border-[#e4dfd2] pt-6" onSubmit={submit}>
  <div><h4 className="font-serif text-lg font-semibold">Send a general inquiry</h4><p className="mt-2 text-sm leading-6 text-slate-600">This sends an email to Orellis after saving a reference. It does not book care, reserve staff, or guarantee a response.</p></div>
  <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-sm font-semibold">Your name<input className={field} name="name" autoComplete="name" required minLength={2} maxLength={100}/></label><label className="grid gap-2 text-sm font-semibold">Reply email<input className={field} name="email" type="email" autoComplete="email" required maxLength={254}/></label></div>
  <label className="grid gap-2 text-sm font-semibold">What can we help with?<select className={field} name="kind" required defaultValue=""><option value="" disabled>Choose an inquiry type</option>{kinds.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  <label className="grid gap-2 text-sm font-semibold">General message<textarea className={field} name="message" required minLength={20} maxLength={1500} rows={5}/><span className="font-normal leading-6 text-slate-600">Do not include patient names, diagnoses, medications, medical records, Social Security numbers, or urgent care requests.</span></label>
  <label className="sr-only" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
  <label className="flex items-start gap-3 text-sm leading-6"><input name="privacy" type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-navy"/><span>I am sending a general inquiry without sensitive health information and have reviewed the <a href="/website/privacy" className="font-semibold underline decoration-[#C59B27] underline-offset-4">privacy notice</a>.</span></label>
  <button className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-sm font-semibold text-white disabled:cursor-wait disabled:bg-[#52647b]" disabled={busy}>{busy?'Submitting securely…':<>Send general inquiry<AppIcon name="arrow"/></>}</button>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900">{error}</p>}{notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{notice}</p>}
 </form>;
}
