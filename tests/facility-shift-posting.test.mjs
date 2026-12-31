import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { facilityOpeningCount, facilityPostingLimits, includedFacilityShiftDays, lastFacilityShiftDay, shiftDateRange } from '../src/lib/facility-shift-posting.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20270215000000_facility_multi_staff_shift_posting.sql');

test('the range is inclusive, and skipped dates produce no openings', () => {
  const range = shiftDateRange('2027-03-13', '2027-03-16');
  assert.deepEqual(range, ['2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16']);
  const included = includedFacilityShiftDays(range, ['2027-03-14', '2027-02-28']);
  assert.deepEqual(included, ['2027-03-13', '2027-03-15', '2027-03-16']);
  assert.equal(facilityOpeningCount(included, 3), 9);
  assert.equal(facilityOpeningCount(includedFacilityShiftDays(range, range), 3), 0);
  assert.equal(facilityOpeningCount(shiftDateRange('2027-03-13', '2027-03-13'), 1), 1);
});

test('date range and staff count reject invalid or excessive input', () => {
  assert.deepEqual(shiftDateRange('2028-02-28', '2028-03-01'), ['2028-02-28', '2028-02-29', '2028-03-01']);
  assert.deepEqual(shiftDateRange('2027-02-29', '2027-03-03'), []);
  assert.deepEqual(shiftDateRange('2027-03-03', '2027-03-02'), []);
  assert.deepEqual(shiftDateRange('2027-03-03', ''), []);
  assert.equal(lastFacilityShiftDay('2027-03-15'), '2027-04-14');
  assert.equal(shiftDateRange('2027-03-15', '2027-04-14').length, facilityPostingLimits.rangeDays);
  assert.deepEqual(shiftDateRange('2027-03-15', '2027-04-15'), []);
  for (const count of [0, -1, 2.5, 21, NaN, Infinity]) assert.equal(facilityOpeningCount(['2027-03-13'], count), 0);
});

test('live posting validates access and the complete request before inserting individual openings', () => {
  assert.match(sql, /role='facility_don' and access_status='ACTIVE'/);
  assert.match(sql, /orellis_mfa_satisfied\(\) is distinct from true/);
  assert.match(sql, /id=facility and public\.orellis_v2_facility\(id\) and not archived/);
  assert.match(sql, /jsonb_array_length\(request->'dates'\) \* staff_needed > 100/);
  assert.match(sql, /select array_agg\(distinct day::date/);
  assert.match(sql, /at time zone 'America\/New_York'\) <= now\(\)/);
  assert.equal([...sql.matchAll(/insert into public\.shifts/g)].length, 1);
  assert.match(sql, /0,0,case when urgent then 4 else 0 end,'OPEN',null,null,true,false,'ONE_TIME',urgent\s+from unnest\(service_dates\) as dates\(day\)\s+cross join generate_series\(1,staff_needed\)/);
  assert.match(sql, /from public,anon,authenticated;\s+grant execute .* to authenticated;/);
  assert.match(read('supabase/migrations/20270111000000_callout_coverage_continuity.sql'), /This shift overlaps your confirmed schedule/);
});

test('the form shares selected days between preview, demo and the live payload without changing edit semantics', () => {
  const app = read('src/App.tsx');
  const backend = read('src/lib/backend.tsx');
  assert.match(app, /aria-pressed=\{selected\} onClick=\{\(\) => onToggle\(day\)\}/);
  assert.match(app, /const postingDates = includedFacilityShiftDays\(rangeDays, skippedInRange\)/);
  assert.match(app, /dates: postingDates/);
  assert.match(app, /if\(editingShiftId\)await cloud\.managePostedShift\(editingShiftId,request\);else await cloud\.postShifts/);
  assert.match(app, /postingDates\.flatMap\(day => Array\.from\(\{ length: Number\(staffNeeded\) \}/);
  assert.match(app, /showPostedDates\(postingDates\)/);
  assert.match(backend, /facility\.id===facilityId&&\(authorizedIds\.has\(facility\.id\)\|\|facility\.don_user_id===profile\.id\)/);
  assert.match(backend, /staff_needed!==1\|\|request\.dates\.length>7/);
});
