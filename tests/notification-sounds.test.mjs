import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createNotificationSoundTracker, notificationTone, notificationTones } from '../src/lib/notification-audio.ts';

const shift = { id: 'shift', kind: 'NEW_SHIFT', category: 'SCHEDULE', read: false };
const routine = { id: 'routine', kind: 'SHIFT_ASSIGNMENT', category: 'SCHEDULE', read: false };
const on = [{ category: 'SCHEDULE', sound_enabled: true }];
const off = [{ category: 'SCHEDULE', sound_enabled: false }];

test('the original signature is reserved for new shift openings by default, not other schedule notices', () => {
  assert.equal(notificationTone(shift, on, {}), 'SIGNATURE');
  assert.equal(notificationTone(routine, on, {}), 'CLASSIC');
  assert.equal(notificationTone(shift, on, { SCHEDULE: 'SOFT' }), 'SIGNATURE');
  assert.equal(notificationTone(routine, on, { SCHEDULE: 'SOFT' }), 'SOFT');
});

test('new shift override and silence work independently of routine Schedule sounds', () => {
  assert.equal(notificationTone(shift, off, {}), null);
  assert.equal(notificationTone(shift, off, { NEW_SHIFT: 'SOFT' }), 'SOFT');
  assert.equal(notificationTone(shift, on, { NEW_SHIFT: 'OFF' }), null);
  assert.equal(notificationTone(routine, off, { NEW_SHIFT: 'SIGNATURE', SCHEDULE: 'SOFT' }), null);
});

test('the sound tracker ignores the initial inbox, read notices, and repeated arrivals', () => {
  const track = createNotificationSoundTracker();
  assert.equal(track([routine], on, {}), null);
  assert.equal(track([{ ...routine, read: true }, shift], on, {}), 'SIGNATURE');
  assert.equal(track([shift], on, {}), null);
  assert.equal(track([shift, { ...routine, id: 'read', read: true }], on, {}), null);
  assert.equal(track([{ ...routine, id: 'fresh' }, { ...shift, id: 'fresh-shift' }], on, { NEW_SHIFT: 'OFF', SCHEDULE: 'SOFT' }), 'SOFT');
});

test('sound choice writes are account-scoped, and foreground alerts link to all available shifts', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270214000000_notification_sound_choices.sql', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  for (const tone of notificationTones) assert.ok(sql.includes(`'${tone.id}'`));
  assert.match(sql, /where profile_id=actor/);
  assert.match(sql, /values\(actor,sound_event,selected_tone\)/);
  assert.match(sql, /revoke all on public\.orellis_notification_sounds from public,anon,authenticated/);
  assert.match(app, /if\(tone&&!quiet&&!document.hidden\)playNotificationTone\(tone\)/);
  assert.match(app, /clearShiftFilters\(\); navigate\('Shifts'\)/);
  assert.match(app, /Available shift sound/);
  assert.doesNotMatch(app, /previousUnread/);
});
