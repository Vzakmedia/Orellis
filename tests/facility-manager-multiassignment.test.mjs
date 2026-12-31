import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration=readFileSync(new URL('../supabase/migrations/20270121000000_facility_manager_profiles.sql',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const admin=readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const profile=readFileSync(new URL('../src/FacilityProfileEditor.tsx',import.meta.url),'utf8');
const library=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('facility assignments preserve and backfill the legacy primary manager',()=>{
 assert.match(migration,/create table if not exists public\.facility_managers/);
 assert.match(migration,/primary key\(facility_id,profile_id\)/);
 assert.match(migration,/insert into public\.facility_managers\(facility_id,profile_id,manager_title,active,is_primary\)/);
 assert.match(migration,/from public\.facilities f join public\.profiles p on p\.id=f\.don_user_id/);
 assert.match(migration,/f\.don_user_id=public\.orellis_v2_me\(\)/);
 assert.match(migration,/fm\.profile_id=public\.orellis_v2_me\(\) and fm\.active/);
});

test('manager updates are facility-scoped and exclude contract or location fields',()=>{
 assert.match(migration,/create or replace function public\.orellis_save_facility_profile/);
 assert.match(migration,/where key not in\('facility_name','facility_type','contact_phone','website','logo_path'\)/);
 assert.match(migration,/profile_revision<>expected_revision/);
 assert.match(migration,/Only basic facility profile fields may be updated/);
 assert.doesNotMatch(profile,/rn_bill_rate|agency_fee_percent|service_latitude|net_terms/);
 assert.match(profile,/Service address, contract rates, payment terms, assignments, and access are administrator-managed/);
});

test('private facility logos are restricted to an assigned facility folder',()=>{
 assert.match(migration,/values\('facility-logos','facility-logos',false,5242880/);
 assert.match(migration,/bucket_id='facility-logos'/);
 assert.match(migration,/public\.orellis_v2_facility\(nullif\(\(storage\.foldername\(name\)\)\[1\],''\)::uuid\)/);
 assert.match(migration,/split_part\(new_logo,'\/',1\)<>target::text/);
 assert.match(profile,/supabase\.storage\.from\('facility-logos'\)\.upload/);
 assert.match(profile,/metadata removed/);
});

test('live facility workspace supports selection and separates account identity from facility details',()=>{
 assert.match(backend,/facilityManagers: FacilityManager\[\]/);
 assert.match(backend,/supabase\.from\('facility_managers'\)\.select/);
 assert.match(backend,/postShifts: \(request: PostRequest & \{ staff_needed: number \}, facilityId: string\)/);
 assert.match(app,/Working facility/);
 assert.match(app,/cloud\.postShifts\(\{\.\.\.request,staff_needed:Number\(staffNeeded\)\},facility\.id\)/);
 assert.match(app,/FacilityProfileEditor/);
 assert.match(profile,/Facility type/);
 assert.match(profile,/Main facility phone/);
 assert.match(profile,/Facility location/);
 assert.match(profile,/Facility website/);
 assert.doesNotMatch(profile,/Account manager \/ DON|Account title|Account role/);
 assert.match(app,/const managerRole=facilityAssignment\?\.manager_title\|\|cloud\.profile\?\.title_badge/);
 assert.match(app,/<ProfileSettings roleLabel=\{live\?managerRole:undefined\}/);
});

test('admin can audit and assign multiple titled managers without removing the primary link',()=>{
 assert.match(migration,/create or replace function public\.orellis_admin_set_facility_managers/);
 assert.match(migration,/The legacy primary manager must remain in the active assignment list/);
 assert.match(migration,/FACILITY_MANAGERS_UPDATED/);
 assert.match(admin,/Additional manager \/ DON assignments/);
 assert.match(admin,/One account may be assigned to multiple facilities/);
 assert.match(admin,/Account role: Facility manager \/ DON/);
 assert.match(admin,/orellis_admin_set_facility_managers/);
 assert.match(library,/20270121000000_facility_manager_profiles\.sql/);
});

test('all assigned managers receive immediate and scheduled facility shift notifications',()=>{
 assert.match(migration,/union select fm\.profile_id from public\.facility_managers fm where fm\.facility_id=shift_row\.facility_id and fm\.active/);
 assert.match(migration,/union select s\.id,fm\.profile_id from candidates s join public\.facility_managers fm on fm\.facility_id=s\.facility_id and fm\.active/);
});
