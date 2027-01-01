import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AppIcon } from './AppIcon';
import { AnimatedBrandMark } from './BrandMark';
import { supabase, useBackend } from './lib/backend';
import { isStandaloneWebApp } from './lib/pwa-install';
import { PublicWebsiteLink } from './website/PublicWebsiteLink';
import './login-motion.css';

const focus='focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2';
const input=`min-h-14 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-base text-navy placeholder:text-slate-500 transition-colors hover:border-slate-400 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15 disabled:bg-slate-50 ${focus}`;
const primary=`flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-navy px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#173b65] disabled:cursor-wait disabled:bg-[#52647b] ${focus}`;
const secondary=`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-center text-sm font-semibold leading-5 text-navy hover:border-navy hover:bg-slate-50 ${focus}`;
type Method='password'|'link';

function LoginBrand(){
 return <PublicWebsiteLink className={`inline-flex min-h-11 items-center gap-3 rounded-xl ${focus}`} aria-label="Orellis Care Partners website">
  <AnimatedBrandMark size={76}/>
 </PublicWebsiteLink>;
}
function CareNetwork(){
 return <div className="relative mx-auto mt-9 w-full max-w-md" aria-hidden="true">
  <svg viewBox="0 0 440 190" className="block w-full" fill="none"><path d="M38 145C100 145 100 43 220 43s120 102 182 102" stroke="#59728c" strokeWidth="1.5"/><path d="M38 145c65 0 110 38 182 0s120-65 182 0" stroke="#C59B27" strokeWidth="2"/><path d="M220 44v101" stroke="#59728c" strokeDasharray="4 6"/>{[{x:38,y:145},{x:220,y:43},{x:402,y:145}].map(({x,y})=><g key={x}><circle cx={x} cy={y} r="28" fill="#173b5d" stroke="#708499"/><circle cx={x} cy={y} r="5" fill="#e8cb7c"/></g>)}<circle cx="220" cy="145" r="33" fill="#0A2240" stroke="#C59B27"/><path d="M208 138c3-4 8-4 12 1 4-5 9-5 12-1 5 7-12 16-12 16s-17-9-12-16" stroke="#efd895" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
  <div className="grid grid-cols-3 gap-2 text-center text-sm font-medium text-slate-200"><span>Families</span><span>Care professionals</span><span>Facility partners</span></div>
 </div>;
}
export function PublicLogin({announcement,installation,onIntroduction}:{announcement?:ReactNode;installation?:ReactNode;onIntroduction?:()=>void}){
 const cloud=useBackend(),id=useId();
 const [method,setMethod]=useState<Method>('password'),[recovery,setRecovery]=useState(false),[showPassword,setShowPassword]=useState(false);
 const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [privacy,setPrivacy]=useState(false),working=useRef(false),feedback=useRef<HTMLDivElement>(null),emailInput=useRef<HTMLInputElement>(null);
 const installDialog=useRef<HTMLDialogElement>(null),installTrigger=useRef<HTMLButtonElement>(null),installClose=useRef<HTMLButtonElement>(null);
 const showInstall=Boolean(installation)&&(typeof document==='undefined'||(document.documentElement.dataset.orellisNative!=='true'&&!isStandaloneWebApp()));
 const [reducedMotion,setReducedMotion]=useState(false),[pageVisible,setPageVisible]=useState(true);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReducedMotion(preference.matches),visibility=()=>setPageVisible(!document.hidden);
  update();visibility();preference.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 const accessPending=!!cloud.session&&!cloud.ready;
 useEffect(()=>{const previous=document.title;document.title='Sign in | Orellis Care Partners';return()=>{document.title=previous;};},[]);
 useEffect(()=>{if(error)feedback.current?.focus();},[error]);
 function changeMethod(next:Method){setMethod(next);setRecovery(false);setError('');setNotice('');setShowPassword(false);}
 async function submit(form:HTMLFormElement){
  if(working.current)return;working.current=true;setBusy(true);setError('');setNotice('');
  try{
   const address=email.trim();
   if(recovery){
    const result=await supabase.auth.resetPasswordForEmail(address,{redirectTo:`${location.origin}/auth/complete`});
    if(result.error)throw result.error;
    setNotice('If an account is registered with this email, you’ll receive a password-reset link. Check your inbox and spam folder.');
   }else if(method==='link'){
    const result=await supabase.auth.signInWithOtp({email:address,options:{shouldCreateUser:false,emailRedirectTo:`${location.origin}/`}});
    if(result.error)throw result.error;
    setNotice('If you have an invited account, a sign-in link will arrive by email. Open it in this browser to continue.');
   }else{
    const password=String(new FormData(form).get('password')||'');
    const result=await supabase.auth.signInWithPassword({email:address,password});
    if(result.error)throw result.error;
    form.querySelector<HTMLInputElement>('input[name="password"]')?.blur();
    setNotice('Signed in. Opening your assigned workspace…');
   }
  }catch{
   setError(recovery||method==='link'?'We couldn’t send your request. Please check your connection and try again shortly.':'We couldn’t sign you in. Check your email and password, confirm any invitation email, and try again.');
  }finally{working.current=false;setBusy(false);}
 }
 const disabled=busy||cloud.loading;
 return <div className="orellis-login min-h-dvh w-full bg-white font-sans text-navy" data-login-motion={reducedMotion||!pageVisible?'paused':'playing'}>
  <a href={`#${id}-sign-in`} className={`sr-only z-50 rounded-lg bg-white px-4 py-3 text-sm font-semibold focus:not-sr-only focus:fixed focus:left-4 focus:top-4 ${focus}`}>Skip to sign in</a>
  <div className="grid min-h-dvh lg:grid-cols-[1.04fr_1fr]">
   <aside className="relative hidden flex-col overflow-hidden bg-navy px-10 py-8 text-white lg:flex xl:px-16 2xl:px-24">
    <svg className="login-watermark pointer-events-none absolute -right-72 -top-44 h-[760px] w-[760px] text-[#23415f]" viewBox="0 0 760 760" fill="none" aria-hidden="true" focusable="false"><circle cx="380" cy="380" r="280" stroke="currentColor"/><circle cx="380" cy="380" r="340" stroke="currentColor"/><path d="M90 600C230 650 280 30 660 180" stroke="#806f3b" strokeWidth="1.5"/><path className="login-watermark-trace" pathLength="1" strokeDasharray=".12 .88" d="M90 600C230 650 280 30 660 180" stroke="#e8cb7c" strokeWidth="2"/></svg>
    <div className="relative"><LoginBrand/></div>
    <div className="relative my-auto max-w-xl py-12 xl:py-16"><div className="mb-7 flex items-center gap-3"><span className="h-px w-8 bg-[#e8cb7c]"/><p className="text-sm font-semibold uppercase tracking-[.18em] text-[#e8cb7c]">Your calling. Connected.</p></div><h1 className="font-serif text-[clamp(2.75rem,4.2vw,4.75rem)] font-semibold leading-[1.1] tracking-[-.04em]">Care connects us.<br/><span className="text-[#e8cb7c]">Orellis brings<br/>it together.</span></h1><p className="mt-7 max-w-md text-base leading-8 text-slate-200">A dedicated workspace for the people giving care, the families receiving it, and the partners making it possible.</p><CareNetwork/></div>
    <div className="relative flex flex-wrap items-center justify-between gap-4 border-t border-[#35516e] pt-6 text-sm text-slate-200"><span>Serving communities across Maryland.</span><span>Care, with purpose.</span></div>
   </aside>
   <div className="flex min-w-0 flex-col">
    <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-[max(20px,env(safe-area-inset-top))] sm:px-10 lg:justify-end lg:pt-8"><div className="lg:hidden"><LoginBrand/></div><PublicWebsiteLink className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-600 ${focus}`}>Visit our website<AppIcon name="arrow" className="!h-4 !w-4"/></PublicWebsiteLink></header>
    <main id={`${id}-sign-in`} tabIndex={-1} className="flex flex-1 flex-col justify-center px-5 py-8 outline-none sm:px-10 lg:py-10">
     <div className="mx-auto w-full max-w-[440px]">
     <section aria-labelledby={`${id}-welcome`} className="relative mb-7 overflow-hidden rounded-2xl border border-[#294560] bg-navy p-5 text-white sm:p-6">
      <svg viewBox="0 0 240 180" fill="none" aria-hidden="true" focusable="false" className="login-watermark login-watermark-small pointer-events-none absolute -right-10 -top-14 h-44 w-60"><circle cx="160" cy="60" r="65" stroke="#43607b"/><circle cx="160" cy="60" r="100" stroke="#35516e"/><path d="M15 145C85 175 120 15 235 50" stroke="#C59B27" strokeWidth="1.5"/><path className="login-watermark-trace" pathLength="1" strokeDasharray=".12 .88" d="M15 145C85 175 120 15 235 50" stroke="#efd58d" strokeWidth="2"/></svg>
      <div className="relative">
       <div className="mb-5 flex items-center gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#61704c] bg-[#173451] text-[#efd58d]"><AppIcon name={recovery?'lock':'heart'}/></span><p className="text-sm font-semibold uppercase leading-6 tracking-[.12em] text-[#efd58d]">Your Orellis workspace</p></div>
       <h2 id={`${id}-welcome`} className="font-serif text-[32px] font-bold leading-tight tracking-[-.035em] sm:text-4xl">{recovery?'Let’s get you back in.':'Welcome back.'}</h2>
       <p className="mt-3 text-sm leading-7 text-slate-200">{recovery?'Enter your account email and we’ll send instructions to reset your password.':'Sign in to access your schedule, care records, and account. Your assigned role takes you to the right place.'}</p>
       {!recovery&&<div aria-hidden="true" className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-[#35516e] pt-4">{[{icon:'Shifts',label:'Schedule'},{icon:'heart',label:'Care records'},{icon:'Profile',label:'Account'}].map(item=><span key={item.label} className="inline-flex items-center gap-2 text-sm text-slate-200"><AppIcon name={item.icon} className="!h-4 !w-4 text-[#efd58d]"/>{item.label}</span>)}</div>}
      </div>
     </section>
     {accessPending?<section className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5"><AppIcon name="lock" className="!h-7 !w-7 text-[#795b0c]"/><h3 className="font-serif text-lg font-semibold">{cloud.loading?'Opening your workspace…':'Signed in — workspace refresh needed'}</h3><p role="status" className="text-sm leading-7 text-slate-600">{cloud.loading?'We’re checking access for your signed-in account.':'Your account is still signed in. Retry the workspace refresh; if access remains unavailable, contact Orellis to verify the profile link and active status.'}</p>{cloud.error&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">{cloud.error}</p>}<div className="flex flex-wrap gap-2"><button type="button" disabled={cloud.loading} className={`min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-60 ${focus}`} onClick={cloud.retryAccess}>Try workspace again</button><button type="button" className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${focus}`} onClick={()=>{void cloud.signOut().catch(()=>setError('We couldn’t sign you out. Check your connection and try again.'));}}>Use another account</button></div></section>:<>
      {!recovery&&<div role="tablist" aria-label="Sign-in method" className="mb-7 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1" onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?'password':e.key==='End'?'link':method==='password'?'link':'password';changeMethod(next);document.getElementById(`${id}-${next}-tab`)?.focus();}}>{([{value:'password',label:'Password',icon:'lock'},{value:'link',label:'Email link',icon:'mail'}]as const).map(item=><button key={item.value} id={`${id}-${item.value}-tab`} type="button" role="tab" aria-selected={method===item.value} aria-controls={`${id}-panel`} tabIndex={method===item.value?0:-1} disabled={busy} onClick={()=>changeMethod(item.value)} className={`flex min-h-12 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors ${focus} ${method===item.value?'bg-white text-navy shadow-sm ring-1 ring-slate-200':'text-slate-600 hover:text-navy'}`}><AppIcon name={item.icon} className="!h-4 !w-4"/>{item.label}</button>)}</div>}
      <div id={`${id}-panel`} role={recovery?undefined:'tabpanel'} aria-labelledby={recovery?undefined:`${id}-${method}-tab`}>
       <form onSubmit={e=>{e.preventDefault();void submit(e.currentTarget);}} className="space-y-5" aria-busy={busy}>
        <label className="grid gap-2 text-sm font-semibold" htmlFor={`${id}-email`}>Email address<span className="relative block"><AppIcon name="mail" className="pointer-events-none absolute left-4 top-[18px] text-slate-500"/><input ref={emailInput} id={`${id}-email`} name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder="you@example.com" required disabled={disabled} value={email} onChange={e=>{setEmail(e.target.value);setError('');setNotice('');}} className={input} aria-invalid={!!error} aria-describedby={error?`${id}-error`:undefined}/></span></label>
        {method==='password'&&!recovery&&<div><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><label className="text-sm font-semibold" htmlFor={`${id}-password`}>Password</label><button type="button" disabled={busy} className={`-my-2 min-h-11 rounded-lg px-1 text-sm font-semibold text-[#795b0c] ${focus}`} onClick={()=>{setRecovery(true);setError('');setNotice('');setShowPassword(false);emailInput.current?.focus();}}>Forgot password?</button></div><div className="relative"><AppIcon name="lock" className="pointer-events-none absolute left-4 top-[18px] text-slate-500"/><input id={`${id}-password`} name="password" type={showPassword?'text':'password'} autoComplete="current-password" required maxLength={256} placeholder="Enter your password" disabled={disabled} className={`${input} !pr-20`} aria-invalid={!!error} aria-describedby={error?`${id}-error`:undefined}/><button aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} type="button" onClick={()=>setShowPassword(value=>!value)} className={`absolute right-1 top-1 flex h-12 min-w-16 items-center justify-center rounded-lg px-2 text-sm font-semibold text-slate-600 ${focus}`}>{showPassword?'Hide':'Show'}</button></div></div>}
        <button className={primary} type="submit" disabled={disabled}>{busy?<><svg aria-hidden="true" className="h-5 w-5 motion-safe:animate-spin" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeDasharray="40 20"/></svg>{recovery?'Sending instructions…':method==='link'?'Requesting your link…':'Signing in…'}</>:cloud.loading?'Checking your session…':<>{recovery?'Send reset instructions':method==='link'?'Email me a sign-in link':'Sign in'}<AppIcon name="arrow"/></>}</button>
        {recovery&&<button type="button" disabled={busy} className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold ${focus}`} onClick={()=>{setRecovery(false);setError('');setNotice('');}}>Back to sign in</button>}
       </form>
      </div>
     </>}
     {error&&<div ref={feedback} tabIndex={-1} role="alert" id={`${id}-error`} className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900 outline-none">{error}</div>}
     {notice&&<div role="status" className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900"><AppIcon name="check" className="mt-0.5"/><p>{notice}</p></div>}
     <div className="mt-6 flex items-start gap-2 text-sm leading-6 text-slate-600"><AppIcon name="lock" className="mt-0.5 !h-4 !w-4"/><p>Your account. Your assigned access.<br/>Use your personal login on a trusted device.</p></div>
     <div className="mt-8 border-t border-slate-200 pt-5"><p className="text-sm leading-7 text-slate-600">Need an account or help signing in? <PublicWebsiteLink sitePath="/website#contact" className={`inline-flex min-h-11 items-center rounded-md font-semibold text-navy underline decoration-[#C59B27] underline-offset-4 ${focus}`}>Contact Orellis</PublicWebsiteLink></p></div>
     {(onIntroduction||showInstall)&&<div className="mt-3 flex items-stretch gap-2">
      {onIntroduction&&<button type="button" onClick={onIntroduction} className={secondary}>Back to introduction</button>}
      {showInstall&&<button type="button" ref={installTrigger} aria-haspopup="dialog" aria-controls={`${id}-install-dialog`} className={secondary} onClick={()=>{
       installDialog.current?.showModal();
       installClose.current?.focus({preventScroll:true});
      }}>Install web app</button>}
     </div>}
     {showInstall&&<dialog id={`${id}-install-dialog`} ref={installDialog} aria-label="Install the Orellis web app" onClose={()=>installTrigger.current?.focus({preventScroll:true})} onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}} className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-0 text-navy shadow-xl backdrop:bg-navy/55">
      <button type="button" ref={installClose} onClick={()=>installDialog.current?.close()} aria-label="Close installation instructions" className={`absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white ${focus}`}><AppIcon name="close" /></button>
      {installation}
     </dialog>}
     {announcement}
     </div>
    </main>
    <footer className="flex flex-wrap items-center justify-between gap-2 px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5 text-sm text-slate-600 sm:px-10"><span>© {new Date().getFullYear()} Orellis Care Partners</span><button type="button" aria-expanded={privacy} aria-controls={`${id}-privacy`} onClick={()=>setPrivacy(value=>!value)} className={`min-h-11 rounded-lg px-1 text-sm ${focus}`}>Privacy & access</button>{privacy&&<p id={`${id}-privacy`} className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6">Your agency-assigned permissions determine the records you can access. Do not share your login. Contact Orellis for its privacy notice, account-access questions, or to report a concern.</p>}</footer>
   </div>
  </div>
 </div>;
}
