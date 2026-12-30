import { useState } from 'react';
import { supabase } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';

type Result={provider:string;connected:boolean;mode:string;detail:string};
const button='min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:opacity-60';

export function ProviderReadiness(){
 const [results,setResults]=useState<Record<string,Result>>({}),[busy,setBusy]=useState(''),[error,setError]=useState('');
 async function check(provider:'resend'|'stripe'|'gusto'){
  setBusy(provider);setError('');
  try{
   const session=(await supabase.auth.getSession()).data.session;if(!session)throw new Error('Sign in again.');
   const path=provider==='gusto'?'gusto':'provider-readiness';
   const body=provider==='gusto'?{action:'check'}:{provider};
   const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/${path}`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify(body)});
   const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||'Provider diagnostic failed.');
   const result:Result=provider==='gusto'
    ?{provider:'Gusto',connected:true,mode:payload.environment||'sandbox',detail:payload.message}
    :payload;
   setResults(current=>({...current,[provider]:result}));
  }catch(cause){setError(cause instanceof Error?cause.message:'Provider diagnostic failed.');}
  finally{setBusy('');}
 }
 return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5" aria-label="External provider readiness">
  <div><p className="text-xs font-semibold uppercase tracking-widest text-[#795b0c]">Non-destructive diagnostics</p><h3 className="mt-2 font-serif text-xl font-semibold">External provider readiness</h3><p className="mt-2 text-sm leading-7 text-slate-600">These checks authenticate configured test or sandbox connections only. They do not send email, run payroll, create invoices, charge a card, or confirm end-user delivery.</p></div>
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  <div className="grid gap-3 lg:grid-cols-3">{([
   ['resend','Resend','Checks the API key and orellis.org domain status without sending.'],
   ['stripe','Stripe','Requires an sk_test_ key and reads the test account only.'],
   ['gusto','Gusto','Uses the saved encrypted connection to read sandbox company identity.'],
  ] as const).map(([key,label,detail])=><article key={key} className="rounded-xl border border-slate-200 p-4"><h4 className="font-semibold">{label}</h4><p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{detail}</p>{results[key]&&<p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm leading-6 text-emerald-900"><strong>{results[key].mode}:</strong> {results[key].detail}</p>}<button className={`${button} mt-4 w-full`} disabled={Boolean(busy)} onClick={()=>void check(key)}>{busy===key?'Checking…':`Check ${label}`}</button></article>)}</div>
  <p className="text-xs leading-5 text-slate-500">Record screenshots or provider dashboard references in the organization’s private compliance system. Do not paste API keys, tokens, patient details, or employee tax data into test evidence.</p>
 </section>;
}
