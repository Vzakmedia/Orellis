import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { isWorkspaceLaunch, renderInstalledLaunchBootstrap } from '../src/mobile-launch.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('both native targets use the approved application ID and local bundled assets', () => {
  const config = read('capacitor.config.ts');
  assert.match(config, /appId: 'org\.orellis\.care'/);
  assert.match(config, /webDir: 'build\/distribution\/mobile'/);
  assert.doesNotMatch(config, /\b(?:url|allowNavigation):/);
  assert.match(read('android/app/build.gradle'), /applicationId "org\.orellis\.care"/);
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  assert.equal([...project.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = org\.orellis\.care;/g)].length, 2);
});

test('internal Android build requests only approved permissions and disables app backup', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.deepEqual([...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(match => match[1]), [
    'android.permission.INTERNET',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.POST_NOTIFICATIONS',
  ]);
  assert.match(manifest, /<uses-feature android:name="android\.hardware\.location\.gps" android:required="false" \/>/);
});

test('iOS uses an opaque 1024-pixel launcher icon', () => {
  const image = readFileSync(new URL('../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', import.meta.url));
  assert.equal(image.readUInt32BE(16), 1024);
  assert.equal(image.readUInt32BE(20), 1024);
  assert.equal(image[25], 2, 'PNG must contain RGB without an alpha channel');
  assert.equal(image.includes(Buffer.from('tRNS')), false);
});

test('the shared launch animation is gated to native builds and standalone workspace opens', () => {
  const entry = read('src/main.tsx');
  const prepare = read('scripts/prepare-distribution.mjs');
  assert.match(entry, /import\.meta\.env\.MODE === 'mobile'/);
  assert.match(entry, /standaloneApp = !nativeApp && isStandaloneWebApp\(\)/);
  assert.match(entry, /installedWorkspaceLaunch = standaloneApp && isWorkspaceLaunch\(.+?\)/);
  assert.match(entry, /if \(brandedLaunch\) return[\s\S]*'data-native-launch': 'animated'[\s\S]*<AnimatedBrandMark/);
  assert.match(entry, /!matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/);
  assert.match(prepare, /mode: target === 'mobile' \? 'mobile' : 'production'/);
  assert.match(prepare, /renderStaticMobileLaunch\('native'\)/);
});

test('the static launch appears before React on standalone startup only', () => {
  const html = renderInstalledLaunchBootstrap();
  assert.match(html, /<template id="orellis-installed-launch">/);
  const inline = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const check = ({ display = false, ios = false, search = '', hash = '' } = {}) => {
    const marker = {};
    let appended = false;
    runInNewContext(inline, {
      matchMedia: () => ({ matches: display }),
      navigator: { standalone: ios },
      location: { search, hash },
      document: { getElementById: id => id === 'root'
        ? { append(element) { assert.equal(element, marker); appended = true; } }
        : { content: { cloneNode() { return marker; } } } },
    });
    return appended;
  };
  assert.equal(check(), false);
  assert.equal(check({ display: true }), true);
  assert.equal(check({ ios: true }), true);
  assert.equal(check({ display: true, search: '?code=example' }), false);
  assert.equal(check({ ios: true, hash: '#access_token=example' }), false);
  assert.equal(isWorkspaceLaunch('/workspace/', '', ''), true);
  assert.equal(isWorkspaceLaunch('/website', '', ''), false);
  assert.equal(isWorkspaceLaunch('/auth/complete', '', ''), false);
});

test('store commands package locally without upload and reject unsigned Android output', () => {
  const script = read('scripts/build-store-artifact.mjs');
  assert.match(script, /<key>destination<\/key><string>export<\/string>/);
  assert.match(script, /'-exportArchive'/);
  assert.match(script, /run\('jarsigner',/);
  assert.match(script, /did not pass signing verification/);
});
