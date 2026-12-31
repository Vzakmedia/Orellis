import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../supabase/migrations/20270208000000_scheduled_evv_and_overtime_review.sql', import.meta.url), 'utf8');
const manual = readFileSync(new URL('../supabase/migrations/20270112000000_evv_clock_out_location_enforcement.sql', import.meta.url), 'utf8');
const cutoff = readFileSync(new URL('../supabase/migrations/20270209000000_evv_financial_cutoff_and_location_guards.sql', import.meta.url), 'utf8');
const scheduler = readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts', import.meta.url), 'utf8');
const grace = readFileSync(new URL('../supabase/migrations/20270216000000_evv_clockout_grace_period.sql', import.meta.url), 'utf8');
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

test('both scheduled paths get a five-minute EVV grace period without changing the recorded or payable cutoff', () => {
  assert.match(grace, /create or replace function public\.orellis_run_scheduled_evv_clockout\(\)/);
  assert.match(grace, /orellis_posted_evv_end\(s\)\+make_interval\(mins=>coalesce\(o\.minutes,0\)\) cutoff/);
  assert.match(grace, /o\.status='APPROVED'[\s\S]*o\.staff_id=s\.assigned_staff_id[\s\S]*o\.reviewed_at<o\.posted_end/);
  assert.match(grace, /and bounds\.cutoff \+ interval '5 minutes' <= now\(\)/);
  assert.equal([...grace.matchAll(/interval '5 minutes'/g)].length, 1);
  assert.match(grace, /greatest\(e\.clock_in_at,bounds\.cutoff\) as close_at/);
  assert.match(grace, /orellis_auto_evv_seconds\(s,e,bounds\.cutoff\) as payable/);
  assert.match(grace, /for update of s skip locked/);
  assert.match(grace, /where id=r\.log_id and clock_out_at is null/);
  assert.match(grace, /set clock_out_at=r\.close_at,auto_clocked_out=true,auto_payable_seconds=r\.payable/);
  assert.match(sql, /return public\.orellis_run_scheduled_evv_clockout\(\)/);
  assert.doesNotMatch(grace, /cron\.schedule|signed_at\s*=|clock_out_latitude\s*=|orellis_timecard_financial_window|orellis_v2_finish_evv/);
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

test('both downstream workflows use the same bounded financial window without rewriting clinical evidence or snapshots', () => {
 const window = cutoff.slice(0, cutoff.indexOf('create or replace function public.orellis_v2_finish_evv'));
 assert.match(window, /least\(e\.clock_out_at,posted\.cutoff\+make_interval/);
 assert.match(window, /o\.shift_id=s\.id and o\.staff_id=s\.assigned_staff_id/);
 assert.match(window, /o\.posted_end=posted\.cutoff and o\.status='APPROVED' and o\.reviewed_by is not null/);
 assert.match(window, /o\.requested_at<=o\.reviewed_at and o\.reviewed_at<posted\.cutoff/);
 assert.match(window, /where id=target for update;[\s\S]*decision_time:=clock_timestamp\(\);[\s\S]*decision_time>=cutoff/);
 assert.match(window, /least\(stop_at,e\.meal_ended_at\)-greatest\(start_at,e\.meal_started_at\)/);
 assert.match(window, /select w\.paid_seconds from public\.orellis_timecard_financial_window\(s,e\)/);
 assert.match(billing, /public\.orellis_timecard_seconds\(s,e\)/);
 assert.match(window, /cross join lateral public\.orellis_timecard_financial_window\(s,e\) w/);
 assert.match(window, /'clock_out_utc',to_char\(w\.eligible_end/);
 assert.match(window, /not exists\(select 1 from public\.payroll_export_shifts/);
 assert.doesNotMatch(cutoff, /set\s+clock_out_at|cron\.schedule|alter\s+table\s+public\.(shifts|evv_logs)|update\s+public\.payroll_export_shifts/i);
});

test('capped time and staff reports remain reviewable separately from timecard approval', () => {
 assert.match(cutoff, /alter table public\.orellis_evv_time_reports enable row level security/);
 assert.match(cutoff, /revoke all on table public\.orellis_evv_time_reports from public,anon,authenticated/);
 assert.match(cutoff, /s\.assigned_staff_id is distinct from actor[\s\S]*insert into public\.orellis_evv_time_reports/);
 assert.match(cutoff, /orellis_evv_time_review[\s\S]*public\.orellis_billing_writer\(\) is not true/);
 assert.match(cutoff, /flags\.extra or flags\.meal or r\.shift_id is not null/);
 assert.match(cutoff, /revoke all on function public\.orellis_v2_write_evv\(uuid,jsonb,integer,boolean\),/);
});

test('manual location validation fails closed for missing or invalid readings and configured radii', () => {
 assert.match(cutoff, /\(device_latitude between -90 and 90\) is not true/);
 assert.match(cutoff, /\(device_longitude between -180 and 180\) is not true/);
 assert.match(cutoff, /\(device_accuracy>0 and device_accuracy<=100\) is not true/);
 assert.match(cutoff, /\(radius between 50 and 1000\) is not true/);
 assert.match(cutoff, /if \(distance<=radius\) is not true then raise exception/);
 assert.ok(cutoff.indexOf('if (distance<=radius)') < cutoff.indexOf('e:=public.orellis_v2_write_evv'));
 assert.match(cutoff, /revoke all on function public\.orellis_timecard_financial_window[\s\S]*from public,anon,authenticated/);
});
