import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { siteOrigin } from '../src/website/seo.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('app website actions target the published website without replacing the workspace', () => {
  const link = read('src/website/PublicWebsiteLink.tsx');
  assert.equal(new URL('/website', siteOrigin).href, 'https://www.orellis.org/website');
  assert.match(link, /sitePath = '\/website'/);
  assert.match(link, /href=\{`\$\{siteOrigin\}\$\{path\}`\}/);
  assert.match(link, /document\.documentElement\.dataset\.orellisNative === 'true'/);
  assert.match(link, /native \? '_self' : '_blank'/);
  assert.match(link, /target=\{target\} rel="noopener noreferrer"/);
  assert.match(read('src/PublicLogin.tsx'), /<PublicWebsiteLink [^\n]+>Visit our website/);
  assert.match(read('src/PublicLogin.tsx'), /<PublicWebsiteLink sitePath="\/website#contact"[^\n]+>Contact Orellis/);
  assert.match(read('src/AppResilience.tsx'), /<PublicWebsiteLink [^\n]+>Open public website/);
  assert.match(read('src/AgencyManagement.tsx'), /<PublicWebsiteLink sitePath=\{sitePath\}/);
  assert.match(read('src/website/WorkspaceNavigation.tsx'), /<PublicWebsiteLink [^\n]+>Visit website/);
  assert.match(read('src/App.tsx'), /<PublicWebsiteLink [^\n]+>View public website/);
});

test('installed shells route stale website paths back to the workspace without changing website tabs', () => {
  const main = read('src/main.tsx');
  assert.match(main, /if \(\(nativeApp \|\| standaloneApp\) && \(/);
  assert.match(main, /!isRootSignInCallback\(location.pathname, location.search, location.hash\)/);
  assert.match(main, /replaceState\(window.history.state, '', '\/workspace'\)/);
  assert.doesNotMatch(read('src/App.tsx'), /<AgencyWebsite/);
});
