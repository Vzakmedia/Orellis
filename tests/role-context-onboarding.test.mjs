import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const onboarding=readFileSync(new URL('../src/AdminOnboarding.tsx',import.meta.url),'utf8');
const management=readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const repair=readFileSync(new URL('../supabase/migrations/20270123000000_admin_family_facility_onboarding_repair.sql',import.meta.url),'utf8');

test('onboarding entry points live with their operational relationships',()=>{
 assert.match(app,/Agency staff onboarding/);
 assert.match(app,/facility_don: 'Facility DON \/ account manager'/);
 assert.match(app,/Onboard responsible party/);
 assert.match(app,/Onboard DON \/ facility manager/);
 assert.match(app,/System-wide account directory/);
 assert.doesNotMatch(app,/label: '\+ Family account'/);
 assert.match(onboarding,/lockRole/);
 assert.match(management,/Onboard responsible party for \{row\.client_name\}/);
 assert.match(management,/Onboard Facility DON \/ account manager for \{row\.facility_name\}/);
 assert.match(management,/Responsible-party account/);
 assert.match(management,/Facility DON \/ account manager/);
 assert.match(management,/Review role, login & access/);
 assert.match(app,/onManageAccount=\{profileId=>/);
 assert.match(onboarding,/contextLabel/);
 assert.match(app,/Onboard family \/ responsible party/);
 assert.match(app,/New family \/ responsible-party account/);
 assert.match(app,/New DON \/ facility-manager account/);
 assert.match(repair,/orellis_admin_onboard_profile/);
 assert.match(repair,/orellis_admin_onboarding_available/);
 assert.match(repair,/requested_role not in\('family','facility_don','caregiver_cna','clinician_rn'\)/);
 assert.match(management,/\{!embedded&&<div className="flex flex-wrap gap-2">/);
 assert.match(management,/Database repair files are kept in the dedicated SQL library, not in People &amp; access/);
 assert.match(management,/section==='shifts'\?await supabase\.rpc\('orellis_expire_started_shift_feed'\):\{error:null\}/);
});

test('agency staff has role and status filters',()=>{
 assert.match(app,/Staff type/);
 assert.match(app,/All staff/);
 assert.match(app,/Registered nurses/);
 assert.match(app,/filtered\.filter\(person=>\['caregiver_cna','clinician_rn'\]\.includes\(person\.role\)\)/);
});

test('facility posts use the DON-linked live facility and editable times',()=>{
 assert.match(backend,/facilities\.find\(facility=>facility\.id===facilityId&&\(authorizedIds\.has\(facility\.id\)\|\|facility\.don_user_id===profile\.id\)\)/);
 assert.match(backend,/facility:linkedFacility\.id/);
 assert.match(backend,/restoredLegacyFacility/);
 assert.doesNotMatch(backend,/postShifts: request => mutate\('orellis_v2_post_shifts', \{ facility: FACILITY_ID/);
 assert.match(app,/type="time" required value=\{startTime\}/);
 assert.match(app,/type="time" required value=\{endTime\}/);
 assert.match(app,/Edit posted shift/);
 assert.match(app,/Cancel posted shift/);
 assert.match(backend,/orellis_facility_manage_posted_shift/);
 assert.match(app,/Posted shifts/);
 assert.match(app,/Picked shifts/);
 assert.match(app,/To be covered/);
 assert.match(app,/Uncovered/);
 assert.match(app,/This week’s shifts/);
 assert.match(app,/This month’s shifts/);
 assert.match(app,/Filter shifts by date/);
 assert.match(app,/Awaiting clinician pickup/);
 assert.match(app,/Past · Uncovered/);
 assert.doesNotMatch(app,/const windows = \['7:00 AM/);
});

test('admin people records refresh from live profile, client, and facility changes',()=>{
 assert.match(app,/orellis-admin-people-live/);
 assert.match(app,/\['profiles','clients','facilities'\]/);
});
