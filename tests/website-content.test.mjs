import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/website/public-content.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {parsePublicContent,publicEmail}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const aboutSource=fs.readFileSync(new URL('../src/website/about-content.ts',import.meta.url),'utf8');
const aboutCompiled=ts.transpileModule(aboutSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {getWebsiteInquiry}=await import(`data:text/javascript;base64,${Buffer.from(aboutCompiled).toString('base64')}`);
test('About page inquiry links show context without confirming bookings',()=>{
 assert.match(getWebsiteInquiry('?inquiry=home-care').body,/No assessment has been scheduled/);
 assert.match(getWebsiteInquiry('?inquiry=facility-staffing').body,/No coverage or clinician assignment has been confirmed/);
 assert.match(getWebsiteInquiry('?inquiry=careers').body,/No employment or placement has been confirmed/);
 for(const search of ['', '?inquiry=unknown', '?inquiry=<script>alert(1)</script>', '?inquiry=__proto__'])assert.equal(getWebsiteInquiry(search),null);
});
test('website header and footer share the separate About page route',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 assert.equal((chrome.match(/\['About us','\/website\/about'\]/g)||[]).length,2);
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 assert.match(home,/<WebsiteHeader\/>/);
 assert.match(home,/<WebsiteFooter\/>/);
});
test('the root opens the public website without changing the installed workspace launch route',()=>{
 const main=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const manifest=JSON.parse(fs.readFileSync(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
 assert.match(main,/pathname === '\/' && !hasSignInCallback/);
 assert.match(main,/isPublicHome \? <PublicWebsite \/>/);
 assert.equal(manifest.start_url,'/workspace');
});
test('marketing hero uses live copy and links to existing audience destinations',()=>{
 const hero=fs.readFileSync(new URL('../src/website/HomepageHero.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 assert.match(hero,/<h1[^>]*>Healthcare staffing, built around care\.<\/h1>/);
 for(const id of ['facilities','professionals','families']){
  assert.ok(hero.includes(`href="#${id}"`));
  assert.ok(home.includes(`id:'${id}'`));
 }
 assert.match(hero,/href="\/workspace"/);
 assert.match(home,/<WebsiteInquiryForm\/>/);
});
test('public navigation retains legal destinations and the technology anchor',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 for(const path of ['/website/privacy','/website/terms','/website/sms-consent','/website/about','/workspace']){
  assert.ok(chrome.includes(path),path);
 }
 assert.ok(chrome.includes('`${base}#technology`'));
 assert.match(home,/<TechnologySection\/>/);
 for(const file of ['orellis-hero.webp','orellis-team.webp']){
  const image=fs.readFileSync(new URL(`../public/images/website/${file}`,import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
 }
});
test('homepage follows the published service-first flow while preserving the current hero',()=>{
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 const sections=['<HomepageHero/>','aria-label="Explore services"','id="services"','<ApproachSection','id="coverage"','<TechnologySection/>','id="contact"'];
 for(let index=1;index<sections.length;index++)assert.ok(home.indexOf(sections[index])>home.indexOf(sections[index-1]),sections[index]);
 for(const file of ['care-at-home.webp','care-team.jpg','care-professional.jpg']){
  assert.ok(home.includes(file));
  assert.ok(fs.existsSync(new URL(`../public/images/website/${file}`,import.meta.url)));
 }
});
const technologySource=fs.readFileSync(new URL('../src/website/TechnologySection.tsx',import.meta.url),'utf8');
const technologyCompiled=ts.transpileModule(technologySource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const technologyModule={exports:{}};
new Function('require','exports',technologyCompiled)(createRequire(import.meta.url),technologyModule.exports);
const technologyMarkup=renderToStaticMarkup(createElement(technologyModule.exports.TechnologySection));
test('Technology renders three linked role tabs and selects only Professionals by default',()=>{
 assert.match(technologyMarkup,/<section id="technology" aria-labelledby="marketing-tech-title"/);
 assert.ok(technologyMarkup.includes('Powered by technology. Driven by people.'));
 assert.match(technologyMarkup,/role="tablist" aria-label="Orellis demo workspace roles"/);
 for(const role of ['professionals','facilities','families']){
  const active=role==='professionals';
  assert.match(technologyMarkup,new RegExp(`role="tab" id="tech-tab-${role}" aria-controls="tech-panel-${role}" aria-selected="${active}" tabindex="${active?0:-1}"`));
  assert.match(technologyMarkup,new RegExp(`role="tabpanel" id="tech-panel-${role}" aria-labelledby="tech-tab-${role}"[^>]+${active?'class=':'hidden=""'}`));
 }
 assert.equal((technologyMarkup.match(/hidden=""/g)||[]).length,2);
});
test('Technology uses transparent local screenshots and distinguishes the desktop mockup from the live workspace',()=>{
 const files=['caregiver-home','caregiver-shifts','facility-overview','facility-request','facility-roster','facility-timecard','family-home','family-schedule','family-care-log','family-next-visit','family-care-team','family-account','family-recipient','workspace-sign-in'];
 assert.equal((technologyMarkup.match(/<img /g)||[]).length,3);
 for(const file of files){
  const asset=fs.readFileSync(new URL(`../public/images/website/technology/${file}.webp`,import.meta.url));
  assert.equal(asset.toString('ascii',8,12),'WEBP');
  assert.equal(asset.toString('ascii',12,16),'VP8X');
  assert.ok(asset[20]&0x10,`${file} should have an alpha channel`);
  assert.ok(technologySource.includes(`${file}.webp`));
 }
 for(const file of ['caregiver-home','facility-overview','family-home'])assert.match(technologyMarkup,new RegExp(`<img src="/images/website/technology/${file}\\.webp" width="[0-9]+" height="[0-9]+" loading="lazy" decoding="async" alt="[^"]+"`));
 assert.match(technologyMarkup,/role="group" aria-label="Device view"/);
 assert.match(technologySource,/Illustrative desktop mockup · Not a live dashboard/);
 assert.equal((technologyMarkup.match(/Actual Orellis demo interface\. Sample data only; no live clinical records, location tracking or performance metrics shown\./g)||[]).length,2);
 assert.doesNotMatch(technologyMarkup,/<iframe|href="\/workspace/);
});
test('public content copies only the public allowlist',()=>{
 assert.deepEqual(parsePublicContent([{channel:'website',title:'Contact',body:'Public details',phone:'3015550123',email:'team@example.com',patient:'private',auth_user_id:'private'}]),[{channel:'website',title:'Contact',body:'Public details',phone:'3015550123',email:'team@example.com'}]);
});
test('unknown channels and malformed records cannot become public content',()=>{
 assert.deepEqual(parsePublicContent([null,[],{channel:'clinical',title:'No',body:'No'},{channel:'website',title:3,body:'No'}]),[]);
 assert.throws(()=>parsePublicContent({error:'unavailable'}));
 assert.deepEqual(parsePublicContent([]),[]);
});
test('public copy is bounded and markup remains inert text',()=>{
 const [row]=parsePublicContent([{channel:'mobile',title:'x'.repeat(200),body:'<script>alert(1)</script>',phone:null,email:42}]);
 assert.equal(row.title.length,150);assert.equal(row.body,'<script>alert(1)</script>');assert.equal(row.phone,'');assert.equal(row.email,'');
});
test('public email validates a single address and rejects URI/header injection',()=>{
 assert.equal(publicEmail(' support@example.com '),'support@example.com');
 for(const value of ['javascript:alert(1)','mailto:a@example.com','a@example.com?subject=private','a@example.com\r\nBcc:b@example.com','a@example.com,b@example.com',''])assert.equal(publicEmail(value),null);
});
