import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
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
 for(const search of ['', '?inquiry=unknown', '?inquiry=<script>alert(1)</script>', '?inquiry=__proto__'])assert.equal(getWebsiteInquiry(search),null);
});
test('website header and footer share the separate About page route',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 assert.equal((chrome.match(/\['About us','\/website\/about'\]/g)||[]).length,2);
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 assert.match(home,/<WebsiteHeader\/>/);
 assert.match(home,/<WebsiteFooter\/>/);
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
 assert.match(home,/Illustrative interface concept/);
});
test('public navigation retains legal destinations and uses the new technology anchor',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 for(const path of ['/website/privacy','/website/terms','/website/sms-consent','/website/about','/workspace']){
  assert.ok(chrome.includes(path),path);
 }
 assert.ok(chrome.includes('`${base}#technology`'));
 assert.match(home,/id="technology"/);
 for(const file of ['orellis-hero.webp','orellis-team.webp','orellis-technology-concept.webp']){
  const image=fs.readFileSync(new URL(`../public/images/website/${file}`,import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
 }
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
