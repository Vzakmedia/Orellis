import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql=readFileSync(new URL('../supabase/migrations/20270111000000_callout_coverage_continuity.sql',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const setup=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('call-outs promote floating coverage or retain the shift on the live feed',()=>{
 assert.match(sql,/replacement:=shift_row\.floating_staff_id/);
 assert.match(sql,/assigned_staff_id=replacement/);
 assert.match(sql,/status=case when replacement is null then 'OPEN' else 'CONFIRMED' end/);
 assert.match(sql,/is_posted_to_live_feed=replacement is null/);
 assert.match(sql,/call_out_coverage_source=coverage_source/);
});

test('live-feed claims preserve restrictions and identify replacement coverage',()=>{
 assert.match(sql,/s\.previous_staff_id=actor or s\.call_out_reported_by=actor/);
 assert.match(sql,/called\.call_out_pickup_approved_at is null/);
 assert.match(sql,/call_out_coverage_source=case when call_out_reported_at is not null or call_out_reason is not null then 'LIVE_FEED'/);
});

test('family and facility workspaces keep called-out visits visible',()=>{
 assert.match(app,/Boolean\(s\.call_out_reported_at\|\|s\.call_out_reason\)/);
 assert.match(app,/Coverage pending on live shift feed/);
 assert.match(app,/Replacement caregiver confirmed from live shift feed/);
 assert.match(app,/Floating clinician promoted/);
 assert.match(backend,/call_out_coverage_source/);
 assert.match(setup,/20270111000000_callout_coverage_continuity\.sql/);
});
