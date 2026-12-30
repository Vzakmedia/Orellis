import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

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

test('internal Android build does not request live-workflow permissions or enable app backup', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.deepEqual([...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(match => match[1]), ['android.permission.INTERNET']);
});

test('iOS uses an opaque 1024-pixel launcher icon', () => {
  const image = readFileSync(new URL('../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', import.meta.url));
  assert.equal(image.readUInt32BE(16), 1024);
  assert.equal(image.readUInt32BE(20), 1024);
  assert.equal(image[25], 2, 'PNG must contain RGB without an alpha channel');
  assert.equal(image.includes(Buffer.from('tRNS')), false);
});

test('the app startup animation is gated by the mobile build mode', () => {
  const entry = read('src/main.tsx');
  const prepare = read('scripts/prepare-distribution.mjs');
  assert.match(entry, /import\.meta\.env\.MODE === 'mobile'/);
  assert.match(entry, /if \(nativeApp\) return[\s\S]*data-native-launch="animated"[\s\S]*<AnimatedBrandMark/);
  assert.match(entry, /!matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches/);
  assert.match(prepare, /mode: target === 'mobile' \? 'mobile' : 'production'/);
  assert.match(prepare, /data-native-launch="static"/);
});

test('store commands package locally without upload and reject unsigned Android output', () => {
  const script = read('scripts/build-store-artifact.mjs');
  assert.match(script, /<key>destination<\/key><string>export<\/string>/);
  assert.match(script, /'-exportArchive'/);
  assert.match(script, /run\('jarsigner',/);
  assert.match(script, /did not pass signing verification/);
});
