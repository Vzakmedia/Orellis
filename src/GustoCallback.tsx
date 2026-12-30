import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';
import { projectId, publicAnonKey } from '../utils/supabase/info';

export function GustoCallback(){
  const [status,setStatus]=useState('Completing your secure Gusto connection…');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    void (async()=>{
      try{
        const query=new URLSearchParams(window.location.search),code=query.get('code'),state=query.get('state');
        const exchangeRedirectUri=`${window.location.origin}/gusto/callback`;
        if(query.get('error'))throw new Error('Gusto authorization was declined or could not be completed.');
        if(!code||!state)throw new Error('The Gusto callback is missing its authorization code or state.');
        const auth=await supabase.auth.getSession();
        if(!auth.data.session)throw new Error('Your Orellis administrator session is not available in this tab. Return to the signed-in Payroll page and start again.');
        const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/gusto`,{
          method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${auth.data.session.access_token}`},
          body:JSON.stringify({action:'callback',code,state,redirectUri:exchangeRedirectUri}),
        });
        const body=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(body.error==='not found'?'The current Gusto callback route is not deployed. Redeploy the Orellis Edge Function, then start a new authorization.':body.error||'The Gusto authorization could not be saved.');
        history.replaceState({},'',`/gusto/callback?connected=${encodeURIComponent(body.environment||'true')}`);
        if(active)setStatus('Gusto is connected. You can close this tab and refresh Payroll in Orellis.');
      }catch(reason){if(active)setError(reason instanceof Error?reason.message:'The Gusto authorization could not be completed.');}
    })();
    return()=>{active=false;};
  },[]);
  return <main className="flex min-h-dvh items-center justify-center bg-[#f4f6f9] p-5 font-sans text-navy"><section className="w-full max-w-xl space-y-5 rounded-3xl border border-[#d5c8a5] bg-white p-6 sm:p-8"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Orellis Care Partners</p><h1 className="font-serif text-3xl font-semibold">Gusto authorization</h1>{error?<><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-7 text-red-800">{error}</p><a className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold" href="/admin">Return to Orellis Administration</a></>:<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{status}</p>}<p className="text-sm leading-7 text-slate-600">No payroll is submitted by this authorization. Company selection, employee matching, payroll approval, and W-2 import remain separate guarded steps.</p></section></main>;
}
