import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const compiled = ts.transpileModule(read('src/lib/payroll-csv.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { csvCell, payrollCsv } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const row = {
  shift_id:'shift-1', staff_id:'staff-1', staff_name:'Jordan, "J"', service_date:'2026-12-01', role:'RN',
  clock_in_utc:'2026-12-01T13:00:00Z', clock_out_utc:'2026-12-01T21:00:00Z',
  unpaid_meal_minutes:30, paid_seconds:27000, payable_hours:7.5,
  reference_hourly_pay_rate_usd:48, approved_at:'2026-12-02T12:00:00Z', approved_by:'reviewer-1',
  vitals:{ secret:true }, progress_note:'Not for payroll', client_name:'Private patient',
};
const batch = rows => ({ id:'batch-1', created_at:'2026-12-03T00:00:00Z', rows });
test('CSV quotes content and neutralizes spreadsheet formulas including whitespace prefixes', () => {
  assert.equal(csvCell('Jordan, "J"'), '"Jordan, ""J"""');
  for (const value of ['=1+1','+SUM(A1)','-1+1','@SUM(A1)','  =1+1','\t=1+1','\rtest']) assert.ok(csvCell(value).startsWith('"\''));
});
test('CSV includes immutable batch identifiers and only allowlisted payroll fields', () => {
  const csv = payrollCsv(batch([row]));
  assert.ok(csv.startsWith('\uFEFF"export_id"'));
  assert.match(csv, /"7\.500000"/);
  assert.match(csv, /"48\.00"/);
  assert.match(csv, /"batch-1"/);
  assert.doesNotMatch(csv, /vitals|secret|Private patient|progress_note|Not for payroll/);
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv, payrollCsv(batch([row])));
});
test('CSV rejects empty, duplicate, unapproved, or invalid numeric rows', () => {
  assert.throws(() => payrollCsv(batch([])));
  assert.throws(() => payrollCsv(batch([row, row])));
  for (const change of [{approved_at:''},{approved_by:''},{paid_seconds:-1},{payable_hours:NaN},{reference_hourly_pay_rate_usd:Infinity}]) assert.throws(() => payrollCsv(batch([{...row,...change}])));
});
test('database contract protects snapshots, approval provenance, source versions and duplicate exports', () => {
  const sql = read('supabase/migrations/20261210000000_payroll_exports.sql');
  assert.match(sql, /revoke all on public\.payroll_exports,public\.payroll_export_shifts from public,anon,authenticated/);
  assert.match(sql, /coalesce\(auth\.jwt\(\)->>'aal',''\)='aal2'/);
  assert.match(sql, /s\.status='APPROVED' and s\.approved_at is not null and s\.approved_by is not null/);
  assert.match(sql, /e\.signed_at is not null/);
  assert.match(sql, /shift_id uuid primary key/);
  assert.match(sql, /expected->>\(r->>'shift_id'\)=r->>'version'/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /for update/);
  assert.match(sql, /More than 500 eligible records/);
  assert.doesNotMatch(sql, /s\.bill_rate|e\.progress_note|e\.vitals|e\.signature_image/);
});
