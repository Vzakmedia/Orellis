import { useEffect, useState } from 'react';
import { supabase } from './lib/backend';
import { AgencyManagement } from './AgencyManagement';
import { ContentCms } from './ContentCms';
type Copy={title:string;body:string;phone:string;email:string};
type Publication={channel:'website'|'mobile';published:boolean;live:Copy;draft:Copy|null;revision:number;live_version:string;updated_at:string};
const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14]';
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:opacity-60';
export function AdminPublishing({onChanged}:{onChanged:()=>void}){
 const [rows,setRows]=useState<Publication[]>([]),[channel,setChannel]=useState<'website'|'mobile'>('website'),[both,setBoth]=useState(false);
 const [copy,setCopy]=useState<Copy>({title:'',body:'',phone:'',email:''}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reviewed,setReviewed]=useState(false),[advanced,setAdvanced]=useState(false),[dirty,setDirty]=useState(false);
 async function load(selected=channel){
  setLoading(true);setError('');
  try{
   const result=await supabase.rpc('orellis_admin_publications');if(result.error)throw new Error(result.error.message);
   if(!Array.isArray(result.data))throw new Error('Unexpected publishing response.');
   setRows(result.data);const row=result.data.find((r:Publication)=>r.channel===selected);
   if(!row)throw new Error('The publication channel has not been initialized.');
   setCopy(row.draft||row.live);setDirty(false);setReviewed(false);
  }catch(e){setError(e instanceof Error?e.message:'Publishing is unavailable. Apply the onboarding/publishing migration.');}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 function choose(next:'website'|'mobile'){
  if(dirty&&!window.confirm('Discard the unsaved changes in this editor?'))return;
  const row=rows.find(r=>r.channel===next);setChannel(next);if(row)setCopy(row.draft||row.live);setReviewed(false);setDirty(false);setNotice('');
 }
 async function save(publish:boolean){
  if(busy||loading||publish&&!reviewed)return;setBusy(true);setError('');setNotice('');
  try{
   const channels=both?['website','mobile']:[channel];
   const expected=Object.fromEntries(rows.filter(r=>channels.includes(r.channel)).map(r=>[r.channel,{revision:r.revision,live_version:r.live_version}]));
   const result=await supabase.rpc('orellis_admin_save_publication',{channels,content:copy,expected,publish_now:publish});if(result.error)throw new Error(result.error.message);
   setNotice(publish?`Published to ${both?'website and app':channel==='website'?'website contact section':'app welcome'}. Public views refresh within about one minute or when returning to the tab.`:'Draft saved privately. Published content has not changed.');
   await load();onChanged();window.dispatchEvent(new Event('orellis-public-content-updated'));
  }catch(e){setError(e instanceof Error?e.message:'Publishing failed. Reload before retrying.');}
  finally{setBusy(false);}
 }
 const current=rows.find(r=>r.channel===channel);
 return <section className="space-y-8" aria-label="Publishing studio">
  <ContentCms onChanged={onChanged}/>
  <div className="border-t border-slate-200 pt-8">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-serif text-xl font-semibold">Publishing studio</h2><p className="mt-2 max-w-3xl text-sm leading-7 text-slate-600">Save private drafts, preview your message, then publish contact information and announcements to the website, the app, or both in one audited transaction.</p></div><button type="button" className={button} disabled={loading||busy} onClick={()=>{if(!dirty||window.confirm('Discard unsaved edits and reload?'))void load();}}>Reload publications</button></div>
  {loading&&<p role="status">Loading publishing records…</p>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800">{error} If this tool is new, apply the admin onboarding/publishing SQL first.</p>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-800">{notice}</p>}
  {!!rows.length&&<div className="grid items-start gap-6 xl:grid-cols-2"><div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
   <label className="grid gap-2 text-sm font-semibold">Start from channel<select className={field} disabled={busy||loading} value={channel} onChange={e=>choose(e.target.value as typeof channel)}><option value="website">Website contact section</option><option value="mobile">App welcome announcement</option></select></label>
   <p className="text-sm leading-7 text-slate-600">{current?.published?'Currently published':'Not currently published'} · {current?.draft?'Saved private draft available':'Editing current content'} · Revision {current?.revision||0}</p>
   {([{key:'title',label:'Heading',max:150},{key:'body',label:'Message',max:5000},{key:'phone',label:'Public phone',max:60},{key:'email',label:'Public email',max:254}] as const).map(f=><label key={f.key} className="grid gap-2 text-sm font-semibold">{f.label}{f.key==='body'?<textarea disabled={busy||loading} rows={6} maxLength={f.max} className={field} value={copy[f.key]} onChange={e=>{setCopy(v=>({...v,[f.key]:e.target.value}));setDirty(true);setReviewed(false);}}/>:<input disabled={busy||loading} type={f.key==='email'?'email':f.key==='phone'?'tel':'text'} maxLength={f.max} className={field} value={copy[f.key]} onChange={e=>{setCopy(v=>({...v,[f.key]:e.target.value}));setDirty(true);setReviewed(false);}}/>}</label>)}
   <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input disabled={busy} type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={both} onChange={e=>{setBoth(e.target.checked);setReviewed(false);}}/>Use this same heading, message and contact information on both website and app. This replaces the saved draft on both channels.</label>
   <label className="flex min-h-11 items-start gap-3 text-sm leading-7"><input disabled={busy} type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>I reviewed this public content. It contains no patient information, private staff contacts, passwords, or unsupported service claims.</label>
   <div className="flex flex-wrap gap-3"><button disabled={busy||loading} className={button} onClick={()=>void save(false)}>Save private draft</button><button disabled={busy||loading||!reviewed} className={`${button} !bg-navy !text-white`} onClick={()=>void save(true)}>{busy?'Saving…':both?'Publish to website & app':'Publish to selected channel'}</button></div>
  </div><aside className="space-y-4 rounded-2xl border border-[#d7c79e] bg-[#f6f1e4] p-5"><p className="text-sm font-semibold uppercase tracking-widest text-[#795b16]">Preview · Not a published view</p><h3 className="break-words font-serif text-2xl font-semibold">{copy.title||'Your heading'}</h3><p className="whitespace-pre-wrap break-words text-sm leading-8 text-slate-700">{copy.body||'Your public message will appear here.'}</p><p className="break-words text-sm">{copy.phone}</p><p className="break-all text-sm">{copy.email}</p><a href="/website#contact" target="_blank" rel="noreferrer" className={`${button} bg-white`}>Open published website ↗</a><p className="text-sm leading-7 text-slate-600">This editor manages the website contact block and app welcome/support information. Homepage and About page editorial sections, services, images, and layout are still maintained in code. Publishing does not send an email, SMS, or push notification.</p></aside></div>}
  <button type="button" className={button} aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{advanced?'Hide':'Show'} legacy contact, app welcome & unpublish controls</button>
  {advanced&&<AgencyManagement initialSection="agency_content" embedded onChanged={()=>{void load();onChanged();}}/>}
  </div>
 </section>;
}
