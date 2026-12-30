import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20261227000000_live_shift_evv_enforcement.sql',import.meta.url),'utf8');
const clockInRepair=readFileSync(new URL('../supabase/migrations/20270102000000_evv_clock_in_contract_repair.sql',import.meta.url),'utf8');
const scheduler=readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts',import.meta.url),'utf8');

test('live shift feed excludes persisted demo rows while local demo geofence remains',()=>{
 assert.match(app,/cloud\.shifts\.filter\(s=>!s\.is_demo\)/);
 assert.match(app,/<Geofence role=\{role\}/);
 assert.match(backend,/is_demo:Boolean\(s\.is_demo\)/);
});

test('live clock-in obtains a fresh precise browser location and calls the verified RPC',()=>{
 assert.match(app,/navigator\.geolocation\.getCurrentPosition/);
 assert.match(app,/enableHighAccuracy:true,timeout:15000,maximumAge:0/);
 assert.match(app,/cloud\.startVisit\(position\.coords\.latitude,position\.coords\.longitude,position\.coords\.accuracy\)/);
 assert.match(backend,/supabase\.rpc\('orellis_v2_start_evv'/);
 assert.match(app,/Verified clock-in is not ready for this account\. Contact Orellis support/);
 assert.doesNotMatch(app,/Download EVV clock-in repair/);
});

test('narrow clock-in repair restores the missing RPC without replacing care-plan save enforcement',()=>{
 assert.match(clockInRepair,/create or replace function public\.orellis_v2_start_evv/);
 assert.match(clockInRepair,/orellis_one_evv_per_shift/);
 assert.match(clockInRepair,/clock_in_latitude numeric/);
 assert.match(clockInRepair,/starts-interval '15 minutes'/);
 assert.match(clockInRepair,/6371000\*2\*asin\(sqrt/);
 assert.match(clockInRepair,/grant execute on function public\.orellis_v2_start_evv/);
 assert.doesNotMatch(clockInRepair,/create or replace function public\.orellis_v2_save_evv/);
});

test('migration requires configured service coordinates and an administrator radius',()=>{
 assert.match(migration,/service_latitude numeric/);
 assert.match(migration,/service_longitude numeric/);
 assert.match(migration,/geofence_radius_m integer not null default 150/);
 assert.match(migration,/geofence_radius_m between 50 and 1000/);
});

test('server clock-in enforces assignment, shift time, accuracy, and Haversine geofence',()=>{
 assert.match(migration,/create or replace function public\.orellis_v2_start_evv/);
 assert.match(migration,/starts-interval '15 minutes'/);
 assert.match(migration,/device_accuracy>100/);
 assert.match(migration,/6371000\*2\*asin\(sqrt/);
 assert.match(migration,/if distance>radius/);
 assert.match(migration,/s\.is_demo/);
});

test('ordinary EVV updates cannot create an initial clock-in',()=>{
 assert.match(migration,/Clock in through verified shift start first/);
 const save=migration.slice(migration.indexOf('create or replace function public.orellis_v2_save_evv'));
 assert.doesNotMatch(save,/insert into public\.evv_logs\(shift_id,clock_in_at,revision\) values/);
});

test('overdue visits auto-close unsigned for review through service-role scheduling',()=>{
 assert.match(migration,/create or replace function public\.orellis_auto_clockout_overdue_visits/);
 assert.match(migration,/auto_clocked_out=true/);
 assert.match(migration,/SUPERVISOR REVIEW REQUIRED/);
 assert.match(migration,/grant execute on function public\.orellis_auto_clockout_overdue_visits\(\) to service_role/);
 assert.match(scheduler,/db\.rpc\("orellis_auto_clockout_overdue_visits"\)/);
});

test('daily and weekly schedules create separately dated grouped occurrences',()=>{
 assert.match(migration,/recurrence_pattern in\('DAILY','WEEKLY'\)/);
 assert.match(migration,/while occurrence<=period_end loop/);
 assert.match(migration,/jsonb_build_object\('shift_date',occurrence\)/);
 assert.match(migration,/recurrence_group_id=group_id/);
});

test('live responsible-party pictures never fall back to the Eleanor demo image',()=>{
 assert.match(app,/src=\{live\?responsibleParty\?\.avatar_url\|\|'':'\/images\/demo-eleanor\.png'\}/);
 assert.doesNotMatch(app,/responsibleParty\?\.avatar_url\|\|'\/images\/demo-eleanor\.png'/);
});
