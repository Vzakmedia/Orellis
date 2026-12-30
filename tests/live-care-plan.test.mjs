import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=fs.readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const management=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const server=fs.readFileSync(new URL('../supabase/functions/server/locations.ts',import.meta.url),'utf8');
const sql=fs.readFileSync(new URL('../supabase/migrations/20261231000000_live_client_care_plans.sql',import.meta.url),'utf8');
const shiftSql=fs.readFileSync(new URL('../supabase/migrations/20270101000000_family_shift_care_plan_adjustments.sql',import.meta.url),'utf8');
const scopeSql=fs.readFileSync(new URL('../supabase/migrations/20270128000000_private_home_care_plan_scope.sql',import.meta.url),'utf8');

test('administrators manage a bounded client care plan through a versioned client RPC',()=>{
 assert.match(management,/care_plan_summary.*Care plan summary and instructions/);
 assert.match(management,/care_plan_tasks.*Required care plan tasks · one task per line/);
 assert.match(management,/type === 'task-list'/);
 assert.match(management,/20270117000000_contract_pricing_and_client_rate_privacy\.sql\?raw/);
 assert.match(server,/client\.rpc\('orellis_admin_save_client_v2'/);
 assert.match(sql,/create or replace function public\.orellis_admin_save_client_v2/);
 assert.match(sql,/payload:=payload-'formattedAddress'/);
 assert.match(sql,/create or replace function public\.orellis_admin_save_client\(target uuid,payload jsonb,expected_version text\)/);
 assert.match(sql,/orellis_admin_save_client_v2\(target,payload-'formattedAddress',expected_version\)/);
 assert.match(sql,/declare saved_client_id uuid:=coalesce\(target,gen_random_uuid\(\)\)/);
 assert.match(sql,/from public\.shifts s where s\.client_id=target and s\.status in\('OPEN','CONFIRMED'\)/);
 assert.doesNotMatch(sql,/declare client_id uuid/);
 assert.match(sql,/clients add column if not exists service_latitude/);
 assert.match(sql,/clients add column if not exists service_longitude/);
 assert.match(sql,/clients add column if not exists geofence_radius_m integer not null default 91/);
 assert.match(sql,/Active clients require 1 to 30 care plan tasks/);
 assert.match(sql,/CLIENT_UPDATED_V2/);
});

test('client save contract mismatch offers the current repair instead of the unrelated profile SQL',()=>{
 assert.match(management,/Unsupported client field/);
 assert.match(management,/updated client save contract repair/);
 assert.match(management,/redeploy make-server-34b2ba1e/);
 assert.doesNotMatch(management,/section==='clients'\?'care-recipient profile'/);
});

test('missing client service-location columns use the self-contained client repair',()=>{
 assert.match(server,/The client service-location schema is incomplete\. Apply the latest live client care-plan SQL/);
 assert.match(management,/complete client service-location repair/);
 assert.match(management,/required coordinate and clock-in radius columns/);
});

test('live caregiver and family workspaces use assigned Supabase care-plan tasks without demo fallback',()=>{
 assert.match(backend,/care_plan: \{ summary:String\(c\.care_plan_summary\|\|''\),tasks:Array\.isArray\(c\.care_plan_tasks\)/);
 assert.match(app,/const privateHomeCare=!live\|\|assigned\?\.care_setting==='PRIVATE_HOME_CARE'/);
 assert.match(app,/const activeCareTasks=privateHomeCare\?/);
 assert.match(app,/activeCareTasks\.every\(task=>visit\.tasks\.includes\(task\)\)/);
 assert.match(app,/const authorized=visit\.tasks\.filter\(task=>activeCareTasks\.includes\(task\)\)/);
 assert.match(app,/No active care plan is assigned to this client/);
 assert.match(app,/const recipientCareTasks=live\?recipient\?\.care_plan\.tasks\|\|\[\]:careTasks/);
 assert.doesNotMatch(app,/live\?careTasks:careTasks/);
});

test('server enforces the assigned care plan during live EVV completion',()=>{
 assert.match(sql,/select c\.care_plan_tasks into required_tasks/);
 assert.match(sql,/Visit contains a task outside the assigned care plan/);
 assert.match(sql,/Complete every task in the assigned care plan/);
 assert.doesNotMatch(sql,/Complete all six ADL tasks/);
});

test('responsible parties can omit approved tasks for one future unstarted shift',()=>{
 assert.match(shiftSql,/create or replace function public\.orellis_family_adjust_shift_care_plan/);
 assert.match(shiftSql,/actor is distinct from c\.guardian_id and actor is distinct from c\.care_recipient_profile_id/);
 assert.match(shiftSql,/Only a future, unstarted visit can be adjusted/);
 assert.match(shiftSql,/The agency must publish an active care plan before this visit can be adjusted/);
 assert.match(shiftSql,/not\(c\.care_plan_tasks\?task\)/);
 assert.match(shiftSql,/FAMILY_SHIFT_CARE_PLAN_ADJUSTED/);
 assert.match(shiftSql,/'shift_id',s\.id/);
 assert.match(app,/Adjust tasks for this visit/);
 assert.match(app,/This does not change the client’s overall care plan/);
 assert.match(backend,/orellis_family_adjust_shift_care_plan/);
});

test('caregiver documentation and EVV use the effective per-shift task subset',()=>{
 assert.match(backend,/care_plan_tasks:overrideTasks\|\|baselineTasks/);
 assert.match(app,/const activeCareTasks=privateHomeCare\?/);
 assert.match(shiftSql,/orellis_effective_shift_care_tasks\(target\)/);
 assert.match(shiftSql,/Visit contains a task outside this shift care plan/);
 assert.match(shiftSql,/Complete every task in this shift care plan/);
});

test('care plans are shown and enforced only for private family home care',()=>{
 assert.match(app,/role === 'cna'&&privateHomeCare/);
 assert.match(app,/role === 'rn' \|\| !privateHomeCare \|\| activeCareTasks\.length>0/);
 assert.match(app,/role === 'cna'&&privateHomeCare \? `\$\{activeCareTasks/);
 assert.match(scopeSql,/private_home:=s\.care_setting='PRIVATE_HOME_CARE'/);
 assert.match(scopeSql,/public\.orellis_v2_role\(\)='caregiver_cna' and private_home/);
 assert.doesNotMatch(scopeSql,/care_setting in\('FACILITY','HOSPITAL','GROUP_HOME'\).*care plan/s);
});
