import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20270213000000_care_coordinator_inbox.sql');

test('care messages require a linked signed-in family and history is sender-scoped', () => {
  assert.equal([...sql.matchAll(/orellis_v2_role\(\) is distinct from 'family'/g)].length, 2);
  assert.equal([...sql.matchAll(/c\.id=target_client and \(c\.guardian_id=actor or c\.care_recipient_profile_id=actor\)/g)].length, 2);
  assert.match(sql, /where m\.sender_id=actor and m\.client_id=target_client/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.care_coordinator_messages from public, anon, authenticated/);
  assert.match(sql, /unique \(sender_id, request_id\)/);
  assert.match(sql, /existing\.body=btrim\(message_body\) then return existing\.id/);
});

test('only authorized communications admins can read or mark care messages reviewed', () => {
  assert.equal([...sql.matchAll(/orellis_has_admin_permission\('communications.manage'\) is not true/g)].length, 2);
  assert.match(sql, /set reviewed_at=now\(\), reviewed_by=actor where id=target and reviewed_at is null/);
  assert.match(read('src/App.tsx'), /canCommunications && <div[^>]*><CareCoordinatorInbox \/><AdminMessages \/>/);
  assert.match(read('src/lib/backend.tsx'), /rpc\('orellis_send_care_coordinator_message'/);
  assert.doesNotMatch(read('src/CareCoordinatorInbox.tsx'), /localStorage|sessionStorage|mailto:/);
});
