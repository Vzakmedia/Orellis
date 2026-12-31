import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const migration=readFileSync(new URL('../supabase/migrations/20270203000000_facility_realtime_coverage_and_auto_clockout.sql',import.meta.url),'utf8');
const approval=readFileSync(new URL('../supabase/migrations/20270204000000_auto_closed_facility_timecard_approval.sql',import.meta.url),'utf8');
const scheduler=readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts',import.meta.url),'utf8');

test('facility fill rate uses selected calendar shifts and live EVV state',()=>{
 assert.match(app,/const inProgress=.*shift\.clockIn&&!shift\.clockOut/);
 assert.match(app,/scheduledEndPassed/);
 assert.match(app,/const coverageShifts=calendarShifts\.filter/);
 assert.match(app,/filled\/coverageShifts\.length\*100/);
 assert.match(app,/Elapsed shifts remain in history but do not affect the pulse/i);
 assert.match(app,/on-floor requires a live clock-in before scheduled end without a clock-out/i);
 assert.match(app,/Scheduled end passed · No clock-out recorded/);
});

test('facility month view supports bounded from and to date filtering',()=>{
 assert.match(app,/Filter shifts by date range/);
 assert.match(app,/aria-label="Filter shifts from date"/);
 assert.match(app,/aria-label="Filter shifts to date"/);
 assert.match(app,/shift\.date>=shiftFromFilter/);
 assert.match(app,/shift\.date<=shiftToFilter/);
});

test('scheduled auto-clockout explicitly covers facility and home-care assignments without location',()=>{
 assert.match(migration,/s\.facility_id is not null or s\.client_id is not null/);
 assert.match(migration,/AUTO-CLOSED FACILITY SHIFT AT SCHEDULED END/);
 assert.match(migration,/clock_out_at=o\.scheduled_end,auto_clocked_out=true/);
 assert.doesNotMatch(migration,/latitude|longitude|distance|geofence/i);
 assert.match(scheduler,/orellis_auto_clockout_overdue_visits/);
});

test('auto-closed facility shifts remain pending for explicit supervisor approval',()=>{
 assert.match(app,/\['completed', 'approved'\]\.includes\(s\.status\) \|\| log\.auto_clocked_out/);
 assert.match(app,/autoClockedOut: log\.auto_clocked_out/);
 assert.match(app,/System clock-out · \{t\.approved\?'Reviewed':'Review required'\}/);
 assert.match(app,/Approve Auto-Closed Timecard/);
 assert.match(approval,/e\.signed_at is not null or e\.auto_clocked_out/);
 assert.match(approval,/s\.status<>'COMPLETED'/);
 assert.match(approval,/System auto-closed at scheduled end; supervisor reviewed the unsigned EVV record/);
 assert.doesNotMatch(approval,/set\s+signed_at/i);
});
