import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = file => readFileSync(new URL(`../src/${file}.tsx`, import.meta.url), 'utf8');
function styles(text, name) {
  const [, classes] = text.match(new RegExp(`^const ${name}\\s*=\\s*['\`]([^'\`]+)['\`]`, 'm'));
  return classes.replace(/\$\{(\w+)\}/g, (_, parent) => styles(text, parent)).split(/\s+/).filter(Boolean);
}

test('support and welcome actions use a dark fill, not a white button with overridden text', () => {
  const agency = source('AgencyManagement');
  const primary = styles(agency, 'primaryLink');
  assert.deepEqual(primary.filter(style => style.startsWith('bg-')), ['bg-navy']);
  assert.ok(primary.includes('text-white'));
  assert.ok(styles(agency, 'action').includes('text-navy'));
  assert.match(agency, /className=\{primaryLink\}>Open phone app to call agency/);
  assert.match(agency, /<PublicWebsiteLink [^>]+ className=\{primaryLink\}>\{cta\}/);
  assert.match(agency, /<a href=\{href\} className=\{primaryLink\}>\{cta\}/);
});

test('the drive-time action uses a paired foreground and background in all states', () => {
  const locations = source('MarylandLocations');
  const primary = styles(locations, 'estimateButton');
  assert.deepEqual(primary.filter(style => style.startsWith('bg-')), ['bg-navy']);
  for (const style of ['text-white', 'enabled:hover:bg-[#173451]', 'disabled:bg-slate-100', 'disabled:text-slate-700']) assert.ok(primary.includes(style));
  assert.match(locations, /className=\{`\$\{estimateButton\}[^`]*`\}[^>]*disabled=/);
});
