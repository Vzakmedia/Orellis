import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync('src/App.tsx', 'utf8');
const branding = readFileSync('src/lib/document-branding.ts', 'utf8');

test('generated PDFs use the supplied Orellis logo and name header', () => {
  assert.match(branding, /orellis-document-logo\.png/);
  assert.match(branding, /pdf\.addImage\(image, 'PNG'/);
  assert.ok((app.match(/await addOrellisDocumentHeader\(/g) || []).length >= 3);
});

test('successful audit export closes its card before the confirmation', () => {
  assert.match(app, /`orellis-audit-\$\{person\.initials\}\.pdf`, \(\) => setPerson\(null\)/);
  assert.match(app, /onSuccess\?\.\(\);\s*notify\(live\?'Facility PDF downloaded':'Sample PDF downloaded'/);
});

test('popup actions close before success and failure system messages', () => {
  assert.match(app, /setDispatch\(false\); notify\('Dispatch message saved'/);
  assert.match(app, /setModal\(''\);\s*toast\(to \? 'PDF prepared and request recorded'/);
  assert.match(app, /setModal\(''\);\s*toast\(live \? 'Sent to care coordination' : 'Request saved'/);
  assert.match(app, /catch \(error\) \{ setCareMessageError\(cloudError\(error\)\); \}/);
  assert.match(app, /setPacketError\(detail\);setModal\(''\);toast\('PDF not prepared'/);
  assert.match(app, /setCalloutError\(detail\);setModal\(''\);toast\('Call-out not recorded'/);
});
