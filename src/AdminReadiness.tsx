import { useEffect, useRef, useState } from 'react';
import { supabase } from './lib/backend';
import onboardingSql from '../supabase/migrations/20261209000000_admin_onboarding.sql?raw';
import authRecoverySql from '../supabase/migrations/20261220000000_auth_action_reservation_recovery.sql?raw';
import familyFacilityOnboardingSql from '../supabase/migrations/20270123000000_admin_family_facility_onboarding_repair.sql?raw';
import adminRoleSql from '../supabase/migrations/20270129000000_administrative_role_foundation.sql?raw';
import productionEmailSql from '../supabase/migrations/20270130000000_production_email_automation.sql?raw';
import delegatedAdminSql from '../supabase/migrations/20270131000000_delegated_admin_rpc_conversion.sql?raw';
import { EmailGovernanceAdmin } from './EmailGovernanceAdmin';
import { AdminAccessRoles } from './AdminAccessRoles';
import { ProviderReadiness } from './ProviderReadiness';
const action='min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] disabled:opacity-60';
type Check={name:string;category:'Core'|'Operations'|'Communications';state:'checking'|'available'|'attention';detail:string};
function downloadSql(name:string,sql:string){const url=URL.createObjectURL(new Blob([sql],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const onboardingRepairBundle=[
 '-- Orellis current family and facility onboarding repair',
 '-- Apply the complete file as postgres. The final migration reapplies least-privilege guards.',
 familyFacilityOnboardingSql,adminRoleSql,delegatedAdminSql,
].join('\n\n');
function onboardingFailure(error:{code?:string;message?:string}|null,data:unknown){
 const detail=error?.message||'';
 if(error&&(['PGRST202','42883'].includes(error.code||'')||/schema cache|does not exist|could not find the function/i.test(detail)))return 'The onboarding readiness RPC is missing. Download and apply the current family and facility onboarding repair bundle as postgres, then rerun this check.';
 if(error||data!==true)return 'Administrator authorization is unavailable in this session. Complete a recent authenticator challenge, confirm the administrator profile is active, then rerun this check.';
 return '';
}
export function AdminReadiness(){
 const [checks,setChecks]=useState<Check[]>([]),[busy,setBusy]=useState(false);
 const checkGeneration=useRef(0);
 async function check(){
  const generation=++checkGeneration.current;setBusy(true);
  const today=new Date().toISOString().slice(0,10);
  const thirtyDaysAgo=new Date(Date.now()-30*86400000).toISOString().slice(0,10);
  const probes=[
   {name:'Family & facility onboarding',category:'Core' as const,rpc:'orellis_admin_onboarding_available',detail:'Pending family, responsible-party, DON, and facility-manager profile onboarding is available.'},
   {name:'Identity onboarding',category:'Core' as const,rpc:'orellis_password_setup_required',detail:'Password setup and first-sign-in enforcement are available.'},
   {name:'Authentication audit',category:'Core' as const,rpc:'orellis_auth_activity',detail:'Authentication administration activity is readable.'},
   {name:'Agency operations',category:'Core' as const,rpc:'orellis_admin_operations',detail:'People, clients, facilities, shifts, credentials, and agency content are readable.'},
   {name:'Client intake options',category:'Operations' as const,rpc:'orellis_admin_client_intake_options',detail:'Governed service tiers, payer types, and supervising RNs are available.'},
   {name:'Notification inbox',category:'Operations' as const,rpc:'orellis_my_notifications',detail:'Durable in-app reminders and cross-device read state are available.'},
   {name:'Credential verification',category:'Operations' as const,rpc:'orellis_verification_workspace',detail:'Manual credential review queues and evidence records are available.'},
   {name:'W-2 document delivery',category:'Operations' as const,rpc:'orellis_tax_document_workspace',detail:'Private provider-issued tax-document metadata is available to this administrator.'},
   {name:'Billing workspace',category:'Operations' as const,rpc:'orellis_billing_workspace',detail:'Invoice candidates, drafts, and billing audit records are available.'},
   {name:'Payroll export',category:'Operations' as const,rpc:'orellis_payroll_workspace',args:{first_day:thirtyDaysAgo,last_day:today},detail:'The guarded 31-day payroll export window is available.'},
   {name:'Gusto connection storage',category:'Operations' as const,rpc:'orellis_gusto_connection_status',detail:'MFA-gated Gusto connection metadata is available; this does not confirm payroll submission or W-2 import.'},
   {name:'Publishing workflow',category:'Operations' as const,rpc:'orellis_admin_publications',detail:'Private publishing records are readable by this administrator.'},
   {name:'Content management',category:'Operations' as const,rpc:'orellis_admin_cms',detail:'Versioned website content and publication history are available.'},
   {name:'Email governance',category:'Communications' as const,rpc:'orellis_admin_email_workspace',detail:'Template review, rate limits, delivery events, and suppression records are available.'},
  ];
  setChecks(probes.map(p=>({name:p.name,category:p.category,state:'checking',detail:'Checking authorized database access…'})));
  const results=await Promise.all(probes.map(async probe=>{
   try{const result=probe.args?await supabase.rpc(probe.rpc,probe.args):await supabase.rpc(probe.rpc);const onboardingDetail=probe.rpc==='orellis_admin_onboarding_available'?onboardingFailure(result.error,result.data):'';return {name:probe.name,category:probe.category,state:result.error||onboardingDetail?'attention' as const:'available' as const,detail:onboardingDetail||(result.error?'Unavailable. Check migrations, permissions, and MFA before using this tool.':probe.detail)};}
   catch{return {name:probe.name,category:probe.category,state:'attention' as const,detail:'Connection failed. Check connectivity and retry.'};}
  }));
  if(generation!==checkGeneration.current)return;
  setChecks(results);setBusy(false);
 }
 useEffect(()=>{void check();return()=>{checkGeneration.current++;};},[]);
 const attention=checks.filter(check=>check.state==='attention').length;
 const available=checks.filter(check=>check.state==='available').length;
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Administration readiness">
  <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-xl font-semibold">Launch & automation readiness</h2><button className={action} disabled={busy} onClick={()=>void check()}>{busy?'Checking…':'Run database checks'}</button></div>
  <p role="status" className={`rounded-xl border p-4 text-sm leading-6 ${attention?'border-amber-200 bg-amber-50 text-amber-950':'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{busy?'Checking all administrator dependencies…':attention?`${available} checks passed. ${attention} ${attention===1?'area needs':'areas need'} attention before production use.`:`${available} administrator dependencies responded. This confirms availability, not end-to-end production readiness.`}</p>
  {(['Core','Operations','Communications'] as const).map(category=><section key={category} className="space-y-3"><h3 className="text-xs font-semibold uppercase tracking-[.16em] text-slate-600">{category}</h3><div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">{checks.filter(c=>c.category===category).map(c=><article key={c.name} className="rounded-xl border border-slate-200 p-4"><h4 className="text-sm font-semibold">{c.name}</h4><p className={`mt-2 text-sm font-semibold ${c.state==='available'?'text-emerald-800':c.state==='attention'?'text-amber-950':'text-slate-600'}`}>{c.state==='available'?'Database check passed':c.state==='attention'?'Needs attention':'Checking…'}</p><p className="mt-2 text-sm leading-7 text-slate-600">{c.detail}</p></article>)}</div></section>)}
  <dl className="grid gap-4 border-t border-slate-200 pt-4 text-sm lg:grid-cols-2">{[
   ['Automated and guarded','First-sign-in password setup; mandatory authenticator gate; atomic shift claims; reminder deduplication; shift lifecycle notifications; in-app delivery; audit writes; signed Resend events; email preferences, suppression, rate limits, retry backoff, stale-lease recovery, and scheduler health.'],
   ['Human approval remains required','Account activation; credential and background review; shift assignment; timecard approval; invoice sending; payroll export; content publishing; client intake and archiving. These controls should not be silently automated.'],
   ['Must be configured and tested','Apply every required migration in order; redeploy the Edge Function; configure a five-minute scheduler; verify the production app URL and Auth redirects; test invitation, recovery, MFA, signed Resend webhook, bounce/complaint suppression, retry, billing, and payroll flows with non-clinical test records.'],
   ['Still missing or externally dependent','Operating-system web push; automated license/background vendors; Gusto payroll submission, signed webhook processing, and W-2 import; production Stripe activation; and an independent security/compliance review. SMS and A2P activation are intentionally deferred.'],
  ].map(([title,body])=><div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-2 leading-7 text-slate-600">{body}</dd></div>)}</dl>
  <AdminAccessRoles/>
  <ProviderReadiness/>
  <section className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="SMS deferred"><p className="text-xs font-semibold uppercase tracking-widest text-slate-600">Deferred channel</p><h3 className="mt-2 font-serif text-lg font-semibold">SMS is not part of launch readiness</h3><p className="mt-2 text-sm leading-7 text-slate-600">Twilio diagnostics, A2P approval, and SMS delivery are intentionally excluded from production requirements. Existing SMS governance records remain disabled and available for a later controlled rollout.</p></section>
  <EmailGovernanceAdmin/>
  <button className={action} onClick={()=>downloadSql('20270130000000_production_email_automation.sql',productionEmailSql)}>Download production email automation SQL</button>
  <button className={action} onClick={()=>downloadSql('orellis-current-family-facility-onboarding-repair.sql',onboardingRepairBundle)}>Download family &amp; facility onboarding repair</button>
  <button className={action} onClick={()=>downloadSql('orellis-admin-onboarding-publishing.sql',onboardingSql)}>Download onboarding &amp; publishing SQL</button>
  <button className={action} onClick={()=>downloadSql('orellis-auth-action-recovery.sql',authRecoverySql)}>Download authentication audit recovery SQL</button>
  <p className="text-sm leading-7 text-slate-600">Run the migration as postgres after earlier Orellis migrations. Do not disable row-level security. These checks do not certify HIPAA compliance, successful email delivery, or production readiness.</p>
 </section>;
}
