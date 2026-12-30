import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const sql=fs.readFileSync(new URL('../supabase/migrations/20261214000000_care_recipient_profiles.sql',import.meta.url),'utf8');
const accessSql=fs.readFileSync(new URL('../supabase/migrations/20261215000000_care_recipient_photo_access.sql',import.meta.url),'utf8');
const ui=fs.readFileSync(new URL('../src/ClientProfile.tsx',import.meta.url),'utf8');
const management=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=fs.readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const locations=fs.readFileSync(new URL('../supabase/functions/server/locations.ts',import.meta.url),'utf8');

test('care-recipient profile editing is limited to admin, recipient, or responsible family',()=>{
 assert.match(sql,/coalesce\(public\.orellis_is_admin\(\),false\) or exists/);
 assert.match(sql,/public\.orellis_v2_me\(\) in \(c\.guardian_id,c\.care_recipient_profile_id\)/);
 assert.match(sql,/orellis_client_profile_editor\(target\) is not true/);
 assert.match(sql,/client_profile_revision is distinct from expected_revision/);
});

test('care-recipient photos remain private and scoped to the acting account and client',()=>{
 assert.match(sql,/split_part\(new_path,'\/',1\)<>auth\.uid\(\)::text/);
 assert.match(sql,/split_part\(new_path,'\/',2\)<>'clients'/);
 assert.match(sql,/split_part\(new_path,'\/',3\)<>target::text/);
 assert.match(sql,/not exists\(select 1 from public\.clients where avatar_path=name\)/);
 assert.doesNotMatch(sql,/values\('profile-photos','profile-photos',true/);
});

test('family and administrators receive a bounded non-clinical profile editor',()=>{
 assert.match(ui,/preferred_name.*about_me.*avatar_path/s);
 assert.match(ui,/Do not enter diagnoses, medication details, identity numbers, or urgent care instructions/);
 assert.match(ui,/I am the care recipient, responsible person, or authorized administrator/);
 assert.match(ui,/photoBlob\(photo\)/);
 assert.match(management,/care_recipient_profile_id/);
 assert.match(management,/admin-service-location/);
 assert.match(locations,/client\.rpc\('orellis_admin_save_client_v2'/);
});

test('assigned providers can view but cannot edit care-recipient photos',()=>{
 assert.match(accessSql,/s\.assigned_staff_id=public\.orellis_v2_me\(\)/);
 assert.match(accessSql,/s\.status in \('CONFIRMED','COMPLETED','APPROVED'\)/);
 assert.doesNotMatch(accessSql,/update public\.clients|insert into storage\.objects/);
 assert.match(backend,/async function clientWithPhoto/);
 assert.match(backend,/preferred_name: c\.preferred_name, about_me: c\.about_me, avatar_url: c\.avatar_url/);
});

test('family and provider views use the care-recipient photo separately from account owners',()=>{
 assert.match(app,/Person receiving care/);
 assert.match(app,/Responsible family member/);
 assert.match(app,/Edit picture & information/);
 assert.match(app,/DemoClientProfile value=\{demoRecipient\}/);
 assert.match(app,/demoRecipient\.avatarUrl/);
 assert.match(app,/Responsible family member[\s\S]*Person receiving care/);
 assert.match(app,/tab!=='Account'&&<div className="flex items-center justify-between gap-2">/);
 assert.match(ui,/workspace-feature-card.*bg-navy/);
 assert.match(ui,/CardWatermark/);
 assert.match(app,/CareRecipientPhoto large/);
 assert.match(app,/clientPhoto:assignedRecipient\?\.avatar_url/);
 assert.match(app,/rounded-full border-2 border-\[#1f5f91\]/);
 assert.match(app,/Caring for/);
 assert.match(app,/demo-arthur\.webp/);
 assert.match(app,/Responsible party profile/);
 assert.match(app,/Contact responsible party/);
 assert.match(app,/responsiblePhone.*responsibleEmail/s);
 assert.match(app,/For a medical emergency, call 911/);
 assert.match(app,/Security settings and unrelated family records remain hidden/);
});
