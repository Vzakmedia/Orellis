import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { isPublicNotFound, renderSeoHead, resolveSeoPage, seoPaths, seoRobots, seoSitemap, siteOrigin } from '../src/website/seo.ts';

test('every public search page has a unique title, canonical, description and existing share image',()=>{
 const uniquePages = seoPaths.filter(path=>path!=='/website').map(path=>resolveSeoPage(path)).filter(page=>page.canonical);
 assert.equal(uniquePages.length, 6);
 for (const key of ['title','canonical','description']) {
  assert.equal(new Set(uniquePages.map(page=>page[key])).size, uniquePages.length);
 }
 for (const page of uniquePages) {
  assert.ok(fs.existsSync(new URL(`../public${page.image}`, import.meta.url)),page.image);
  const html=renderSeoHead(page,true);
  assert.ok(html.includes(`href="${siteOrigin}${page.canonical}"`));
  assert.match(html, /name="robots" content="index, follow"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(renderSeoHead(page,false), /name="robots" content="noindex, nofollow"/);
 }
 assert.equal(resolveSeoPage('/website/', '?inquiry=home-care').canonical,'/');
 assert.match(renderSeoHead(resolveSeoPage('/'),true),/"@type":"Organization"/);
});

test('sign-in, demos, callback and fallback URLs stay noindex even after launch',()=>{
 for (const [path, search, hash] of [
  ['/workspace'], ['/workspace/family'], ['/demo','?role=rn'], ['/agencies/demo/'],
  ['/gusto/callback','?code=example'], ['/','?code=example'], ['/','','#access_token=example&refresh_token=example'],
  ['/unknown'], ['/app-shell.html'], ['/website/privacy'], ['/website/terms'],
 ]) {
  const html=renderSeoHead(resolveSeoPage(path,search,hash),true);
  assert.match(html,/name="robots" content="noindex, nofollow"/);
  assert.doesNotMatch(html,/canonical|og:|example/);
 }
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
