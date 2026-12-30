import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const library=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const isolation=readFileSync(new URL('../supabase/migrations/20270103000000_live_demo_data_isolation.sql',import.meta.url),'utf8');
const responsibleAccess=readFileSync(new URL('../supabase/migrations/20270104000000_caregiver_responsible_party_access.sql',import.meta.url),'utf8');
const facilityPosting=readFileSync(new URL('../supabase/migrations/20270115000000_facility_live_feed_posting.sql',import.meta.url),'utf8');
const facilityManage=readFileSync(new URL('../supabase/migrations/20270116000000_facility_manage_posted_shifts.sql',import.meta.url),'utf8');

test('administrator SQL setup exposes every migration and the current live-care repair order',()=>{
 assert.match(app,/'SQL library'/);
 assert.match(app,/<AdminSqlSetup \/>/);
 assert.match(library,/import\.meta\.glob\('\.\.\/supabase\/migrations\/\*\.sql'/);
 assert.match(library,/Download full ordered archive/);
 assert.match(library,/Their presence does not indicate that setup is pending/);
 assert.match(library,/20270101000000_family_shift_care_plan_adjustments\.sql/);
 assert.match(library,/Family\/responsible-party per-visit care-plan editing/);
 assert.match(library,/20270103000000_live_demo_data_isolation\.sql/);
 assert.match(library,/20270104000000_caregiver_responsible_party_access\.sql/);
 assert.match(library,/20270115000000_facility_live_feed_posting\.sql/);
 assert.match(library,/20270116000000_facility_manage_posted_shifts\.sql/);
 assert.match(library,/20270127000000_started_shift_feed_expiration_repair\.sql/);
 assert.match(library,/Self-verifying started-shift feed expiration repair/);
 assert.match(library,/20270128000000_private_home_care_plan_scope\.sql/);
 assert.match(library,/Private family home-care plan scope/);
 assert.match(library,/20270129000000_administrative_role_foundation\.sql/);
 assert.match(library,/20270201000000_administrator_onboarding_and_role_management\.sql/);
 assert.match(library,/20270202000000_administrators_as_company_staff\.sql/);
 assert.match(library,/20270203000000_facility_realtime_coverage_and_auto_clockout\.sql/);
 assert.match(library,/20270204000000_auto_closed_facility_timecard_approval\.sql/);
 assert.match(library,/Least-privilege administrative role foundation/);
 assert.match(library,/20270130000000_production_email_automation\.sql/);
 assert.match(library,/Production email retries and automation health/);
 assert.match(library,/These buttons only download files; they do not apply migrations or change live data/);
});

test('facility DON can edit or cancel only their own untouched future live-feed shift',()=>{
 assert.match(facilityManage,/create or replace function public\.orellis_facility_manage_posted_shift/);
 assert.match(facilityManage,/f\.don_user_id=actor and not f\.archived/);
 assert.match(facilityManage,/shift_row\.status<>'OPEN'/);
 assert.match(facilityManage,/shift_row\.assigned_staff_id is not null/);
 assert.match(facilityManage,/exists\(select 1 from public\.evv_logs where shift_id=target\)/);
 assert.match(facilityManage,/set status='CANCELLED',is_posted_to_live_feed=false/);
 assert.match(facilityManage,/A started or past shift cannot be changed/);
});

test('facility DON requests are repaired and published to the clinician live feed',()=>{
 assert.match(facilityPosting,/create or replace function public\.orellis_v2_post_shifts/);
 assert.match(facilityPosting,/don_user_id=actor and not archived/);
 assert.match(facilityPosting,/set is_posted_to_live_feed=true/);
 assert.match(facilityPosting,/assigned_staff_id,floating_staff_id,is_posted_to_live_feed,is_demo/);
 assert.match(facilityPosting,/null,null,true,false,'ONE_TIME'/);
});

test('assigned caregiver receives only the active responsible party for a confirmed non-demo shift',()=>{
 assert.match(responsibleAccess,/create policy orellis_assigned_responsible_party_read/);
 assert.match(responsibleAccess,/s\.assigned_staff_id=public\.orellis_v2_me\(\)/);
 assert.match(responsibleAccess,/s\.status='CONFIRMED'/);
 assert.match(responsibleAccess,/not s\.is_demo/);
 assert.match(responsibleAccess,/profiles\.id in\(c\.guardian_id,c\.care_recipient_profile_id\)/);
 assert.match(responsibleAccess,/access_status='ACTIVE'/);
 assert.match(backend,/Boolean\(p\.auth_user_id\)\|\|!persistedDemoProfileIds\.has\(p\.id\)/);
});

test('linked responsible-party card stays visible while setup is incomplete',()=>{
 assert.match(app,/assignedRecipient\.guardian_id\|\|assignedRecipient\.care_recipient_profile_id/);
 assert.match(app,/caregiver responsible-party access SQL/);
 assert.match(app,/Contact profile not available/);
});

test('live backend excludes every known persisted demo relationship even before database marking',()=>{
 assert.match(backend,/function persistedDemoShift/);
 assert.match(backend,/row\.client_id===ARTHUR_ID/);
 assert.match(backend,/row\.facility_id===FACILITY_ID/);
 assert.match(backend,/persistedDemoProfileIds\.has\(row\.assigned_staff_id\)/);
 assert.match(backend,/filter\(s=>!persistedDemoShift\(s,restoredLegacyFacility\)\)/);
 assert.match(backend,/filter\(c=>c\.id!==ARTHUR_ID\)/);
 assert.match(backend,/filter\(f=>f\.id!==FACILITY_ID\|\|restoredLegacyFacility\)/);
 assert.match(backend,/filter\(e=>liveShiftIds\.has\(e\.shift_id\)\)/);
});

test('database isolation marks known seeded relationships without deleting the demo workspace',()=>{
 assert.match(isolation,/update public\.shifts set is_demo=true/);
 assert.match(isolation,/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/);
 assert.match(isolation,/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/);
 assert.match(isolation,/44444444-4444-4444-4444-444444444444/);
 assert.doesNotMatch(isolation,/delete from/);
});

test('live vital review never names or simulates contact with the demo supervising RN',()=>{
 assert.match(app,/outside \{live\?'review':'demo'\} range/);
 assert.match(app,/this screen does not automatically contact a clinician/);
 assert.match(app,/live\?<p[^>]*>Supervisor review is required/);
});
