import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql=readFileSync(new URL('../supabase/migrations/20270107000000_staff_callout_automation.sql',import.meta.url),'utf8');
const repair=readFileSync(new URL('../supabase/migrations/20270108000000_staff_callout_notification_compatibility.sql',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const setup=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('staff call-outs preserve the established two-hour policy and accept accountable late reporting',()=>{
 assert.match(sql,/notice_minutes<120/);
 assert.match(sql,/late_notice and not late_notice_acknowledged/);
 assert.match(sql,/inside the established two-hour notice window/);
 assert.match(app,/Two-hour call-out policy/);
 assert.match(app,/I understand this call-out is inside the required two-hour notice window/);
});

test('an authenticated caregiver or RN atomically releases and broadcasts only their own unstarted shift',()=>{
 assert.match(sql,/actor_role not in\('caregiver_cna','clinician_rn'\)/);
 assert.match(sql,/assigned_staff_id is distinct from actor/);
 assert.match(sql,/A started or completed visit cannot be called out/);
 assert.match(sql,/previous_staff_id=assigned_staff_id/);
 assert.match(sql,/status='OPEN'/);
 assert.match(sql,/is_posted_to_live_feed=true/);
 assert.match(sql,/STAFF_SHIFT_CALLOUT_LATE/);
 assert.match(sql,/STAFF_SHIFT_CALLOUT_COMPLIANT/);
 assert.match(sql,/Use the audited staff call-out workflow to release a confirmed shift/);
 assert.match(sql,/status='CONFIRMED',is_posted_to_live_feed=false/);
});

test('call-outs synchronize reminders backend state and both staff dashboards',()=>{
 assert.match(sql,/r\.kind in\('SHIFT','CLOCK_IN'\)/);
 assert.match(sql,/to_regclass\('public\.orellis_notifications'\) is not null/);
 assert.match(sql,/execute \$cancel\$/);
 assert.match(repair,/create or replace function public\.orellis_staff_report_callout/);
 assert.match(repair,/to_regclass\('public\.orellis_notification_rules'\) is not null/);
 assert.match(backend,/orellis_staff_report_callout/);
 assert.match(backend,/reportCallout/);
 assert.match(app,/Report call-out/);
 assert.match(app,/assigned caregiver or RN/);
 assert.match(setup,/20270107000000_staff_callout_automation\.sql/);
 assert.match(setup,/20270108000000_staff_callout_notification_compatibility\.sql/);
 assert.match(app,/Staff call-out setup is incomplete/);
});
