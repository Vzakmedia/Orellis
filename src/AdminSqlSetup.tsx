const sqlModules=import.meta.glob('../supabase/migrations/*.sql',{eager:true,query:'?raw&orellis=20270131',import:'default'}) as Record<string,string>;
const migrations=Object.entries(sqlModules).map(([path,sql])=>({file:path.split('/').pop()!,sql})).sort((a,b)=>a.file.localeCompare(b.file));
const currentFiles=new Set([
 '20261230000000_shift_save_contract_repair.sql',
 '20261231000000_live_client_care_plans.sql',
 '20270101000000_family_shift_care_plan_adjustments.sql',
 '20270102000000_evv_clock_in_contract_repair.sql',
 '20270103000000_live_demo_data_isolation.sql',
 '20270104000000_caregiver_responsible_party_access.sql',
 '20270105000000_admin_shift_feed_care_settings.sql',
 '20270106000000_admin_dispatch_command.sql',
 '20270107000000_staff_callout_automation.sql',
 '20270108000000_staff_callout_notification_compatibility.sql',
 '20270109000000_callout_pickup_restrictions.sql',
 '20270110000000_standard_staff_scheduling.sql',
 '20270111000000_callout_coverage_continuity.sql',
 '20270112000000_evv_clock_out_location_enforcement.sql',
 '20270113000000_live_facility_service_locations.sql',
 '20270114000000_facility_don_link_enforcement.sql',
 '20270115000000_facility_live_feed_posting.sql',
 '20270116000000_facility_manage_posted_shifts.sql',
 '20270117000000_contract_pricing_and_client_rate_privacy.sql',
 '20270118000000_tax_documents_license_evidence.sql',
 '20270119000000_started_shift_feed_expiration.sql',
 '20270120000000_shift_activity_notifications.sql',
 '20270121000000_facility_manager_profiles.sql',
 '20270122000000_staff_facility_manager_access.sql',
 '20270123000000_admin_family_facility_onboarding_repair.sql',
 '20270124000000_gusto_oauth_connection.sql',
 '20270125000000_gusto_company_employee_mapping.sql',
 '20270126000000_scoped_notification_preferences.sql',
 '20270127000000_started_shift_feed_expiration_repair.sql',
 '20270128000000_private_home_care_plan_scope.sql',
 '20270129000000_administrative_role_foundation.sql',
 '20270130000000_production_email_automation.sql',
 '20270131000000_delegated_admin_rpc_conversion.sql',
 '20270201000000_administrator_onboarding_and_role_management.sql',
 '20270202000000_administrators_as_company_staff.sql',
 '20270203000000_facility_realtime_coverage_and_auto_clockout.sql',
 '20270204000000_auto_closed_facility_timecard_approval.sql',
 '20270215000000_facility_multi_staff_shift_posting.sql',
 '20270217000000_clear_read_notifications.sql',
 '20270218000000_admin_provider_integrations.sql',
]);
const inboxSteps=[
 {file:'20261218000000_website_email_inquiries.sql',label:'Create the private website enquiry table',detail:'Run this first only if the inquiry table is missing. Despite the filename, this file does not send email.'},
 {file:'20270206000000_admin_inquiry_inbox.sql',label:'Add the admin Messages inbox',detail:'Run this after the inquiry table and the administrative role foundation are in place. It adds enquiry pathways, shared statuses, and per-admin read tracking.'},
 {file:'20270207000000_website_inquiry_outbound_email.sql',label:'Add outbound enquiry email',detail:'Run this after the inbox migration to enable records for staff alerts and admin replies. No incoming mail or DNS changes are needed.'},
] as const;
const scheduledEvvFile='20270208000000_scheduled_evv_and_overtime_review.sql';
const evvFinancialFile='20270209000000_evv_financial_cutoff_and_location_guards.sql';
const evvGraceFile='20270216000000_evv_clockout_grace_period.sql';
const labels:Record<string,string>={
 '20261230000000_shift_save_contract_repair.sql':'Current shift save contract',
 '20261231000000_live_client_care_plans.sql':'Live client care plans and service locations',
 '20270101000000_family_shift_care_plan_adjustments.sql':'Family/responsible-party per-visit care-plan editing',
 '20270102000000_evv_clock_in_contract_repair.sql':'Verified EVV clock-in repair',
 '20270103000000_live_demo_data_isolation.sql':'Live-account demo-data isolation',
 '20270104000000_caregiver_responsible_party_access.sql':'Assigned caregiver access to responsible-party contact',
 '20270105000000_admin_shift_feed_care_settings.sql':'Admin shift feeds, care settings, and optional floating staff',
 '20270106000000_admin_dispatch_command.sql':'Agency Admin & Dispatch Command workflows',
 '20270107000000_staff_callout_automation.sql':'Caregiver and RN call-out automation',
 '20270108000000_staff_callout_notification_compatibility.sql':'Staff call-out compatibility repair',
 '20270109000000_callout_pickup_restrictions.sql':'Call-out shift pickup restrictions and admin approval',
 '20270110000000_standard_staff_scheduling.sql':'Standard weekday, off-day, and permanent staff scheduling',
 '20270111000000_callout_coverage_continuity.sql':'Call-out coverage continuity for families and facilities',
 '20270112000000_evv_clock_out_location_enforcement.sql':'Verified service-geofence enforcement at clock-out',
 '20270113000000_live_facility_service_locations.sql':'Live facility structured service-location save contract',
 '20270114000000_facility_don_link_enforcement.sql':'Required active facility DON linkage',
 '20270115000000_facility_live_feed_posting.sql':'Facility DON live shift-feed posting repair',
 '20270116000000_facility_manage_posted_shifts.sql':'Facility DON posted-shift edit and cancellation',
 '20270117000000_contract_pricing_and_client_rate_privacy.sql':'Admin contract pricing, locked staff pay, and client rate privacy',
 '20270118000000_tax_documents_license_evidence.sql':'W-2 document delivery and license verification evidence',
 '20270119000000_started_shift_feed_expiration.sql':'Automatic started-shift feed expiration',
 '20270120000000_shift_activity_notifications.sql':'Shift lifecycle in-app and email notifications',
 '20270121000000_facility_manager_profiles.sql':'Multi-facility manager assignments, facility profiles, and private logos',
 '20270122000000_staff_facility_manager_access.sql':'Assigned staff access to facility branding and manager contacts',
 '20270123000000_admin_family_facility_onboarding_repair.sql':'Family and facility-manager onboarding availability repair',
 '20270124000000_gusto_oauth_connection.sql':'Gusto OAuth connection and encrypted token storage',
 '20270125000000_gusto_company_employee_mapping.sql':'Gusto company identity and manual employee mapping',
 '20270126000000_scoped_notification_preferences.sql':'Scoped notification streams and account preferences',
 '20270127000000_started_shift_feed_expiration_repair.sql':'Self-verifying started-shift feed expiration repair',
 '20270128000000_private_home_care_plan_scope.sql':'Private family home-care plan scope',
 '20270129000000_administrative_role_foundation.sql':'Least-privilege administrative role foundation',
 '20270130000000_production_email_automation.sql':'Production email retries and automation health',
 '20270131000000_delegated_admin_rpc_conversion.sql':'Delegated administrator RPCs and provider readiness access',
 '20270201000000_administrator_onboarding_and_role_management.sql':'Dedicated administrator onboarding and audited role management',
 '20270202000000_administrators_as_company_staff.sql':'Administrators as payroll-provider company staff',
 '20270203000000_facility_realtime_coverage_and_auto_clockout.sql':'Facility realtime coverage and scheduled auto-clockout enforcement',
 '20270204000000_auto_closed_facility_timecard_approval.sql':'Auto-closed facility timecard supervisor approval',
 '20270215000000_facility_multi_staff_shift_posting.sql':'Facility multi-staff shift posting',
 '20270217000000_clear_read_notifications.sql':'Clear read notifications',
 '20270218000000_admin_provider_integrations.sql':'Admin provider integrations (Supabase Vault)',
 ...Object.fromEntries(inboxSteps.map(step=>[step.file,step.label])),
 [scheduledEvvFile]:'Scheduled EVV clock-out and overtime approval',
 [evvFinancialFile]:'EVV financial cutoff and manual clock-out location checks',
 [evvGraceFile]:'Five-minute EVV clock-out grace period',
};
const button='inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60';
function save(name:string,content:string){const url=URL.createObjectURL(new Blob([content],{type:'text/plain'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function bundle(rows:typeof migrations){return rows.map(({file,sql})=>`-- ============================================================\n-- ${file}\n-- ============================================================\n\n${sql.trim()}\n`).join('\n');}
function title(file:string){return labels[file]||file.replace(/^\d+_/,'').replace(/\.sql$/,'').replace(/_/g,' ');}

export function AdminSqlSetup(){
 const current=migrations.filter(item=>currentFiles.has(item.file));
 const scheduledEvv=migrations.find(item=>item.file===scheduledEvvFile);
 const evvFinancial=migrations.find(item=>item.file===evvFinancialFile);
 const evvGrace=migrations.find(item=>item.file===evvGraceFile);
 return <div className="space-y-6">
  <section className="rounded-2xl border border-[#dfc77d] bg-[#fcf9ef] p-5">
   <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Administrator SQL library</p>
   <h2 className="mt-2 font-serif text-2xl font-semibold">Database migration reference library</h2>
   <p className="mt-3 text-sm leading-7 text-slate-700">These files remain visible after successful deployment for audit and recovery. Their presence does not indicate that setup is pending. These buttons only download files; they do not apply migrations or change live data. Run a file only when a specific database check identifies it as missing.</p>
   <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><strong>Use the right path.</strong> For an existing Orellis database, apply only missing current repairs in order. The full archive is for a clean schema and contains historical migrations that should not be blindly rerun over a partially migrated database. Never disable RLS or change table ownership.</div>
  </section>
  <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
   <h2 className="font-serif text-xl font-semibold">Scheduled EVV clock-out and overtime</h2>
   <p className="text-sm leading-6 text-slate-700">Test in staging first. This migration requires the existing EVV, payroll, billing and admin role migrations plus Supabase Cron. Applying it schedules a job that will close eligible overdue open visits. Downloading does not apply it.</p>
   {scheduledEvv && <button type="button" className={button} onClick={()=>save(scheduledEvv.file,scheduledEvv.sql)}>Download scheduled EVV SQL</button>}
   {evvFinancial && <div className="space-y-2 border-t border-slate-200 pt-3"><p className="text-sm leading-6 text-slate-700">After scheduled EVV is installed, test this follow-up in staging. It updates the financial cutoff and manual clock-out checks without changing the cron job or previously recorded exports.</p><button type="button" className={button} onClick={()=>save(evvFinancial.file,evvFinancial.sql)}>Download EVV cutoff and location checks SQL</button></div>}
   {evvGrace && <div className="space-y-2 border-t border-slate-200 pt-3"><p className="text-sm leading-6 text-slate-700">Apply after the scheduled EVV and financial cutoff migrations. This gives staff five minutes to clock out manually without changing paid time or the scheduler.</p><button type="button" className={button} onClick={()=>save(evvGrace.file,evvGrace.sql)}>Download five-minute clock-out grace period SQL</button></div>}
  </section>
  <section aria-labelledby="inbox-sql-title" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
   <div><h2 id="inbox-sql-title" className="font-serif text-xl font-semibold">Website enquiries &amp; admin inbox</h2><p className="mt-1 text-sm leading-6 text-slate-700">Download the missing files below and run them in order in the SQL Editor of the Supabase project connected to the website. If you already created the inquiry table, skip Step 1. Downloads don’t apply SQL or deploy the Edge Function.</p></div>
   <ol className="grid gap-3 md:grid-cols-2">{inboxSteps.map((step,index)=>{
    const migration=migrations.find(item=>item.file===step.file);
    return <li key={step.file} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
     <p className="text-sm font-semibold text-[#795b0c]">Step {index+1}</p>
     <h3 className="mt-1 font-serif text-lg font-semibold">{step.label}</h3>
     <p className="mt-2 text-sm leading-6 text-slate-700">{step.detail}</p>
     <p className="mt-2 break-all text-sm text-slate-700">{step.file}</p>
     {migration?<button type="button" className={`${button} mt-4`} onClick={()=>save(step.file,migration.sql)}>{['Download enquiry table SQL','Download inbox SQL','Download outbound email SQL'][index]}</button>:<p role="status" className="mt-4 text-sm font-semibold text-red-900">This file isn’t available in the current build.</p>}
    </li>;
   })}</ol>
  </section>
  <section className="space-y-4">
   <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-serif text-xl font-semibold">Current live-care repairs</h2><p className="mt-1 text-sm leading-6 text-slate-600">Includes family per-visit task editing, client care plans, verified clock-in, and live/demo isolation.</p></div><button className={button} onClick={()=>save('orellis-current-live-care-repairs-ordered.sql',bundle(current))}>Download current repairs bundle</button></div>
   <div className="grid gap-3 md:grid-cols-2">{current.map((item,index)=><article key={item.file} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-[#795b0c]">Step {index+1}</p><h3 className="mt-2 font-serif text-lg font-semibold">{title(item.file)}</h3><p className="mt-2 break-all text-xs text-slate-600">{item.file}</p><button className={`${button} mt-4`} onClick={()=>save(item.file,item.sql)}>Download SQL</button></article>)}</div>
  </section>
  <section className="space-y-4 border-t border-slate-200 pt-6">
   <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-serif text-xl font-semibold">Complete migration archive</h2><p className="mt-1 text-sm leading-6 text-slate-600">{migrations.length} SQL files in chronological order. Use the combined bundle only for a clean compatible schema.</p></div><button className={button} onClick={()=>save('orellis-all-sql-migrations-ordered.sql',bundle(migrations))}>Download full ordered archive</button></div>
   <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">{migrations.map((item,index)=><div key={item.file} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="text-sm font-semibold">{index+1}. {title(item.file)}</p><p className="mt-1 break-all text-xs text-slate-600">{item.file}</p></div><button className={button} onClick={()=>save(item.file,item.sql)}>Download</button></div>)}</div>
  </section>
 </div>;
}
