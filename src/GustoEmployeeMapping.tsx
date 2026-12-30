import { useState } from 'react';
import { supabase } from './lib/backend';
import { projectId,publicAnonKey } from '../utils/supabase/info';
import setupSql from '../supabase/migrations/20270125000000_gusto_company_employee_mapping.sql?raw';

type Staff={id:string;full_name:string;email?:string;role:string;is_w2_verified?:boolean};
type Employee={uuid:string;full_name:string;email?:string;status?:string};
type Mapping={profile_id:string;employee_uuid:string;mapped_at:string};
type Workspace={company:{uuid:string;name:string;environment:string};staff:Staff[];employees:Employee[];mappings:Mapping[];message?:string};
const action='min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:opacity-60';
const select='min-h-12 w-full rounded-xl border border-slate-300 bg-white p-3 text-base focus-visible:ring-2 focus-visible:ring-[#946e14]';
function download(){const url=URL.createObjectURL(new Blob([setupSql],{type:'text/plain'})),link=document.createElement('a');link.href=url;link.download='orellis-gusto-company-employee-mapping.sql';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function GustoEmployeeMapping(){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[choices,setChoices]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function perform(actionName:'mapping-workspace'|'save-mapping'|'remove-mapping',payload:Record<string,string>={}){
  setBusy(true);setError('');setNotice('');
  try{
   const auth=await supabase.auth.getSession();if(!auth.data.session)throw new Error('Sign in again before managing employee mappings.');
   const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/gusto`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${auth.data.session.access_token}`},body:JSON.stringify({action:actionName,...payload})});
   const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'The Gusto employee-mapping workspace is unavailable.');
   setWorkspace(body);setChoices(Object.fromEntries((body.mappings||[]).map((mapping:Mapping)=>[mapping.profile_id,mapping.employee_uuid])));
   if(body.message)setNotice(body.message);
  }catch(reason){setError(reason instanceof Error?reason.message:'The Gusto employee-mapping workspace is unavailable.');}
  finally{setBusy(false);}
 }
 if(!workspace)return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-serif text-xl font-semibold">Company and employee matching</h3><p className="text-sm leading-7 text-slate-700">Verify the company selected during Gusto authorization and manually match active Orellis care staff, RNs, and administrators. No match is inferred from names or email addresses.</p><button className={action} disabled={busy} onClick={()=>void perform('mapping-workspace')}>{busy?'Loading Gusto company…':'Load company & employee mapping'}</button>{error&&<div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800"><p>{error}</p><button className={action} onClick={download}>Download employee-mapping SQL</button></div>}</section>;
 const mappedEmployees=new Map(workspace.mappings.map(mapping=>[mapping.employee_uuid,mapping.profile_id]));
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Gusto employee mapping">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Authorized Gusto company</p><h3 className="mt-2 font-serif text-xl font-semibold">{workspace.company.name}</h3><p className="mt-2 break-all text-xs text-slate-600">{workspace.company.uuid} · {workspace.company.environment}</p></div><button className={action} disabled={busy} onClick={()=>void perform('mapping-workspace')}>{busy?'Refreshing…':'Refresh directory'}</button></div>
  <p className="text-sm leading-7 text-slate-700">{workspace.mappings.length} of {workspace.staff.length} active Orellis W-2 staff profiles mapped. Mapping only links identities; it does not create employees, change employment records, submit hours, run payroll, or retrieve tax forms.</p>
  {error&&<div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-800"><p>{error}</p><button className={action} onClick={download}>Download employee-mapping SQL</button></div>}
  {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">{notice}</p>}
  <div className="grid gap-3 lg:grid-cols-2">{workspace.staff.map(profile=>{
   const saved=workspace.mappings.find(mapping=>mapping.profile_id===profile.id),value=choices[profile.id]||'';
   return <article key={profile.id} className="space-y-3 rounded-xl border border-slate-200 p-4"><div><h4 className="font-semibold">{profile.full_name}</h4><p className="mt-1 break-words text-sm text-slate-600">{profile.email||'No email recorded'} · {profile.role==='admin'?'Company administrator':profile.role==='clinician_rn'?'RN':'Care staff'}</p><p className="mt-1 text-xs font-semibold text-[#795b0c]">{profile.is_w2_verified?'Employment review complete':'Employment review pending'}</p></div><label className="grid gap-2 text-sm font-semibold">Gusto employee<select className={select} disabled={busy} value={value} onChange={event=>setChoices(current=>({...current,[profile.id]:event.target.value}))}><option value="">Not mapped</option>{workspace.employees.map(employee=><option key={employee.uuid} value={employee.uuid} disabled={Boolean(mappedEmployees.get(employee.uuid)&&mappedEmployees.get(employee.uuid)!==profile.id)}>{employee.full_name}{employee.email?` · ${employee.email}`:''}{employee.status?` · ${employee.status}`:''}</option>)}</select></label><div className="flex flex-wrap gap-2"><button className={action} disabled={busy||!value||value===saved?.employee_uuid} onClick={()=>void perform('save-mapping',{profileId:profile.id,employeeUuid:value,companyUuid:workspace.company.uuid})}>Save mapping</button>{saved&&<button className={action} disabled={busy} onClick={()=>void perform('remove-mapping',{profileId:profile.id,companyUuid:workspace.company.uuid})}>Remove mapping</button>}</div></article>;
  })}</div>
  {!workspace.staff.length&&<p className="rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">No active Orellis company staff profiles are available to map.</p>}
  {!workspace.employees.length&&<p className="rounded-xl bg-amber-50 p-4 text-sm leading-7 text-amber-950">Gusto returned no employees for this authorized company. Add synthetic sandbox employees in Gusto, then refresh.</p>}
 </section>;
}
