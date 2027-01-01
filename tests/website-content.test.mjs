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
test('About hero uses the supplied portrait and keeps its animation wrapper',()=>{
 const about=fs.readFileSync(new URL('../src/website/AboutPage.tsx',import.meta.url),'utf8');
 const image=fs.readFileSync(new URL('../public/images/website/orellis-about-team.webp',import.meta.url));
 assert.equal(image.toString('ascii',8,12),'WEBP');
 assert.match(about,/<AboutAnimatedSection variant="hero">[\s\S]*?Built around care\.[\s\S]*?Driven by[\s\S]*?people\./);
 assert.match(about,/<WebsitePhoto src=\{aboutTeamPhoto\}[^>]*priority/);
 assert.match(about,/<AboutPhotoEdge desktop\/>\s*<AboutPhotoEdge\/>/);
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
 assert.match(hero,/href="\/website\/home-care"/);
 assert.ok(home.includes("id:'families'"));
 assert.ok(home.includes("id:'professionals'"));
 assert.match(hero,/href="\/website\/careers"/);
 assert.match(hero,/href="\/website\/facilities"/);
 assert.match(hero,/href="\/workspace"/);
 assert.match(home,/<WebsiteInquiryForm\/>/);
});
test('the Home Care tab opens the family support page with its existing assessment inquiry',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 const main=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const page=fs.readFileSync(new URL('../src/website/HomeCarePage.tsx',import.meta.url),'utf8');
 assert.ok(chrome.includes("['Home Care','/website/home-care']"));
 assert.ok(home.includes("'/website/careers':'/website/home-care'"));
 assert.ok(main.includes(String.raw`/^\/website\/home-care\/?$/.test(pathname) ? <HomeCarePage />`));
 assert.match(page,/<WebsiteHeader page="home-care"\/>/);
 for(const id of ['home-care-services','family-experience','home-care-faq'])assert.ok(page.includes(`id="${id}"`));
 assert.ok(page.includes('/website?inquiry=home-care#contact'));
 assert.match(page,/does not schedule an assessment or confirm care/);
});
test('the Professionals tab and service strip open the Careers page with a dedicated inquiry',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 const main=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const page=fs.readFileSync(new URL('../src/website/CareersPage.tsx',import.meta.url),'utf8');
 assert.ok(chrome.includes("['Professionals','/website/careers']"));
 assert.ok(home.includes("p.id==='professionals'?'/website/careers'"));
 assert.ok(main.includes(String.raw`/^\/website\/careers\/?$/.test(pathname) ? <CareersPage />`));
 assert.match(page,/<WebsiteHeader page="careers"\/>/);
 assert.match(page,/<h1 id="career-hero-title"[^>]*font-serif[^>]*>Build your <span[^>]*>next chapter<\/span> in healthcare\.<\/h1>/);
 assert.ok(page.includes('Tell us about your experience, the settings where you’d like to work, and the schedule you’re looking for. We’ll explain what to expect from recruitment and credential review.'));
 assert.doesNotMatch(page,/after (launch|lunch)/i);
 const photo=fs.readFileSync(new URL('../public/images/website/orellis-careers-team.webp',import.meta.url));
 assert.equal(photo.toString('ascii',8,12),'WEBP');
 for(const role of ['RN','LPN','CNA','GNA','CMT'])assert.ok(page.includes(`['${role}',`));
 assert.ok(page.includes('/website?inquiry=careers#contact'));
 assert.match(page,/does not guarantee an interview, employment, or placement/);
});
test('the Facilities tab and service strip link to the dedicated staffing page',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 const main=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const page=fs.readFileSync(new URL('../src/website/FacilitiesPage.tsx',import.meta.url),'utf8');
 assert.ok(chrome.includes("['Facilities','/website/facilities']"));
 assert.ok(home.includes("p.id==='facilities'?'/website/facilities'"));
 assert.ok(main.includes(String.raw`/^\/website\/facilities\/?$/.test(pathname) ? <FacilitiesPage />`));
 assert.match(page,/<WebsiteHeader page="facilities"\/>/);
 assert.match(page,/<h1 id="facility-hero-title" className="[^"]*font-serif[^"]*">Confidence in <span[^>]*>every shift\.<\/span><\/h1>/);
 const photo=fs.readFileSync(new URL('../public/images/website/orellis-facility-partnerships.webp',import.meta.url));
 assert.equal(photo.toString('ascii',8,12),'WEBP');
 assert.match(page,/<WebsitePhoto src=\{heroPhoto\}[^>]*priority/);
 for(const id of ['partnerships','staffing-categories','staffing-request'])assert.ok(page.includes(`id="${id}"`));
 for(const role of ['RN','LPN','CNA','GNA','CMT'])assert.ok(page.includes(`code:'${role}'`));
 assert.ok(page.includes('/website?inquiry=facility-staffing#contact'));
 assert.match(page,/does not reserve staff or confirm a shift/);
});
test('public navigation retains legal destinations and the technology anchor',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 for(const path of ['/website/privacy','/website/terms','/website/about','/workspace']){
  assert.ok(chrome.includes(path),path);
 }
 assert.ok(chrome.includes('`${base}#technology`'));
 assert.match(home,/<TechnologySection\/>/);
 assert.doesNotMatch(chrome,/\/website\/sms-consent/);
 assert.match(home,/Images are illustrative\. Enquiries don’t book care/);
 for(const file of ['orellis-homepage-team.webp','orellis-team.webp']){
  const image=fs.readFileSync(new URL(`../public/images/website/${file}`,import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
 }
});
test('mobile hero images and demo thumbnails are compressed WebP assets',()=>{
 for(const file of ['orellis-homepage-team-768','orellis-about-team-768','orellis-facilities-team-768','orellis-careers-team-768','orellis-home-care-hero-768','demo-eleanor-thumb','demo-marcus-thumb','demo-amara-thumb','demo-david-thumb']){
  const image=fs.readFileSync(new URL(`../public/images/website/${file}.webp`,import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
  assert.ok(image.length<60000,file);
 }
});
test('homepage places Services before Technology and Maryland coverage before the Orellis Approach',()=>{
 const home=fs.readFileSync(new URL('../src/website/PublicWebsite.tsx',import.meta.url),'utf8');
 assert.match(home,/<section id="services"[\s\S]*?<\/section>\s*<TechnologySection\/>/);
 assert.match(home,/<section id="coverage"[\s\S]*?<\/section>\}\s*\{\(!home\|\|approach\)&&<ApproachSection/);
 const sections=['<HomepageHero/>','aria-label="Explore services"','id="services"','<TechnologySection/>','id="coverage"','<ApproachSection','id="contact"'];
 for(let index=1;index<sections.length;index++)assert.ok(home.indexOf(sections[index])>home.indexOf(sections[index-1]),sections[index]);
 for(const file of ['care-at-home.webp','care-team.jpg','orellis-professional-recruitment.webp']){
  assert.ok(home.includes(file));
  assert.ok(fs.existsSync(new URL(`../public/images/website/${file}`,import.meta.url)));
 }
});
function loadTsx(path,imports={},document){
 const source=fs.readFileSync(new URL(path,import.meta.url),'utf8');
 const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
 const exports={};
 const require=createRequire(import.meta.url);
 new Function('require','exports','document',outputText)(name=>imports[name]??require(name),exports,document);
 return exports;
}
const cardsModule=loadTsx('../src/DemoAccountCards.tsx',{'./AppIcon':loadTsx('../src/AppIcon.tsx')});
const {TechnologySection}=loadTsx('../src/website/TechnologySection.tsx',{'../DemoAccountCards':cardsModule});
const technologyMarkup=renderToStaticMarkup(createElement(TechnologySection));
test('Technology uses the uploaded design with only one public demo action',()=>{
 assert.match(technologyMarkup,/<section id="technology" aria-labelledby="marketing-tech-title"/);
 assert.match(technologyMarkup,/Care, connected\.<br\/>People, empowered\./);
 assert.match(technologyMarkup,/Platform preview · Sample data only/);
 assert.match(technologyMarkup,/<button[^>]*aria-haspopup="dialog"[^>]*>View demo account/);
 assert.match(technologyMarkup,/<dialog id="technology-demo-chooser" aria-labelledby="technology-demo-title"/);
 assert.equal((technologyMarkup.split('<dialog')[0].match(/<button /g)||[]).length,1);
 for(const role of ['family','facility_don','caregiver_cna','clinician_rn'])assert.ok(technologyMarkup.includes(`/demo?role=${role}`));
 for(const role of ['owner','operations','billing'])assert.ok(technologyMarkup.includes(`/agencies/demo?role=${role}`));
 assert.equal((technologyMarkup.match(/target="_blank" rel="noopener noreferrer"/g)||[]).length,7);
 assert.doesNotMatch(technologyMarkup,/<select|<details|<iframe|role="tablist"/);
});
test('public navigation and demo chooser keep focus transitions explicit',()=>{
 const chrome=fs.readFileSync(new URL('../src/website/WebsiteChrome.tsx',import.meta.url),'utf8');
 assert.match(chrome,/onBlur=\{event=>\{\s*if\(open&&event\.relatedTarget&&!event\.currentTarget\.contains\(event\.relatedTarget\)\)setOpen\(false\)/);
 assert.match(chrome,/requestAnimationFrame\(\(\)=>\{\s*target\.focus\(\{preventScroll:true\}\);\s*target\.scrollIntoView\(\);/);
 assert.equal((chrome.match(/followWebsiteLink\(event,href\)/g)||[]).length,2);
 const technology=fs.readFileSync(new URL('../src/website/TechnologySection.tsx',import.meta.url),'utf8');
 assert.match(technology,/dialog\.showModal\(\);\s*closeButton\.current\?\.focus\(\{preventScroll:true\}\)/);
 assert.match(technology,/function onChooserClosed\(\)[\s\S]*?setChooserOpen\(false\);\s*trigger\.current\?\.focus/);
});
test('login keeps workspace actions and agency announcements without a demo entry point',()=>{
 const {PublicLogin}=loadTsx('../src/PublicLogin.tsx',{
  './AppIcon':loadTsx('../src/AppIcon.tsx'),
  './BrandMark':{AnimatedBrandMark:()=>null},
  './lib/backend':{useBackend:()=>({})},
  './lib/pwa-install':{isStandaloneWebApp:()=>false},
  './website/PublicWebsiteLink':loadTsx('../src/website/PublicWebsiteLink.tsx',{'./seo':{siteOrigin:'https://www.orellis.org'}}),
  './login-motion.css':{},
 });
 const markup=renderToStaticMarkup(createElement(PublicLogin,{onIntroduction:()=>{},installation:createElement('p',null,'Installation instructions'),announcement:createElement('p',null,'Agency notice')}));
 assert.match(markup,/<a [^>]*href="https:\/\/www\.orellis\.org\/website" target="_blank" rel="noopener noreferrer">Visit our website/);
 assert.match(markup,/<a [^>]*href="https:\/\/www\.orellis\.org\/website#contact" target="_blank" rel="noopener noreferrer">Contact Orellis/);
 assert.match(markup,/<div class="mt-3 flex items-stretch gap-2"><button [^>]*>Back to introduction<\/button><button [^>]*aria-haspopup="dialog"[^>]*>Install web app<\/button><\/div>/);
 assert.match(markup,/<dialog [^>]*aria-label="Install the Orellis web app"[^>]*>[\s\S]*<p>Installation instructions<\/p><\/dialog>/);
 assert.doesNotMatch(markup,/<dialog\b[^>]*\sopen(?:=|[\s>])/);
 const login=fs.readFileSync(new URL('../src/PublicLogin.tsx',import.meta.url),'utf8');
 assert.match(login,/showModal\(\);\s*installClose\.current\?\.focus/);
 assert.match(login,/onClose=\{\(\)=>installTrigger\.current\?\.focus/);
 assert.doesNotMatch(markup,/Care rooted in community|Manage a staffing agency|Explore demo accounts|See Orellis in action/);
 const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
 assert.match(markup,/Agency notice/);
 assert.doesNotMatch(markup,/\/website#technology|View sample workspaces|Fictional data only/);
 assert.match(app,/<PublicLogin announcement=\{<MobileWelcome \/>\} installation=\{<InstallBanner \/>\}/);
});
test('native website links use an absolute top-level link for the system browser handoff',()=>{
 const {PublicWebsiteLink,BrowserLink}=loadTsx('../src/website/PublicWebsiteLink.tsx',{'./seo':{siteOrigin:'https://www.orellis.org'}},{documentElement:{dataset:{orellisNative:'true'}}});
 const contact=renderToStaticMarkup(createElement(PublicWebsiteLink,{sitePath:'/website#contact'},'Contact Orellis'));
 assert.match(contact,/<a href="https:\/\/www\.orellis\.org\/website#contact" target="_self" rel="noopener noreferrer">/);
 const invalid=renderToStaticMarkup(createElement(BrowserLink,{href:'javascript:alert(1)'},'Invalid link'));
 assert.equal(invalid,'<span>Invalid link</span>');
});
test('web app install dialog content exposes platform steps and only offers a supported prompt',()=>{
 const renderInstall=(prompt,installed=false,apple=false)=>{
  const {InstallBanner}=loadTsx('../src/WebAppInstall.tsx',{
   './AppIcon':loadTsx('../src/AppIcon.tsx'),
   './lib/pwa-install':{getPwaInstallState:()=>({prompt,installed}),isAppleMobile:()=>apple},
   './website/seo':{siteOrigin:'https://www.orellis.org'},
  });
  return renderToStaticMarkup(createElement(InstallBanner));
 };
 const manual=renderInstall(null);
 assert.match(manual,/Install the Orellis web app/);
 assert.match(manual,/Computer installation steps/);
 assert.match(manual,/iPhone \/ iPad/);
 assert.match(manual,/Android/);
 assert.doesNotMatch(manual,/Install on this device/);
 assert.match(renderInstall({}),/Install on this device/);
 const safari=renderInstall(null,false,true);
 assert.match(safari,/Share, then Add to Home Screen/);
 assert.match(renderInstall(null,true),/Orellis is installed on this device/);
});
test('Technology renders a live headline and separately layered photos and device mockups',()=>{
 for(const file of ['stage-team','stage-sign-in','stage-laptop','stage-phone','stage-plinths']){
  const asset=fs.readFileSync(new URL(`../public/images/website/technology/${file}.webp`,import.meta.url));
  assert.equal(asset.toString('ascii',8,12),'WEBP');
  assert.ok(technologyMarkup.includes(`/images/website/technology/${file}.webp`));
 }
 assert.doesNotMatch(technologyMarkup,/technology-showcase|sr-only/);
 assert.match(technologyMarkup,/<img [^>]*alt="Three healthcare professionals reviewing a tablet together"/);
 assert.match(technologyMarkup,/<img [^>]*alt="Laptop showing the Orellis facility workspace/);
 assert.match(technologyMarkup,/<img [^>]*alt="Phone showing the Orellis care professional workspace/);
 assert.match(technologyMarkup,/technology-artwork-light/);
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
