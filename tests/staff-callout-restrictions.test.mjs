import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql=readFileSync(new URL('../supabase/migrations/20270109000000_callout_pickup_restrictions.sql',import.meta.url),'utf8');
const admin=readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const setup=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('staff can never reclaim the exact shift they called out from',()=>{
 assert.match(sql,/s\.previous_staff_id=actor or s\.call_out_reported_by=actor/);
 assert.match(sql,/You cannot reclaim a shift you called out from/);
});

test('same-date pickup is blocked until an administrator records approval',()=>{
 assert.match(sql,/called\.shift_date=s\.shift_date/);
 assert.match(sql,/called\.call_out_pickup_approved_at is null/);
 assert.match(sql,/Administrator approval is required before claiming another shift on a call-out date/);
 assert.match(sql,/orellis_admin_set_callout_pickup_approval/);
 assert.match(sql,/CALLOUT_DATE_PICKUP_APPROVED/);
 assert.match(sql,/CALLOUT_DATE_PICKUP_APPROVAL_REVOKED/);
});

test('admin staff profile exposes documented approval and revocation controls',()=>{
 assert.match(admin,/Call-out pickup controls/);
 assert.match(admin,/Approve same-day pickup/);
 assert.match(admin,/Revoke same-day approval/);
 assert.match(admin,/orellis_admin_set_callout_pickup_approval/);
 assert.match(admin,/Original called-out shift remains blocked/);
 assert.match(setup,/20270109000000_callout_pickup_restrictions\.sql/);
});
