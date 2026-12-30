import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url));
test('install icons have their declared sizes, including a separate maskable icon',()=>{
 const manifest=JSON.parse(read('public/manifest.webmanifest'));
 assert.equal(manifest.name,'Orellis Care Partners');
 assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'));
 for(const icon of manifest.icons){
  const png=read(`public${icon.src}`);
  assert.equal(png.subarray(1,4).toString(),'PNG');
  assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,icon.sizes);
 }
});
test('every route receives Orellis title and install metadata from the HTML shell',()=>{
 const html=read('index.html').toString();
 assert.match(html,/<title data-orellis-seo>Orellis Care Partners<\/title>/);
 assert.match(html,/rel="manifest"/);
 assert.match(html,/rel="apple-touch-icon"/);
 assert.match(html,/name="apple-mobile-web-app-capable" content="yes"/);
 assert.match(html,/name="apple-mobile-web-app-status-bar-style"/);
 const site=JSON.parse(read('.figma/make/site.json'));
 assert.equal(site.title,'Orellis Care Partners');
 const png=read(`public${site.icons.icon}`);
 assert.equal(png.readUInt32BE(16),48);
 assert.equal(png.readUInt32BE(20),48);
});
test('install prompt is captured before the delayed sign-in banner mounts',()=>{
 const main=read('src/main.tsx').toString();
 const install=read('src/lib/pwa-install.ts').toString();
 const app=read('src/WebAppInstall.tsx').toString();
 assert.match(main,/initializePwaInstall\(\)/);
 assert.match(install,/beforeinstallprompt/);
 assert.match(install,/serviceWorker\.register\('\/sw\.js'/);
 assert.match(install,/navigator\.platform === 'MacIntel'/);
 assert.match(app,/subscribePwaInstall/);
 assert.match(app,/Share, then Add to Home Screen/);
 assert.match(app,/await installer\.prompt\(\)/);
 assert.doesNotMatch(app,/read\('orellis-install-dismissed'/);
});
test('live-update success banners are not rendered on the website or app',()=>{
 const main=read('src/main.tsx').toString();
 const app=read('src/App.tsx').toString();
 assert.doesNotMatch(main,/ConnectionNotice/);
 assert.doesNotMatch(app,/Live updates connected|Reconnecting live updates|LIVE WORKSPACE/);
 assert.match(app,/Changes could not be synchronized/);
});
test('profile edit action stays inside the profile card instead of the screen footer',()=>{
 const profile=read('src/ProfileSettings.tsx').toString();
 const app=read('src/App.tsx').toString();
 assert.doesNotMatch(profile,/createPortal|profile-bottom-action/);
 assert.doesNotMatch(app,/profile-bottom-action/);
 assert.match(profile,/flex min-w-0 items-center gap-2 whitespace-nowrap/);
 assert.match(profile,/min-h-9 shrink-0 px-0\.5 text-xs/);
 assert.doesNotMatch(profile,/flex justify-end border-t border-slate-100/);
 assert.match(profile,/>Edit profile<\/button>/);
});
