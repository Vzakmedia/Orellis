import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(new URL('../supabase/migrations/20270119000000_started_shift_feed_expiration.sql', import.meta.url), 'utf8');
const repair = readFileSync(new URL('../supabase/migrations/20270127000000_started_shift_feed_expiration_repair.sql', import.meta.url), 'utf8');
const claimMigration = readFileSync(new URL('../supabase/migrations/20270111000000_callout_coverage_continuity.sql', import.meta.url), 'utf8');
const backend = readFileSync(new URL('../src/lib/backend.tsx', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../src/AgencyManagement.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('started open shifts are unposted without deleting schedule history', () => {
  assert.match(migration, /create or replace function public\.orellis_expire_started_shift_feed\(\)/);
  assert.match(migration, /set is_posted_to_live_feed = false/);
  assert.match(migration, /status = 'OPEN'/);
  assert.match(migration, /assigned_staff_id is null/);
  assert.match(migration, /not is_demo/);
  assert.match(migration, /\(\(shift_date \+ start_time::time\) at time zone 'America\/New_York'\) <= now\(\)/);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.shifts/i);
});

test('feed cleanup is authenticated and runs before live feed reads', () => {
  assert.match(migration, /auth_user_id = auth\.uid\(\)/);
  assert.match(migration, /access_status = 'ACTIVE'/);
  assert.match(migration, /grant execute on function public\.orellis_expire_started_shift_feed\(\) to authenticated/);
  assert.match(backend, /await supabase\.rpc\('orellis_expire_started_shift_feed'\)/);
  assert.match(admin, /await supabase\.rpc\('orellis_expire_started_shift_feed'\)/);
});

test('missing cleanup setup never blocks existing schedules and admin records', () => {
  assert.match(backend, /if \(expiry\.error\) \{[\s\S]*continuing with filtered live reads/);
  assert.doesNotMatch(backend, /if \(expiry\.error\) throw expiry\.error/);
  assert.match(admin, /Existing records remain available\. Automatic started-shift feed cleanup is unavailable; verify the function and reload the PostgREST schema cache/);
  assert.doesNotMatch(admin, /if\(expiry\.error\)\{[^}]*setLoading\(false\);return;/);
  assert.match(admin, /startedShiftFeedExpirationSql/);
  assert.match(admin, /20270127000000_started_shift_feed_expiration_repair\.sql/);
  assert.match(admin, /shiftFeedExpirationMissing\?downloadStartedShiftFeedExpiration/);
  assert.match(admin, /no Edge Function redeploy is required/);
});

test('the current repair proves installation before reporting success', () => {
  assert.match(repair, /drop function if exists public\.orellis_expire_started_shift_feed\(\)/);
  assert.match(repair, /create function public\.orellis_expire_started_shift_feed\(\)/);
  assert.match(repair, /to_regprocedure\('public\.orellis_expire_started_shift_feed\(\)'\) is null/);
  assert.match(repair, /raise exception 'Started-shift feed expiration RPC was not installed; transaction rolled back'/);
  assert.match(repair, /notify pgrst, 'reload schema'/);
  assert.match(repair, /as installed_function/);
});

test('stale clients still cannot claim a shift after its Eastern start time', () => {
  assert.match(claimMigration, /select \* into s from public\.shifts where id=target for update/);
  assert.match(claimMigration, /\(\(s\.shift_date\+s\.start_time::time\) at time zone 'America\/New_York'\)<=now\(\)/);
  assert.match(claimMigration, /This shift has already started/);
});

test('the administrative feed also hides a started row before cleanup completes', () => {
  assert.match(admin, /Date\.parse\(easternInstant\(row\.shift_date,row\.start_time\)\)>feedNow/);
  assert.match(admin, /window\.setInterval\(update,60000\)/);
  assert.match(app, /Date\.parse\(shift\.startsAt\|\|''\)<=facilityNow/);
});
