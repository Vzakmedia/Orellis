import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration=readFileSync(new URL('../supabase/migrations/20270126000000_scoped_notification_preferences.sql',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const setup=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('notification streams preserve recipient and selected facility isolation',()=>{
 assert.match(migration,/item\.profile_id=actor/);
 assert.match(migration,/public\.orellis_v2_facility\(active_context\)/);
 assert.match(migration,/item\.context_type<>'FACILITY' or item\.context_id=active_context/);
 assert.match(migration,/orellis_general_updates_central/);
 assert.match(migration,/stream in\('WORKSPACE','GENERAL'\)/);
});

test('preferences are account-owned and role-specific',()=>{
 assert.match(migration,/primary key\(profile_id,category\)/);
 assert.match(migration,/orellis_save_notification_preference/);
 for(const role of ['family','facility_don','caregiver_cna','clinician_rn','admin']){
  assert.match(migration,new RegExp(`when '${role}'`));
 }
 assert.match(migration,/category='GENERAL' and not show_in_app/);
});

test('central updates are MFA-gated and reject sensitive message content',()=>{
 assert.match(migration,/orellis_publish_general_update/);
 assert.match(migration,/public\.orellis_is_admin\(\).*public\.orellis_mfa_satisfied\(\)/s);
 assert.match(migration,/diagnos\|medicat\|patient\|social security\|date of birth\|medical record/);
 assert.match(migration,/p\.access_status='ACTIVE'/);
});

test('notification center separates dashboard and general streams',()=>{
 assert.match(app,/orellis_notification_workspace/);
 assert.match(app,/This dashboard/);
 assert.match(app,/General updates/);
 assert.match(app,/Notification settings/);
 assert.match(app,/activeContext=\{facility\?\.id\}/);
 assert.match(setup,/20270126000000_scoped_notification_preferences\.sql/);
});
