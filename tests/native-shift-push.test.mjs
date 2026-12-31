import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nativeShiftChannels } from '../supabase/functions/_shared/native-shift-alerts.ts';
import { deliverNativeShiftPush } from '../supabase/functions/server/native-shift-push.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url));
const apple = { apns: { environment: 'sandbox', bearer: 'test-apns-token' } };
const google = { fcm: { projectId: 'test-project', bearer: 'test-fcm-token' } };
const apns = { provider: 'apns', token: 'af'.repeat(32), profileId: 'staff' };
const fcm = { provider: 'fcm', token: 'test-notification-token', profileId: 'staff' };
const claim = (device, patch) => async () => ({
  device, profileId: 'staff', ruleKey: 'NEW_SHIFT_POSTED',
  scheduleSoundEnabled: true, expiresAt: Date.now() + 60000, ...patch,
});
const unexpected = () => { assert.fail('unexpected call'); };

test('native sender stays closed without a trusted claim and usable credentials', async () => {
  assert.deepEqual(await deliverNativeShiftPush('job', undefined, unexpected, unexpected), { status: 'not-configured' });
  assert.deepEqual(await deliverNativeShiftPush('job', apple, undefined, unexpected), { status: 'not-configured' });
  assert.deepEqual(await deliverNativeShiftPush('job', { apns: { ...apple.apns, bearer: '' } }, unexpected, unexpected), { status: 'not-configured' });
  assert.deepEqual(await deliverNativeShiftPush('job', apple, claim(fcm), unexpected), { status: 'not-configured' });
});

test('native sender rejects absent, expired, unrelated and non-shift claims', async () => {
  for (const trusted of [async () => null, claim(apns, { expiresAt: 0 }), claim(apns, { ruleKey: 'SHIFT_START' }), claim(apns, { profileId: 'unrelated' })]) {
    assert.deepEqual(await deliverNativeShiftPush('job', apple, trusted, unexpected), { status: 'not-authorized' });
  }
});

test('APNs and FCM requests contain generic alerts, correct sound names, and short expiry', async () => {
  const requests = [];
  const transport = async (url, init) => {
    requests.push({ url, headers: init.headers, payload: JSON.parse(init.body), redirect: init.redirect });
    return new Response(null, { status: 200 });
  };
  assert.deepEqual(await deliverNativeShiftPush('job', apple, claim(apns), transport), { status: 'accepted' });
  assert.deepEqual(await deliverNativeShiftPush('job', google, claim(fcm, { shiftTone: 'SOFT' }), transport), { status: 'accepted' });
  await deliverNativeShiftPush('job', apple, claim(apns, { shiftTone: 'OFF' }), transport);
  await deliverNativeShiftPush('job', google, claim(fcm, { scheduleSoundEnabled: false }), transport);
  assert.match(requests[0].url, /^https:\/\/api\.sandbox\.push\.apple\.com\/3\/device\//);
  assert.equal(requests[0].headers['apns-topic'], 'org.orellis.care');
  assert.ok(Number(requests[0].headers['apns-expiration']) > Date.now() / 1000);
  assert.deepEqual(requests[0].payload, { aps: { alert: { title: 'New shift available', body: 'Open Orellis to view available shifts.' }, sound: 'orellis_signature.wav' } });
  assert.match(requests[1].url, /^https:\/\/fcm\.googleapis\.com\/v1\/projects\/test-project\//);
  assert.deepEqual(requests[1].payload.message.android.notification, { channel_id: nativeShiftChannels.SOFT.id, visibility: 'PRIVATE', sound: 'orellis_soft' });
  assert.equal(Object.hasOwn(requests[2].payload.aps, 'sound'), false);
  assert.equal(requests[3].payload.message.android.notification.channel_id, nativeShiftChannels.OFF.id);
  assert.equal(Object.hasOwn(requests[3].payload.message.android.notification, 'sound'), false);
  assert.ok(requests.every(request => request.redirect === 'error'));
});

test('provider failures never expose raw errors, tokens or provider response bodies', async () => {
  const rejecting = async () => new Response('private token test', { status: 410 });
  const throwing = async () => { throw new Error('private token test'); };
  assert.deepEqual(await deliverNativeShiftPush('job', apple, claim(apns), rejecting), { status: 'provider-rejected', code: 410 });
  assert.deepEqual(await deliverNativeShiftPush('job', apple, claim(apns), throwing), { status: 'unavailable' });
});

test('native audio is bundled on both platforms as short identical PCM files', () => {
  const project = read('ios/App/App.xcodeproj/project.pbxproj').toString();
  const androidKeep = read('android/app/src/main/res/raw/orellis_push_keep.xml').toString();
  for (const { file } of Object.values(nativeShiftChannels)) {
    if (!file) continue;
    const android = read(`android/app/src/main/res/raw/${file}`);
    assert.deepEqual(android, read(`ios/App/App/PushSounds/${file}`));
    assert.ok(project.includes(`${file} in Resources`));
    assert.ok(androidKeep.includes(`@raw/${file.replace(/\.wav$/, '')}`));
    assert.equal(android.toString('ascii', 0, 4), 'RIFF');
    assert.equal(android.readUInt16LE(20), 1);
    assert.equal(android.readUInt16LE(34), 16);
    assert.ok(android.length > 1000 && (android.length - 44) / (2 * android.readUInt32LE(24)) < 30);
    assert.ok(android.subarray(44).some(sampleByte => sampleByte !== 0));
  }
});

test('native permission UI and scheduler do not enroll phones or invoke delivery', () => {
  const app = read('src/NativeNotificationSetup.tsx').toString();
  assert.match(app, /if \(!Capacitor.isNativePlatform\(\)\) return null/);
  assert.match(app, /PushNotifications.requestPermissions\(\)/);
  assert.doesNotMatch(app, /registerNativePush|PushNotifications.register/);
  assert.doesNotMatch(read('supabase/functions/server/notification-scheduler.ts').toString(), /deliverNativeShiftPush/);
  assert.match(read('android/app/src/main/AndroidManifest.xml').toString(), /android:name="firebase_messaging_auto_init_enabled" android:value="false"/);
});
