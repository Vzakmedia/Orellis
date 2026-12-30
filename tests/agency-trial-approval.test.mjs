import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const sql = readFileSync(new URL('../supabase/migrations/20270210000000_agency_trial_approval.sql', import.meta.url), 'utf8');
const ui = readFileSync(new URL('../src/AgencyWorkspace.tsx', import.meta.url), 'utf8');
const body = name => sql.match(new RegExp(`function public\\.${name}\\([^)]*\\)[\\s\\S]+?as \\$\\$([\\s\\S]+?)\\$\\$;`))[1];

test('legacy trial RPC checks approval before provisioning and preserves existing trials', () => {
  const start = body('agency_start_trial');
  assert.match(start, /pg_advisory_xact_lock[\s\S]+if result is not null then return result; end if;[\s\S]+r\.applicant_id=actor and r\.approved_at is not null[\s\S]+if not found then raise exception[\s\S]+insert into public\.agency_organizations\(owner_id,name\) values\(actor,approved_name\)/);
  assert.doesNotMatch(start, /update public\.agency_organizations/i);
  assert.match(start, /email_confirmed_at is not null/);
});

test('requests and reviews do not provision trials or allow client-side approvals', () => {
  const request = body('agency_request_trial');
  const approve = body('agency_approve_trial_request');
  assert.match(request, /on conflict\(applicant_id\) do nothing/);
  for (const review of [approve, body('agency_pending_trial_requests')]) {
    assert.match(review, /platform\.full_access/);
    assert.match(review, /is distinct from 'aal2'/);
  }
  assert.match(approve, /applicant=auth\.uid\(\)/);
  assert.match(approve, /set approved_at=pg_catalog\.now\(\),approved_by=auth\.uid\(\)/);
  assert.doesNotMatch(request + approve, /insert into public\.agency_organizations|agency_start_trial\(/);
  assert.match(sql, /revoke all on public\.agency_trial_requests from public, anon, authenticated/);
  assert.match(sql, /for select to authenticated using \(applicant_id=auth\.uid\(\)/);
});

test('agency UI separates request, review, and explicit approved start', () => {
  assert.match(ui, /rpc\('agency_request_trial'/);
  assert.match(ui, /rpc\('agency_approve_trial_request'/);
  assert.match(ui, /trialReady&&trialRequest\?\.approved_at&&<button[\s\S]*?rpc\('agency_start_trial'/);
  assert.doesNotMatch(ui, /Start your free trial|Create agency & start free trial/);
});
