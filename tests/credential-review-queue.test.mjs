import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { credentialAttachment, credentialQueueStatus } from '../src/lib/credential-review-queue.ts';

const path = '11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.pdf';
const credential = { id: 'credential', staff_id: 'provider', status: 'PENDING_REVIEW', file_url: path };
const request = { credential_id: 'credential', staff_id: 'provider', kind: 'CREDENTIAL_REVIEW', status: 'NEEDS_INFO' };

test('admin downloads accept private credential object keys only and use a non-identifying filename', () => {
  assert.deepEqual(credentialAttachment(path), { path, filename: 'credential-document.pdf', type: 'application/pdf' });
  for (const unsafe of [null, `https://example.com/${path}`, `../${path}`, path.replace('.pdf', '.html'), `${path}?token=example`, path.replace('/', '/%2e%2e/')]) {
    assert.equal(credentialAttachment(unsafe), null);
  }
});

test('internal queue includes saved submissions even without a request and excludes screening from credential status', () => {
  assert.equal(credentialQueueStatus(credential, []), 'pending');
  assert.equal(credentialQueueStatus(credential, [{ ...request, kind: 'BACKGROUND_SCREENING' }]), 'pending');
  assert.equal(credentialQueueStatus(credential, [{ ...request, staff_id: 'other' }]), 'pending');
  assert.equal(credentialQueueStatus(credential, [request]), 'needs-info');
  assert.equal(credentialQueueStatus(credential, [], 'NEEDS_INFO'), 'needs-info');
  assert.equal(credentialQueueStatus(credential, [request, { ...request, status: 'PENDING_REVIEW' }]), 'pending');
  assert.equal(credentialQueueStatus({ ...credential, status: 'VERIFIED' }, []), 'records');
  assert.equal(credentialQueueStatus({ ...credential, file_url: null }, []), 'records');
});

test('the admin uses authenticated storage while Checkr opens a fixed external candidate portal', () => {
  const source = readFileSync(new URL('../src/ProfileSettings.tsx', import.meta.url), 'utf8');
  assert.match(source, /storage\.from\('staff-credentials'\)\.download\(attachment\.path\)/);
  assert.doesNotMatch(source, /getPublicUrl|createSignedUrl/);
  assert.match(source, /https:\/\/candidate\.checkr\.com\//);
  assert.match(source, /href=\{checkrCandidatePortal\}[^>]*referrerPolicy="no-referrer"/);
});
