import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const backend = readFileSync(new URL('../src/lib/backend.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const motion = readFileSync(new URL('../src/workspace-card-motion.css', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261221000000_atomic_shift_claim_feed.sql', import.meta.url), 'utf8');

test('available shifts use a deterministic total order and preserve unchanged feed identity', () => {
  assert.match(backend, /\.order\('shift_date'\)\.order\('start_time'\)\.order\('id'\)/);
  assert.match(backend, /a\.starts_at\.localeCompare\(b\.starts_at\) \|\| a\.id\.localeCompare\(b\.id\)/);
  assert.match(backend, /setShifts\(replaceIfChanged\(normalizedShifts\)\)/);
});

test('shift cards keep stable keyed elements and never replay the card entrance animation', () => {
  assert.match(app, /function renderShiftCard\(id:/);
  assert.doesNotMatch(app, /function ShiftCard\(/);
  assert.match(app, /<article key=\{id\} className=\{`workspace-shift-card/);
  assert.doesNotMatch(motion, /workspace-shift-card[^{}]*\{[^}]*animation:/);
});

test('only explicitly posted open live shifts can remain in either available-shift feed', () => {
  assert.match(app, /!store\.claims\.includes\(s\.id\) && \(!live \|\| s\.status === 'open'&&s\.is_posted_to_live_feed&&s\.date\.getTime\(\)>now\)/);
  assert.match(app, /s\.urgent && !store\.claims\.includes\(s\.id\) && \(!live \|\| s\.status === 'open'&&s\.is_posted_to_live_feed&&s\.date\.getTime\(\)>now\)/);
  assert.match(app, /status: s\.status/);
});

test('confirmed shifts stay on the Shifts page instead of rendering an overview card', () => {
  assert.doesNotMatch(app, /Next upcoming shift/);
  assert.match(app, /Your confirmed schedule/);
  assert.match(app, /setSchedule\(true\);setFilter\('All'\);navigate\('Shifts'\)/);
});

test('confirmed schedule uses a marked calendar with details for every selected day', () => {
  assert.match(app, /const calendarDays=Array\.from\(\{length:42\}/);
  assert.match(app, /setModal\('Schedule day'\)/);
  assert.match(app, /Completed/);
  assert.match(app, /Call-out \/ no-show/);
  assert.match(app, /Today \/ unfinished/);
  assert.match(app, /h-8 w-8 items-center justify-center rounded-full/);
  assert.match(app, /No schedule for you on this day\./);
  assert.match(app, /Open shift actions/);
});

test('confirmed schedule retains completed and disrupted history with safe status priority', () => {
  assert.match(app, /\['confirmed','active','completed','approved'\]/);
  assert.match(app, /calledOut:Boolean\(s\.call_out_reported_at\)/);
  assert.match(app, /s\.status==='confirmed'&&s\.assignee_id===cloud\.profile\?\.id&&Date\.parse\(s\.ends_at\)<now&&!cloud\.logs\.some\(log=>log\.shift_id===s\.id\)/);
  assert.match(app, /disrupted\?'bg-red-600 text-white':completed\?'bg-emerald-600 text-white':unfinishedToday\?'bg-\[#f3c94f\]/);
  assert.match(app, /cannot be reclaimed from this screen/);
});

test('family caregiver details expose a linked portrait and enlarged accessible view', () => {
  assert.match(app, /Enlarge \$\{name\}'s profile photo/);
  assert.match(app, /Enlarge \$\{c\.name\}'s profile photo/);
  assert.match(app, /modal==='Care professional photo'/);
  assert.match(app, /size="xl"/);
  assert.match(app, /Profile photo provided for care-team identification/);
});

test('completed shift actions dismiss their sheets automatically', () => {
  const action = app.slice(app.indexOf('async function changeClaim'), app.indexOf('function renderShiftCard'));
  assert.match(action, /setModal\(''\)/);
  assert.match(app, /setSchedule\(true\); setFilter\('All'\); setModal\(''\); navigate\('Shifts'\)/);
});

test('realtime claimed or deleted shifts leave another clinician feed immediately', () => {
  assert.match(backend, /table: 'shifts'/);
  assert.match(backend, /changed\.assigned_staff_id !== profile\.id/);
  assert.match(backend, /previous\.filter\(shift => shift\.id !==/);
});

test('claim success reconciles the local schedule before refreshing', () => {
  const localUpdate = backend.indexOf('setShifts(previous => previous.map');
  const refresh = backend.indexOf('void refresh().catch(() => {});', localUpdate);
  assert.ok(localUpdate > 0 && refresh > localUpdate);
  assert.match(backend.slice(localUpdate, refresh), /status: cancel \? 'open' : 'confirmed'/);
});

test('claim dialog can dismiss without waiting for the post-claim refresh', () => {
  assert.match(backend, /setSelectedShiftId\(cancel \? null : id\);[\s\S]*?void refresh\(\)\.catch\(\(\) => \{\}\);/);
  assert.match(app, /if \(live\) await cloud\.claimShift\(String\(id\), cancel\);[\s\S]*?setModal\(''\); navigate\('Shifts'\)/);
});

test('a losing claimant refreshes away the stale available shift', () => {
  assert.match(backend, /if \(result\.error\) \{[\s\S]*?void refresh\(\)\.catch\(\(\) => \{\}\);[\s\S]*?throw result\.error;/);
  assert.match(app, /catch \(e\) \{ setModal\(''\); toast\('Shift not changed', cloudError\(e\)\); \}/);
});

test('competing staff cannot overwrite an existing claim', () => {
  assert.match(migration, /select \* into shift_row from public\.shifts where id = target for update/);
  assert.match(migration, /where id = target and status = 'OPEN' and assigned_staff_id is null/);
  assert.match(migration, /if not found then raise exception 'Shift is no longer open'/);
});
