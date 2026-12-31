import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const sql=fs.readFileSync(new URL('../supabase/migrations/20261225000000_notification_automation.sql',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const audio=fs.readFileSync(new URL('../src/lib/notification-audio.ts',import.meta.url),'utf8');
const scheduler=fs.readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts',import.meta.url),'utf8');
const server=fs.readFileSync(new URL('../supabase/functions/server/index.tsx',import.meta.url),'utf8');

test('notification automation defines standard reminder timing and deduplication',()=>{
 for(const rule of ['SHIFT_24H','SHIFT_2H','CLOCK_IN_15M','RN_VISIT_72H','RN_VISIT_24H','CREDENTIAL_30D','CREDENTIAL_14D','CREDENTIAL_7D','CREDENTIAL_1D','UNCOVERED_24H','UNCOVERED_4H','UNCOVERED_1H'])assert.match(sql,new RegExp(rule));
 assert.match(sql,/unique\(profile_id,rule_key,source_id\)/);
 assert.match(sql,/auth\.role\(\)<>'service_role'/);
 assert.match(sql,/SCHEDULE_NOTICE/);
 assert.match(sql,/orellis_sms_suppressions/);
});

test('live app notifications load securely, can be marked read, and use account-scoped opt-in sound',()=>{
 assert.match(app,/orellis_notification_workspace/);
 assert.match(app,/orellis_mark_notifications_read/);
 assert.match(app,/orellis_save_notification_preference/);
 assert.match(app,/sound_enabled/);
 assert.match(audio,/AudioContext/);
 assert.match(app,/createNotificationSoundTracker\(\)/);
 assert.match(scheduler,/SUPABASE_SERVICE_ROLE_KEY/);
 assert.match(scheduler,/deliverQueuedEmail/);
 assert.doesNotMatch(scheduler,/deliverQueuedSms/);
 assert.match(scheduler,/orellis_begin_automation_run/);
 assert.match(scheduler,/orellis_email_due_batch/);
 assert.match(scheduler,/smsDeferred:true/);
 assert.match(server,/notificationScheduler/);
});
