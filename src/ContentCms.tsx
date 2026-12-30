import { useEffect, useMemo, useState } from 'react';
import { cmsDefinitions, cmsSection, defaultCmsDocument, isCmsDocumentKey, parseCmsDocument, type CmsDocument, type CmsDocumentKey, type CmsMedia } from './content-cms';
import { supabase } from './lib/backend';
import cmsMigration from '../supabase/migrations/20261211000000_content_cms.sql?raw';

type AdminDocument={document_key:CmsDocumentKey;draft:unknown;draft_revision:number;published:unknown;published_revision:number;live_version:string;updated_at:string;published_at:string|null};
type History={id:string;document_key:CmsDocumentKey;revision:number;published_at:string};
type Workspace={documents:AdminDocument[];history:History[];media:CmsMedia[]};
const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:bg-slate-100';
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:cursor-not-allowed disabled:opacity-60';
function downloadCmsMigration(){
 const url=URL.createObjectURL(new Blob([cmsMigration],{type:'text/plain'})),link=document.createElement('a');
 link.href=url;link.download='orellis-structured-content-cms.sql';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function ContentCms({onChanged}:{onChanged:()=>void}){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[page,setPage]=useState<CmsDocumentKey>('website.home');
 const [document,setDocument]=useState<CmsDocument>(()=>defaultCmsDocument('website.home'));
 const [selected,setSelected]=useState('hero'),[dirty,setDirty]=useState(false),[reviewed,setReviewed]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(next=page){
  setLoading(true);setError('');
  try{
   const result=await supabase.rpc('orellis_admin_cms');if(result.error)throw new Error(result.error.message);
   const value=result.data as Workspace;
   if(!value||!Array.isArray(value.documents)||!Array.isArray(value.history)||!Array.isArray(value.media))throw new Error('Unexpected CMS response.');
   setWorkspace(value);const row=value.documents.find(item=>item.document_key===next);
   setDocument(row?parseCmsDocument(next,row.draft):defaultCmsDocument(next));setDirty(false);setReviewed(false);
  }catch(e){setError(e instanceof Error?e.message:'The content studio is unavailable.');}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[]);
 useEffect(()=>{const warn=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const definition=cmsDefinitions[page],row=workspace?.documents.find(item=>item.document_key===page);
 const current=cmsSection({...document,sections:document.sections.map(section=>({...section,visible:true}))},selected)||document.sections[0];
 const block=definition.blocks.find(item=>item.key===current?.key)||definition.blocks[0];
 const history=(workspace?.history||[]).filter(item=>item.document_key===page);
 function choose(next:CmsDocumentKey){
  if(dirty&&!window.confirm('Discard unsaved CMS edits?'))return;
  setPage(next);setSelected(cmsDefinitions[next].blocks[0].key);setNotice('');
  const nextRow=workspace?.documents.find(item=>item.document_key===next);
  setDocument(nextRow?parseCmsDocument(next,nextRow.draft):defaultCmsDocument(next));setDirty(false);setReviewed(false);
 }
 function updateSection(key:string,change:(section:CmsDocument['sections'][number])=>CmsDocument['sections'][number]){
  setDocument(value=>({...value,sections:value.sections.map(section=>section.key===key?change(section):section)}));setDirty(true);setReviewed(false);setNotice('');
 }
 function move(key:string,direction:-1|1){
  const ordered=[...document.sections].sort((a,b)=>a.order-b.order),index=ordered.findIndex(section=>section.key===key),other=ordered[index+direction];
  if(!other)return;const order=ordered[index].order;
  setDocument(value=>({...value,sections:value.sections.map(section=>section.key===key?{...section,order:other.order}:section.key===other.key?{...section,order}:section).sort((a,b)=>a.order-b.order)}));setDirty(true);setReviewed(false);
 }
 async function save(publish:boolean){
  if(!row||busy||publish&&!reviewed)return;setBusy(true);setError('');setNotice('');
  try{
   const result=await supabase.rpc('orellis_admin_save_cms',{document_name:page,content:document,expected_revision:row.draft_revision,expected_live_version:row.live_version,publish_now:publish});
   if(result.error)throw new Error(result.error.message);
   setNotice(publish?'Published as a new immutable revision. Public pages will use it on their next load.':'Private draft saved. The live website and app did not change.');
   await load(page);onChanged();window.dispatchEvent(new Event('orellis-public-content-updated'));
  }catch(e){setError(e instanceof Error?e.message:'The page could not be saved.');}finally{setBusy(false);}
 }
 async function restore(item:History){
  if(!row||busy||!window.confirm(`Restore published revision ${item.revision} into the private draft? The live page will not change until you review and publish.`))return;
  setBusy(true);setError('');setNotice('');
  try{
   const result=await supabase.rpc('orellis_admin_restore_cms',{document_name:page,revision_id:item.id,expected_revision:row.draft_revision,expected_live_version:row.live_version});
   if(result.error)throw new Error(result.error.message);
   setNotice(`Revision ${item.revision} restored to the private draft. Review it before publishing.`);await load(page);
  }catch(e){setError(e instanceof Error?e.message:'The revision could not be restored.');}finally{setBusy(false);}
 }
 async function upload(file:File,alt:string,sectionKey:string){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||alt.trim().length<3){setError('Choose a JPEG, PNG, or WebP no larger than 5 MB and enter a descriptive image description first.');return;}
  setBusy(true);setError('');setNotice('');
  const extension=file.type==='image/jpeg'?'jpg':file.type==='image/png'?'png':'webp',path=`editorial/${crypto.randomUUID()}.${extension}`;
  try{
   const uploaded=await supabase.storage.from('orellis-cms-media').upload(path,file,{contentType:file.type,upsert:false});if(uploaded.error)throw new Error(uploaded.error.message);
   const registered=await supabase.rpc('orellis_admin_register_cms_media',{object_path:path,image_alt:alt.trim(),image_mime:file.type,image_size:file.size});if(registered.error)throw new Error(registered.error.message);
   const media:CmsMedia={id:String(registered.data),path,alt:alt.trim(),mime_type:file.type,size_bytes:file.size};
   setWorkspace(value=>value?{...value,media:[media,...value.media]}:value);
   updateSection(sectionKey,section=>({...section,fields:{...section.fields,image_id:media.id,image_alt:media.alt}}));
   setNotice('Image uploaded and selected for this draft. It will not be referenced by the public CMS response until the page is published.');
  }catch(e){setError(e instanceof Error?e.message:'The image could not be uploaded.');}finally{setBusy(false);}
 }
 const preview=useMemo(()=>document.sections.filter(section=>section.visible).sort((a,b)=>a.order-b.order),[document]);
 return <section className="space-y-5" aria-label="Website and app content management">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold uppercase tracking-widest text-[#795b16]">Structured CMS</p><h2 className="mt-2 font-serif text-2xl font-semibold">Website & app content</h2><p className="mt-2 max-w-3xl text-sm leading-7 text-slate-600">Manage approved editorial sections, images, order, visibility, drafts, publication history and safe rollback. Layout code, clinical records, users, schedules, billing and service availability are not editable here.</p></div><button className={button} disabled={loading||busy} onClick={()=>{if(!dirty||window.confirm('Discard unsaved edits and reload?'))void load();}}>Reload CMS</button></div>
  {loading&&<p role="status">Loading content workspace…</p>}
  {error&&<div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800"><p>{error}</p><p>Apply the structured CMS migration after the payroll migration. Open the downloaded file and paste its complete contents—not the filename—into the Supabase SQL Editor with the role set to postgres.</p><button type="button" className={button} onClick={downloadCmsMigration}>Download structured CMS SQL</button><p>After it completes, return here and choose Reload CMS. The migration requests a PostgREST schema-cache reload automatically.</p></div>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-800">{notice}</p>}
  {workspace&&row&&<>
   <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 lg:grid-cols-[1fr_auto] lg:items-end">
    <label className="grid gap-2 text-sm font-semibold">Content area<select className={field} value={page} disabled={busy} onChange={event=>choose(event.target.value as CmsDocumentKey)}>{(Object.keys(cmsDefinitions) as CmsDocumentKey[]).map(key=><option key={key} value={key}>{cmsDefinitions[key].label}</option>)}</select><span className="font-normal leading-6 text-slate-600">{definition.description}</span></label>
    <p className="text-sm leading-7 text-slate-600">Draft {row.draft_revision} · {row.published_revision?`Published revision ${row.published_revision}`:'Not yet published'}</p>
   </div>
   <div className="grid items-start gap-6 xl:grid-cols-[.7fr_1.3fr]">
    <nav aria-label="Page sections" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">{document.sections.map((section,index)=><div key={section.key} className={`rounded-xl border p-3 ${selected===section.key?'border-[#c59b27] bg-[#fcf8ec]':'border-slate-200'}`}><button type="button" onClick={()=>setSelected(section.key)} className="min-h-11 w-full text-left text-sm font-semibold">{definition.blocks.find(item=>item.key===section.key)?.label||section.key}<span className="ml-2 font-normal text-slate-500">{section.visible?'Visible':'Hidden'}</span></button><div className="flex gap-2"><button type="button" aria-label="Move section earlier" disabled={index===0||busy} className={`${button} !min-h-9 !px-3 !py-1`} onClick={()=>move(section.key,-1)}>Up</button><button type="button" aria-label="Move section later" disabled={index===document.sections.length-1||busy} className={`${button} !min-h-9 !px-3 !py-1`} onClick={()=>move(section.key,1)}>Down</button></div></div>)}</nav>
    {current&&block&&<div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-serif text-xl font-semibold">{block.label}</h3><label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={current.visible} disabled={busy} className="h-5 w-5 accent-navy" onChange={event=>updateSection(current.key,section=>({...section,visible:event.target.checked}))}/>Show this section</label></div>
     {block.fields.map(item=>item.image?<div key={item.key} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"><label className="grid gap-2 text-sm font-semibold">Choose existing image<select className={field} value={current.fields.image_id||''} disabled={busy} onChange={event=>{const media=workspace.media.find(value=>value.id===event.target.value);updateSection(current.key,section=>({...section,fields:{...section.fields,image_id:event.target.value,image_alt:media?.alt||section.fields.image_alt||''}}));}}><option value="">Use the built-in fallback image</option>{workspace.media.map(media=><option key={media.id} value={media.id}>{media.alt}</option>)}</select></label><label className="grid gap-2 text-sm font-semibold">Upload a new image<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className={field} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file,current.fields.image_alt||'',current.key);event.target.value='';}}/><span className="font-normal leading-6 text-slate-600">JPEG, PNG or WebP, up to 5 MB. Enter the image description below before uploading.</span></label></div>:<label key={item.key} className="grid gap-2 text-sm font-semibold">{item.label}{item.multiline?<textarea rows={item.key.includes('body')?5:3} maxLength={item.max} className={field} disabled={busy} value={current.fields[item.key]||''} onChange={event=>updateSection(current.key,section=>({...section,fields:{...section.fields,[item.key]:event.target.value}}))}/>:<input type="text" maxLength={item.max} className={field} disabled={busy} value={current.fields[item.key]||''} onChange={event=>updateSection(current.key,section=>({...section,fields:{...section.fields,[item.key]:event.target.value}}))}/>} {item.href&&<span className="font-normal leading-6 text-slate-600">Use an approved internal path such as /website, /workspace, /agencies, or a page anchor such as #contact.</span>}</label>)}
    </div>}</div>
   <aside className="rounded-2xl border border-[#d7c79e] bg-[#f6f1e4] p-5"><p className="text-sm font-semibold uppercase tracking-widest text-[#795b16]">Draft preview · content only</p><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{preview.map(section=><article key={section.key} className="rounded-xl border border-[#ded4bc] bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#795b16]">{definition.blocks.find(item=>item.key===section.key)?.label}</p><h3 className="mt-2 break-words font-serif text-lg font-semibold">{section.fields.title||section.fields.eyebrow||'Untitled section'}</h3><p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{section.fields.body||section.fields.note||'No body copy.'}</p></article>)}</div><p className="mt-4 text-sm leading-7 text-slate-600">This preview checks copy and order, not the final responsive layout. Open the published page after publication for final visual review.</p></aside>
   <label className="flex items-start gap-3 text-sm leading-7"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy" checked={reviewed} disabled={busy} onChange={event=>setReviewed(event.target.checked)}/>I reviewed this content, links, image descriptions and claims. It contains no patient information, private contacts, credentials, passwords, or unsupported service promises.</label>
   <div className="flex flex-wrap gap-3"><button className={button} disabled={busy||loading} onClick={()=>void save(false)}>Save private draft</button><button className={`${button} !bg-navy !text-white`} disabled={busy||loading||!reviewed} onClick={()=>void save(true)}>{busy?'Saving…':'Publish new revision'}</button></div>
   <details className="rounded-2xl border border-slate-200 bg-white p-5"><summary className="min-h-11 cursor-pointer font-semibold">Publication history & restore</summary><p className="mb-4 text-sm leading-7 text-slate-600">Restore copies a historical publication into the private draft. It never changes the live site until separately reviewed and published.</p>{history.length?<div className="space-y-2">{history.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><p className="text-sm">Revision {item.revision} · {new Date(item.published_at).toLocaleString()}</p><button className={button} disabled={busy} onClick={()=>void restore(item)}>Restore to draft</button></div>)}</div>:<p className="text-sm text-slate-600">No published revisions yet.</p>}</details>
  </>}
 </section>;
}
