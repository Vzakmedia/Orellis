import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase, useBackend } from './lib/backend';
export function FirstSignInGate({children}:{children:ReactNode}){
 const cloud=useBackend();
 const applies=!!cloud.session?.user.app_metadata?.orellis_onboarding&&cloud.mode!=='demo';
 const [required,setRequired]=useState(true),[checking,setChecking]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState('');
 const userId=cloud.session?.user.id||'',currentUser=useRef(userId);
 currentUser.current=userId;
 const [checkedUser,setCheckedUser]=useState('');
 async function check(){
  const requestedUser=userId;
  setChecking(true);setError('');
  const result=await supabase.rpc('orellis_password_setup_required');
  if(currentUser.current!==requestedUser)return;
  if(result.error){setError('Password setup status could not be verified. Ask your administrator to check the onboarding migration.');setRequired(true);}
  else setRequired(result.data!==false);
  setCheckedUser(requestedUser);
  setChecking(false);
 }
 useEffect(()=>{if(applies)void check();},[applies,cloud.session?.user.id]);
 if(!applies||!required&&!checking&&checkedUser===userId)return <>{children}</>;
 const field='min-h-12 w-full rounded-xl border border-slate-300 p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14]';
 return <main className="flex min-h-dvh items-center justify-center bg-[#f4f6f9] p-5 font-sans text-navy"><section className="w-full max-w-lg space-y-5 rounded-3xl border border-[#d5c8a5] bg-white p-6 sm:p-8"><p className="text-sm font-semibold text-[#795b16]">WELCOME TO ORELLIS</p><h1 className="font-serif text-3xl font-semibold">Make your password your own.</h1><p className="text-sm leading-7 text-slate-600">Replace your temporary password before opening your workspace. Your agency role and access approval remain separate from password setup.</p>
  {checking||checkedUser!==userId?<p role="status">Checking password setup…</p>:<form className="space-y-4" onSubmit={async e=>{
   e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{
    if(password!==repeat)throw new Error('Passwords do not match.');
    if(password.length<12)throw new Error('Use at least 12 characters.');
    const result=await supabase.auth.updateUser({password});if(result.error)throw new Error(result.error.message);
    setPassword('');setRepeat('');
    const status=await supabase.rpc('orellis_password_setup_required');if(status.error||status.data!==false)throw new Error('Password update returned, but setup completion could not be verified. Contact your administrator before continuing.');
    await supabase.auth.refreshSession();cloud.retryAccess();setRequired(false);
   }catch(e){setError(e instanceof Error?e.message:'Password setup failed. Try again.');}finally{setBusy(false);}
  }}>
   <label className="grid gap-2 text-sm font-semibold">New password · 12+ characters<input autoComplete="new-password" required type="password" minLength={12} maxLength={128} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)} className={field}/></label>
   <label className="grid gap-2 text-sm font-semibold">Confirm new password<input autoComplete="new-password" required type="password" minLength={12} maxLength={128} disabled={busy} value={repeat} onChange={e=>setRepeat(e.target.value)} className={field}/></label>
   <button disabled={busy} className="min-h-12 w-full rounded-xl bg-navy px-4 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-[#946e14]" type="submit">{busy?'Updating password…':'Set my password & continue'}</button>
  </form>}
  {error&&<p role="alert" className="text-sm leading-7 text-red-800">{error}</p>}
  <div className="flex flex-wrap gap-3"><button type="button" disabled={busy||checking} onClick={()=>void check()} className="min-h-11 rounded-lg px-2 text-sm font-semibold underline">Check setup again</button><button type="button" disabled={busy} onClick={()=>void cloud.signOut().catch(()=>setError('Sign-out failed. Check your connection.'))} className="min-h-11 rounded-lg px-2 text-sm font-semibold underline">Sign out</button></div>
 </section></main>;
}
