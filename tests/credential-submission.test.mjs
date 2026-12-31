import assert from 'node:assert/strict';
import { test } from 'node:test';
import { credentialFile, submitCredential } from '../src/lib/credential-submission.ts';

function workflow(failAt) {
  const calls = [];
  const step = (name, value) => async (...args) => {
    calls.push([name, ...args]);
    if (failAt === name) throw new Error('Service unavailable');
    return value;
  };
  return { calls, steps: { upload: step('upload'), save: step('save', 'credential-id'), cleanup: step('cleanup'), request: step('request') } };
}

test('credential submission uploads privately, saves the record and requests review for that record', async () => {
  const { calls, steps } = workflow();
  assert.deepEqual(await submitCredential(steps), { id: 'credential-id', reviewError: '' });
  assert.deepEqual(calls, [['upload'], ['save'], ['request', 'credential-id']]);
});

test('upload failure stops submission; record failure attempts storage cleanup', async () => {
  const upload = workflow('upload');
  await assert.rejects(submitCredential(upload.steps), /Document upload failed/);
  assert.deepEqual(upload.calls, [['upload']]);
  const save = workflow('save');
  await assert.rejects(submitCredential(save.steps), /credential record could not be saved/);
  assert.deepEqual(save.calls, [['upload'], ['save'], ['cleanup']]);
});

test('failed review keeps the uploaded record and directs the provider to retry without re-uploading', async () => {
  const { calls, steps } = workflow('request');
  const result = await submitCredential(steps);
  assert.equal(result.id, 'credential-id');
  assert.match(result.reviewError, /instead of uploading again/);
  assert.deepEqual(calls, [['upload'], ['save'], ['request', 'credential-id']]);
});

test('mobile attachments with blank or generic MIME use recognized headers, not filename alone', async () => {
  const pdf = new File(['%PDF-1.7'], 'license.pdf');
  const jpeg = new File([Uint8Array.of(255, 216, 255, 224)], 'photo', { type: 'application/octet-stream' });
  const png = new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], 'certificate.png');
  assert.deepEqual(await credentialFile(pdf), { contentType: 'application/pdf', extension: 'pdf' });
  assert.deepEqual(await credentialFile(jpeg), { contentType: 'image/jpeg', extension: 'jpg' });
  assert.deepEqual(await credentialFile(png), { contentType: 'image/png', extension: 'png' });
  await assert.rejects(credentialFile(new File(['not a PDF'], 'license.pdf')), /Choose a PDF/);
  await assert.rejects(credentialFile(new File([], 'empty.pdf', { type: 'application/pdf' })), /non-empty/);
});
