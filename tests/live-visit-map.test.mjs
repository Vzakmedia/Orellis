import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const backend = readFileSync(new URL('../src/lib/backend.tsx', import.meta.url), 'utf8');
const map = readFileSync(new URL('../src/LiveVisitMap.tsx', import.meta.url), 'utf8');
const motion = readFileSync(new URL('../src/workspace-card-motion.css', import.meta.url), 'utf8');

test('overview places the assigned shift at the top of its supporting cards', () => {
  const end = app.indexOf(`{tab === 'Shifts' && <>`);
  const start = app.lastIndexOf(`{tab === 'Home' && <div className="desktop-dashboard">`, end);
  const home = app.slice(start, end);
  const shift = home.indexOf('<ActiveShiftCard');
  assert.ok(start > 0 && shift > 0);
  assert.ok(shift < home.indexOf('Responsible party'));
  assert.ok(shift < home.indexOf('desktop-metrics'));
});

test('live EVV retains real clock-in and service coordinates for the map', () => {
  assert.match(backend, /clock_in_latitude:/);
  assert.match(backend, /clock_in_accuracy_m:/);
  assert.match(backend, /service_latitude:c\.service_latitude/);
  assert.match(app, /<LiveVisitMap browserPosition=\{recordedPosition\|\|gpsPosition\}/);
  assert.match(map, /Browser-reported clock-in position/);
  assert.match(map, /Authorized service location/);
  assert.match(map, /new maps\.LatLngBounds\(\)/);
  assert.doesNotMatch(map, /new mapsLibrary\.LatLngBounds\(\)/);
  assert.match(map, /Browser coordinates can be spoofed/);
});

test('live arrival copy depends on the server geofence result', () => {
  assert.match(app, /activeLog\?\.location_verified \? 'Visit documentation · Verified arrival' : 'Visit documentation · Location not verified'/);
  assert.match(app, /'Arrival recorded · location not verified'/);
});

test('data cards do not replay entrance motion during feed refreshes', () => {
  assert.doesNotMatch(motion, /orellis-card-enter/);
});
