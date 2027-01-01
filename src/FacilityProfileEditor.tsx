import { useRef, useState } from 'react';
import { AppIcon } from './AppIcon';
import { photoBlob } from './ProfileSettings';
import { supabase, type Facility } from './lib/backend';
import { BrowserLink } from './website/PublicWebsiteLink';

const field='min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:bg-slate-100';
const button='inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:opacity-60';
const message=(error:unknown)=>error&&typeof error==='object'&&'message'in error?String(error.message):'Unable to update the facility profile.';

export function FacilityProfileEditor({facility,onChanged}:{facility:Facility;onChanged:()=>Promise<void>}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [file,setFile]=useState<File|null>(null),[removeLogo,setRemoveLogo]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 async function save(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  const form=new FormData(event.currentTarget),oldPath=facility.logo_path||null;
  let uploaded='',committed=false;setBusy(true);setError('');setNotice('');
  try{
   let logoPath=removeLogo?null:oldPath;
   if(file){
    const blob=await photoBlob(file);uploaded=`${facility.id}/${crypto.randomUUID()}.jpg`;
    const upload=await supabase.storage.from('facility-logos').upload(uploaded,blob,{contentType:'image/jpeg',upsert:false});
    if(upload.error)throw upload.error;logoPath=uploaded;
   }
   const details={
    facility_name:String(form.get('facility_name')||'').trim(),
    facility_type:String(form.get('facility_type')||'').trim(),
    contact_phone:String(form.get('contact_phone')||'').trim(),
    website:String(form.get('website')||'').trim(),
    logo_path:logoPath,
   };
   const result=await supabase.rpc('orellis_save_facility_profile',{target:facility.id,details,expected_revision:facility.profile_revision||0});
   if(result.error)throw result.error;
   committed=true;
   if(oldPath&&oldPath!==logoPath){
    const cleanup=await supabase.storage.from('facility-logos').remove([oldPath]);
    if(cleanup.error)setNotice('Facility details saved. Ask an administrator to remove the previous logo file.');
   }
   await onChanged();setFile(null);setRemoveLogo(false);setOpen(false);
   setNotice(current=>current||'Facility profile saved. The admin panel and this workspace now use the same record.');
  }catch(cause){
   if(uploaded&&!committed)await supabase.storage.from('facility-logos').remove([uploaded]);
   setError(message(cause));
  }finally{setBusy(false);}
 }
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Facility profile">
  <div className="flex items-start gap-4">
   <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
    {facility.logo_url&&!removeLogo?<img src={facility.logo_url} alt={`${facility.facility_name} logo`} className="h-full w-full object-contain"/>:<AppIcon name="Home" className="!h-8 !w-8 text-slate-500"/>}
   </div>
   <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#795b0c]">Facility profile</p><h2 className="mt-2 break-words font-serif text-xl font-semibold">{facility.facility_name}</h2><p className="mt-1 text-sm text-slate-600">{facility.facility_type} · {facility.city}, {facility.state||'MD'}</p></div>
  </div>
  <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
   <div><dt className="text-slate-600">Facility type</dt><dd className="mt-1 font-semibold">{facility.facility_type}</dd></div>
   <div><dt className="text-slate-600">Main facility phone</dt><dd className="mt-1 font-semibold">{facility.contact_phone||'Not recorded'}</dd></div>
   <div><dt className="text-slate-600">Facility location</dt><dd className="mt-1 font-semibold">{[facility.address,[facility.city,facility.state||'MD',facility.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</dd></div>
   <div><dt className="text-slate-600">Facility website</dt><dd className="mt-1 break-words font-semibold">{facility.website?<BrowserLink className="underline decoration-gold underline-offset-4" href={facility.website}>{facility.website}</BrowserLink>:'Not recorded'}</dd></div>
  </dl>
  <p className="text-sm leading-6 text-slate-600">This profile contains facility information only. Changes to its name, type, contact details, and logo stay synchronized with the agency record.</p>
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm leading-6 text-red-800">{error}</p>}
  {!open?<button type="button" className={button} onClick={()=>{setOpen(true);setError('');setNotice('');}}>Edit facility information</button>:<form className="space-y-4" onSubmit={save}>
   <label className="grid gap-2 text-sm font-semibold">Facility or hospital name<input name="facility_name" required minLength={2} maxLength={150} defaultValue={facility.facility_name} className={field}/></label>
   <label className="grid gap-2 text-sm font-semibold">Facility type<input name="facility_type" required minLength={2} maxLength={100} defaultValue={facility.facility_type} className={field}/></label>
   <label className="grid gap-2 text-sm font-semibold">Main facility phone<input name="contact_phone" type="tel" maxLength={40} defaultValue={facility.contact_phone||''} className={field}/></label>
   <label className="grid gap-2 text-sm font-semibold">Facility website · HTTPS only<input name="website" type="url" pattern="https://.*" maxLength={300} defaultValue={facility.website||''} className={field} placeholder="https://…"/></label>
   <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4"><legend className="px-1 text-sm font-semibold">Facility logo</legend>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={event=>{const next=event.target.files?.[0]||null;if(next&&(!['image/jpeg','image/png','image/webp'].includes(next.type)||!next.size||next.size>5242880)){setError('Choose a JPG, PNG, or WebP logo up to 5 MB.');event.target.value='';return;}setFile(next);setRemoveLogo(false);setError('');}}/>
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>input.current?.click()}>{file?'Choose another logo':facility.logo_path?'Update logo':'Upload logo'}</button><button type="button" className={button} disabled={busy||(!facility.logo_path&&!file)} onClick={()=>{setFile(null);setRemoveLogo(true);if(input.current)input.current.value='';}}>Remove logo</button></div>
    <p className="text-sm leading-6 text-slate-600">{file?`${file.name} selected. The image will be resized and metadata removed when saved.`:removeLogo?'The saved facility logo will be removed.':'JPG, PNG, or WebP up to 5 MB. Stored privately and shown only to authorized users.'}</p>
   </fieldset>
   <p className="rounded-xl bg-blue-50 p-3 text-sm leading-6 text-blue-950">Service address, contract rates, payment terms, assignments, and access are administrator-managed and cannot be changed here.</p>
   <div className="flex flex-wrap gap-2"><button className={`${button} !border-navy !bg-navy !text-white`} disabled={busy}>{busy?'Saving…':'Save facility profile'}</button><button type="button" className={button} disabled={busy} onClick={()=>{setOpen(false);setFile(null);setRemoveLogo(false);setError('');}}>Cancel</button></div>
  </form>}
 </section>;
}
