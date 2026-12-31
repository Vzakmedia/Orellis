import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20270217000000_clear_read_notifications.sql');
const app = read('src/App.tsx');

test('clearing is limited to the authenticated active account and does not delete delivery records', () => {
  assert.match(sql, /orellis_clear_read_notifications\(\) returns integer/);
  assert.match(sql, /auth\.uid\(\) is null or actor is null or not exists/);
  assert.match(sql, /where id=actor and access_status='ACTIVE'/);
  assert.match(sql, /set dismissed_at=now\(\)\s+where profile_id=actor and read_at is not null and dismissed_at is null/);
  assert.match(sql, /get diagnostics cleared = row_count/);
  assert.match(sql, /from public,anon,authenticated;\s+grant execute on function public\.orellis_clear_read_notifications\(\) to authenticated/);
  assert.doesNotMatch(sql, /\bdelete\s+from|set\s+(read_at|status|delivered_at)\s*=/i);
});

test('both inbox interfaces skip dismissed rows before applying the page limit', () => {
  const legacy = sql.slice(sql.indexOf('create or replace function public.orellis_my_notifications'), sql.indexOf('create or replace function public.orellis_notification_workspace'));
  const workspace = sql.slice(sql.indexOf('create or replace function public.orellis_notification_workspace'));
  for (const query of [legacy, workspace]) {
    assert.match(query, /dismissed_at is null[\s\S]*limit 100/);
  }
  assert.match(workspace, /item\.profile_id=actor/);
  assert.match(workspace, /item\.context_id=active_context/);
  assert.match(workspace, /coalesce\(preference\.in_app_enabled,true\)/);
});

test('clear all read confirms account-wide scope, refreshes the live inbox and keeps demo changes local', () => {
  assert.match(app, /Clear all read/);
  assert.match(app, /Unread notifications will stay/);
  assert.match(app, /if\(confirmClear\)cancelClearButton\.current\?\.focus\(\)/);
  assert.match(app, /const readHere=new Set\(items\.filter\(item=>item\.read\)/);
  assert.match(app, /if\(!live\)persist\('orellis-notification-dismissed',dismissedMap\)/);
  assert.match(app, /demoItems\.filter\(item=>!dismissedIds\.includes\(item\.id\)\)/);
  assert.match(app, /supabase\.rpc\('orellis_clear_read_notifications'\)/);
  assert.match(app, /muteNextNotificationPoll\.current=true;\s+setLiveItems\(current=>current\.filter\(item=>!readHere\.has\(item\.id\)\)\)/);
  assert.match(app, /void reloadInbox\.current\?\.\(\)/);
});
