import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { isPublicNotFound, renderSeoHead, resolveSeoPage, seoPaths, seoRobots, seoSitemap, siteOrigin } from '../src/website/seo.ts';

test('every public search page has a unique title, canonical, description and existing share image',()=>{
 const uniquePages = seoPaths.filter(path=>path!=='/website').map(path=>resolveSeoPage(path)).filter(page=>page.canonical);
 assert.equal(uniquePages.length, 8);
 for (const key of ['title','canonical','description']) {
  assert.equal(new Set(uniquePages.map(page=>page[key])).size, uniquePages.length);
 }
 for (const page of uniquePages) {
  assert.ok(fs.existsSync(new URL(`../public${page.image}`, import.meta.url)),page.image);
  const html=renderSeoHead(page,true);
  assert.ok(html.includes(`href="${siteOrigin}${page.canonical}"`));
  assert.ok(html.includes(`name="robots" content="${page.noindex ? 'noindex, nofollow' : 'index, follow'}"`));
  assert.match(html, /name="description"/);
  assert.match(html, /property="og:locale" content="en_US"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(renderSeoHead(page,false), /name="robots" content="noindex, nofollow"/);
 }
 assert.equal(resolveSeoPage('/website/', '?inquiry=home-care').canonical,'/');
 const home = renderSeoHead(resolveSeoPage('/'),true);
 assert.match(home,/"@type":"Organization"/);
 assert.match(home,/"@type":"WebSite"/);
 assert.doesNotMatch(home, /aggregateRating|medicalSpecialty|telephone/);
});

test('sign-in, demos, callback and fallback URLs stay noindex even after launch',()=>{
 for (const [path, search, hash] of [
  ['/workspace'], ['/workspace/family'], ['/demo','?role=rn'], ['/agencies/demo/'],
  ['/gusto/callback','?code=example'], ['/','?code=example'], ['/','','#access_token=example&refresh_token=example'],
  ['/unknown'], ['/app-shell.html'],
 ]) {
  const html=renderSeoHead(resolveSeoPage(path,search,hash),true);
  assert.match(html,/name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(html,/canonical|og:|example/);
 }
});

test('existing private deep links are included in static output but stay out of public search',()=>{
 const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 const family=app.split('const familyTabs:')[1].split('const familyTeam')[0];
 const facility=app.split('const facilityTabs:')[1].split('const facilityStaff')[0];
 const tabs=(source,prefix)=>[...source.matchAll(/path: '([^']+)'/g)].map(match=>`${prefix}/${match[1]}`);
 for (const path of ['/auth/complete','/account/security','/admin','/agencies',...tabs(family,'/family'),...tabs(facility,'/facility')]) {
  assert.ok(seoPaths.includes(path),path);
  assert.ok(!seoSitemap().includes(`${siteOrigin}${path}</loc>`),path);
  const html=renderSeoHead(resolveSeoPage(path),true);
  assert.match(html,/name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(html,/canonical|property="og:/);
 }
});

test('only the home document preloads the same responsive candidates it renders',()=>{
 const config=fs.readFileSync(new URL('../vite.config.ts',import.meta.url),'utf8');
 const hero=fs.readFileSync(new URL('../src/website/HomepageHero.tsx',import.meta.url),'utf8');
 const media=fs.readFileSync(new URL('../src/website/hero-media.ts',import.meta.url),'utf8');
 assert.match(config,/page\.canonical === '\/'[\s\S]*imagesrcset="\$\{homepageHero\.srcSet\}" imagesizes="\$\{homepageHero\.sizes\}"/);
 assert.match(hero,/<WebsitePhoto \{\.\.\.homepageHero\}[^>]*priority/);
 const candidates=[...media.matchAll(/(\/images\/[^ ]+\.webp) (\d+)w/g)];
 assert.deepEqual(candidates.map(([, , width])=>Number(width)),[480,768,1536]);
 for (const [,path] of candidates) assert.ok(fs.existsSync(new URL(`../public${path}`,import.meta.url)),path);
});

test('public startup defers workspace code to the existing workspace route',()=>{
 const main=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const workspace=fs.readFileSync(new URL('../src/WorkspaceEntry.tsx',import.meta.url),'utf8');
 assert.match(main,/lazy\(\(\) => import\('\.\/WorkspaceEntry'\)\)/);
 assert.doesNotMatch(main,/from '\.\/App'|from '\.\/lib\/backend'/);
 assert.match(workspace,/<BackendProvider><App \/><\/BackendProvider>/);
});

test('sitemap lists only canonical marketing URLs and robots advertises it only after opt-in',()=>{
 const urls=[...seoSitemap().matchAll(/<loc>(.*?)<\/loc>/g)].map(match=>match[1]);
 assert.deepEqual(urls,['/','/website/about','/website/facilities','/website/careers','/website/home-care','/website/app'].map(path=>siteOrigin+path));
 assert.match(seoRobots(false),/Disallow: \//);
 assert.doesNotMatch(seoRobots(false),/Sitemap:/);
 assert.ok(seoRobots(true).includes(`Sitemap: ${siteOrigin}/sitemap.xml`));
});

test('public not-found metadata remains noindex and does not affect existing destinations',()=>{
 for (const path of ['/website/unknown','/website/missing/nested/','/404.html']) {
  assert.equal(isPublicNotFound(path),true);
  const head=renderSeoHead(resolveSeoPage(path),true);
  assert.match(head,/<title[^>]*>Page not found \| Orellis Group LLC<\/title>/);
  assert.match(head,/content="noindex, nofollow"/);
  assert.doesNotMatch(head,/canonical/);
 }
 for(const path of [...seoPaths,'/website/about/','/website/sms-consent/','/workspace/family','/account/security']) {
  assert.equal(isPublicNotFound(path),false,path);
 }
});
