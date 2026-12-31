import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../src/${path}.tsx`, import.meta.url), 'utf8');
const app = read('App');

test('family Care Log owns the compose action, filtered visit cards and message history', () => {
  const log = app.slice(app.indexOf("{tab === 'Care Log' && (()"), app.indexOf("{tab === 'Care Team' &&"));
  assert.match(log, /Message Care Coordinator/);
  assert.match(log, /RecordDisclosure summary="Message and request history"/);
  assert.match(log, /Visit status/);
  assert.match(log, /Visit month/);
  assert.match(log, /<PagedRecords [^>]*label="visits"/);
  assert.match(log, /Family \/ Client Electronic Sign-Off/);
  const account = app.slice(app.indexOf("{tab === 'Account' && <>"), app.indexOf('aria-label="Family navigation"'));
  assert.doesNotMatch(account, /Message Care Coordinator|<CareCoordinatorInbox/);
});

test('the shared record pattern bounds message and dashboard lists without removing actions', () => {
  assert.match(read('PagedRecords'), /items\.slice\(start, start \+ pageSize\)/);
  assert.match(read('PagedRecords'), /<details[\s\S]*<summary/);
  const inbox = read('CareCoordinatorInbox');
  for (const copy of ['Message type', 'Review status', 'Mark reviewed']) assert.ok(inbox.includes(copy));
  assert.match(inbox, /label="messages" pageSize=\{5\}/);
  for (const list of ['available shifts', 'clinicians', 'timecards', 'notifications']) assert.ok(app.includes(`label="${list}"`));
  assert.match(read('ProfileSettings'), /label="credentials"/);
  assert.match(read('ServiceBilling'), /label="invoices"/);
});
