import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('claimed shifts automatically become uncovered after their start without a clock-in', () => {
  assert.match(app, /if\(!\['open','confirmed'\]\.includes\(shift\.status\)\)return false/);
  assert.match(app, /Date\.parse\(shift\.startsAt\|\|''\)<=facilityNow/);
  assert.match(app, /startPassed&&\(shift\.status==='open'\|\|!shift\.clockIn\)/);
});

test('past uncovered claims leave the green picked section and use a dark grey status', () => {
  assert.match(app, /const isPicked=.*&&!isPastUncovered\(shift\)/);
  assert.match(app, /pastUncovered\?'border-slate-800 bg-slate-700 text-white'/);
  assert.match(app, /Past · Uncovered · No clock-in/);
  assert.match(app, /clinician is no longer shown as active coverage/);
});
