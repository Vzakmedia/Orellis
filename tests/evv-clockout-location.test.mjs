import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql=readFileSync(new URL('../supabase/migrations/20270112000000_evv_clock_out_location_enforcement.sql',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const setup=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('staff clock-out requires a fresh precise fix inside the configured service geofence',()=>{
 assert.match(sql,/create or replace function public\.orellis_v2_finish_evv/);
 assert.match(sql,/device_accuracy>100/);
 assert.match(sql,/6371000\*2\*asin\(sqrt/);
 assert.match(sql,/if distance>radius then raise exception 'You are outside the authorized service geofence and cannot clock out'/);
 assert.match(sql,/clock_out_latitude=device_latitude/);
 assert.match(sql,/EVV_CLOCK_OUT_VERIFIED/);
});

test('ordinary visit autosaves cannot bypass verified clock-out',()=>{
 assert.match(sql,/Clock-out requires a fresh verified location through the secure clock-out action/);
 assert.match(sql,/orellis_v2_write_evv\(target,payload,expected_revision,false\)/);
 assert.match(sql,/orellis_v2_write_evv\(target,payload,expected_revision,true\)/);
 assert.doesNotMatch(sql,/grant execute on function public\.orellis_v2_write_evv/);
 assert.match(backend,/const autosavePayload = \{ \.\.\.payload, end: 0, signature: '', signatureImage: '' \}/);
 assert.match(backend,/payload: autosavePayload/);
 assert.match(backend,/if\(activeFlush\.current\)await activeFlush\.current;\s*if\(pending\.current\)await flushVisit\(\)/);
});

test('the live sign-off flow obtains fresh GPS and calls the verified finish RPC',()=>{
 assert.match(app,/Location permission is required to clock out/);
 assert.match(app,/enableHighAccuracy:true,timeout:15000,maximumAge:0/);
 assert.match(app,/cloud\.finishVisit\(updated/);
 assert.match(backend,/supabase\.rpc\('orellis_v2_finish_evv'/);
 assert.match(backend,/clock_out_location_verified:e\.clock_out_distance_m!=null/);
 assert.match(setup,/20270112000000_evv_clock_out_location_enforcement\.sql/);
});

test('automatic overdue closure remains unsigned and supervisor reviewed',()=>{
 assert.match(sql,/Service-role automatic closure remains the/);
 const existing=readFileSync(new URL('../supabase/migrations/20261227000000_live_shift_evv_enforcement.sql',import.meta.url),'utf8');
 assert.match(existing,/auto_clocked_out=true/);
 assert.match(existing,/SUPERVISOR REVIEW REQUIRED/);
});
