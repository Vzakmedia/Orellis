import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../supabase/migrations/20270208000000_scheduled_evv_and_overtime_review.sql', import.meta.url), 'utf8');
const manual = readFileSync(new URL('../supabase/migrations/20270112000000_evv_clock_out_location_enforcement.sql', import.meta.url), 'utf8');
const scheduler = readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts', import.meta.url), 'utf8');
const worker = sql.slice(sql.indexOf('create or replace function public.orellis_run_scheduled_evv_clockout'), sql.indexOf('create or replace function public.orellis_auto_clockout_overdue_visits'));
const payroll = sql.slice(sql.indexOf('create or replace function public.orellis_payroll_sources'), sql.indexOf('create or replace function public.orellis_billing_sources'));
const billing = sql.slice(sql.indexOf('create or replace function public.orellis_billing_sources'), sql.indexOf('create or replace function public.orellis_v2_approve_shift'));

test('automatic EVV closes from database time with an independent cron, never browser location or a signature', () => {
  assert.match(sql, /cron\.schedule\('orellis-scheduled-evv-clockout','\* \* \* \* \*','select public\.orellis_run_scheduled_evv_clockout\(\)'\)/);
  assert.match(sql, /revoke all on function[\s\S]*public\.orellis_run_scheduled_evv_clockout\(\)[\s\S]*from public,anon,authenticated/);
  assert.match(sql, /auth\.role\(\) is distinct from 'service_role'/);
  assert.match(worker, /bounds\.cutoff<=now\(\)/);
  assert.match(worker, /s\.status='CONFIRMED' and not s\.is_demo/);
  assert.match(worker, /for update of s skip locked/);
  assert.match(worker, /where id=r\.log_id and clock_out_at is null/);
  assert.doesNotMatch(worker, /clock_out_latitude\s*=|signed_at\s*=|signer_name\s*=/);
  assert.match(manual, /if distance>radius then raise exception 'You are outside/);
});

test('only a scoped pre-end approval can extend the posted clock-out cutoff', () => {
  assert.match(sql, /s\.shift_date\+case when s\.end_time::time<=s\.start_time::time then 1 else 0 end[\s\S]*at time zone 'America\/New_York'/);
  assert.match(sql, /s\.assigned_staff_id is distinct from actor/);
  assert.match(sql, /public\.orellis_can_review_shift_overtime\(s\) is not true/);
  assert.match(sql, /hours\.seconds>0/);
  assert.match(worker, /o\.status='APPROVED'[\s\S]*o\.staff_id=s\.assigned_staff_id[\s\S]*o\.reviewed_at<o\.posted_end/);
  assert.match(worker, /make_interval\(mins=>coalesce\(o\.minutes,0\)\)/);
});

test('system-closed payroll and invoice hours use approved, bounded time and keep the signature policy for manual EVV', () => {
  assert.match(worker, /auto_payable_seconds=r\.payable/);
  assert.match(payroll, /s\.status='APPROVED' and s\.approved_at is not null and s\.approved_by is not null/);
  for (const source of [payroll, billing]) {
    assert.match(source, /public\.orellis_timecard_seconds\(s,e\)/);
    assert.match(source, /e\.auto_clocked_out or \(e\.signed_at is not null/);
    assert.match(source, /hours\.seconds>0 and hours\.seconds<=86400/);
  }
  assert.match(billing, /s\.status='COMPLETED' or \(s\.approved_at is not null and s\.approved_by is not null\)/);
  assert.match(scheduler, /retryInquiryStaffAlerts\(db\)/);
});
