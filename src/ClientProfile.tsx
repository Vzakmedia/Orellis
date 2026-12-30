import { useEffect, useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { supabase } from './lib/backend';
import { photoBlob } from './ProfileSettings';
import { CardWatermark } from './WorkspaceCardMotion';
import migration from '../supabase/migrations/20261214000000_care_recipient_profiles.sql?raw';

type RecipientProfile={id:string;client_name:string;preferred_name:string;about_me:string;avatar_path:string|null;client_profile_revision:number};
const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-gold disabled:bg-slate-100';
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60';
const msg=(value:unknown)=>value&&typeof value==='object'&&'message' in value?String(value.message):'Unable to update the care-recipient profile.';

export function ClientProfile({clientId,onChanged}:{clientId?:string;onChanged?:()=>void}){
 const [profiles,setProfiles]=useState<RecipientProfile[]>([]),[selected,setSelected]=useState(clientId||''),[draft,setDraft]=useState<RecipientProfile|null>(null);
 const [photo,setPhoto]=useState<File|null>(null),[preview,setPreview]=useState(''),[savedImage,setSavedImage]=useState('');
 const [remove,setRemove]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[open,setOpen]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 async function hydrate(profile:RecipientProfile){
  setDraft({...profile});setSelected(profile.id);setPhoto(null);setPreview('');setRemove(false);setSavedImage('');
  if(profile.avatar_path){const result=await supabase.storage.from('profile-photos').createSignedUrl(profile.avatar_path,3600);if(!result.error)setSavedImage(result.data.signedUrl);}
 }
 async function load(){
  setLoading(true);setError('');
  const result=await supabase.rpc('orellis_client_profiles');
  if(result.error)setError(msg(result.error));else{
   const rows=Array.isArray(result.data)?result.data as RecipientProfile[]:[];
   const available=clientId?rows.filter(row=>row.id===clientId):rows;setProfiles(available);
   const next=available.find(row=>row.id===(clientId||selected))||available[0];if(next)await hydrate(next);else setDraft(null);
  }
  setLoading(false);
 }
 useEffect(()=>{void load();},[clientId]);
 useEffect(()=>{if(!photo){setPreview('');return;}let active=true,url='';void photoBlob(photo).then(blob=>{url=URL.createObjectURL(blob);if(active)setPreview(url);else URL.revokeObjectURL(url);}).catch(e=>setError(msg(e)));return()=>{active=false;if(url)URL.revokeObjectURL(url);};},[photo]);
 async function save(event:React.FormEvent){
  event.preventDefault();if(!draft||busy)return;setBusy(true);setError('');setNotice('');let uploaded='',committed=false;
  try{
   const session=(await supabase.auth.getSession()).data.session;if(!session)throw new Error('Sign in again before saving.');
   let avatar=remove?null:draft.avatar_path;
   if(photo){const blob=await photoBlob(photo);uploaded=`${session.user.id}/clients/${draft.id}/${crypto.randomUUID()}.jpg`;const result=await supabase.storage.from('profile-photos').upload(uploaded,blob,{contentType:'image/jpeg',upsert:false});if(result.error)throw result.error;avatar=uploaded;}
   const result=await supabase.rpc('orellis_save_client_profile',{target:draft.id,details:{preferred_name:draft.preferred_name.trim(),about_me:draft.about_me.trim(),avatar_path:avatar},expected_revision:draft.client_profile_revision});
   if(result.error)throw result.error;committed=true;
   const old=draft.avatar_path;await hydrate(result.data);setProfiles(rows=>rows.map(row=>row.id===draft.id?result.data:row));
   if(old&&old!==avatar)await supabase.storage.from('profile-photos').remove([old]);
   setOpen(false);setNotice('Care-recipient profile saved for the authorized care network.');onChanged?.();
  }catch(e){if(uploaded&&!committed)await supabase.storage.from('profile-photos').remove([uploaded]);setError(msg(e));}finally{setBusy(false);}
 }
 const image=remove?'':preview||savedImage;
 if(loading)return <p role="status" className="text-sm text-slate-600">Loading care-recipient profile…</p>;
 return <section className="workspace-feature-card relative overflow-hidden rounded-[24px] bg-navy p-5 text-white shadow-lg shadow-navy/10" aria-label="Care recipient profile">
  <CardWatermark/><div className="relative z-10 space-y-4">
  <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#e8cd7f]">Orellis care recipient</p><h3 className="mt-2 font-serif text-2xl font-semibold">A profile that feels like home.</h3><p className="mt-2 text-sm leading-6 text-slate-300">The care recipient or responsible family member can maintain this familiar, non-clinical profile.</p></div><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#52647a] bg-[#173451] text-[#e8cd7f]"><AppIcon name="heart"/></span></div>
  {!clientId&&profiles.length>1&&<label className="grid gap-2 text-sm font-semibold">Person receiving care<select className={`${field} text-navy`} value={selected} onChange={event=>{const next=profiles.find(row=>row.id===event.target.value);if(next)void hydrate(next);}}>{profiles.map(row=><option key={row.id} value={row.id}>{row.client_name}</option>)}</select></label>}
  {!draft&&!error&&<p className="text-sm leading-6 text-slate-600">No care-recipient profile is linked to this account.</p>}
  {draft&&<><article className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white p-4 text-navy shadow-sm"><div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#d9bd68] bg-slate-100">{image?<img src={image} className="h-full w-full object-cover" alt={`${draft.preferred_name||draft.client_name} profile`}/>:<AppIcon name="user" className="!h-8 !w-8 text-slate-500"/>}</div><div className="min-w-0"><p className="break-words font-serif text-xl font-semibold">{draft.preferred_name||draft.client_name}</p><p className="mt-1 text-sm text-slate-600">{draft.client_name}</p>{draft.about_me&&!open&&<p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{draft.about_me}</p>}</div></article>
   {!open?<button className={`${button} !border-gold !bg-gold !text-navy`} onClick={()=>setOpen(true)}>Edit picture & information</button>:<form className="space-y-4 rounded-2xl bg-white p-4 text-navy" onSubmit={save}><label className="grid gap-2 text-sm font-semibold">Preferred name<input className={field} maxLength={100} value={draft.preferred_name} onChange={e=>setDraft(value=>value&&({...value,preferred_name:e.target.value}))}/></label><label className="grid gap-2 text-sm font-semibold">About me · optional<textarea className={field} rows={4} maxLength={1000} value={draft.about_me} onChange={e=>setDraft(value=>value&&({...value,about_me:e.target.value}))}/><span className="font-normal leading-6 text-slate-600">Interests, routines, and what helps the person feel known. Do not enter diagnoses, medication details, identity numbers, or urgent care instructions.</span></label><input ref={input} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file){setPhoto(file);setRemove(false);setError('');}}}/><div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>input.current?.click()}>{image?'Change picture':'Add profile picture'}</button><button type="button" className={button} disabled={busy||!image} onClick={()=>{setPhoto(null);setPreview('');setRemove(true);}}>Remove picture</button></div><p className="text-sm leading-6 text-slate-600">JPG, PNG, or WebP up to 5 MB. The image is cropped, resized, and saved privately.</p><label className="flex items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 accent-navy"/><span>I am the care recipient, responsible person, or authorized administrator, and I have permission to use this picture.</span></label><div className="flex flex-wrap gap-2"><button className={`${button} !bg-navy !text-white`} disabled={busy} type="submit">{busy?'Saving…':'Save profile'}</button><button className={button} disabled={busy} type="button" onClick={()=>{void hydrate(profiles.find(row=>row.id===draft.id)||draft);setOpen(false);}}>Cancel</button></div></form>}
  </>}
  {error&&<div role="alert" className="space-y-3 rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800"><p>{error}</p><button className={button} onClick={()=>{const url=URL.createObjectURL(new Blob([migration],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='orellis-care-recipient-profiles.sql';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Download care-recipient profile SQL</button></div>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
  </div>
 </section>;
}
