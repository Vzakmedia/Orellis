import { useState } from 'react';
import { AppIcon } from '../AppIcon';
import { dispatchPhone } from '../lib/dispatch-phone';
import { marylandCommunities, marylandRegions } from '../../supabase/functions/server/maryland-locations';
import { publicEmail } from './public-content';
import { usePublicContent } from './usePublicContent';
import { HomepageHero, WebsitePhoto } from './HomepageHero';
import { ApproachSection } from './ApproachSection';
import { WebsiteHeader, WebsiteFooter } from './WebsiteChrome';
import { getWebsiteInquiry, homeCareNotice, staffingNotice } from './about-content';
import { cmsSection } from '../content-cms';
import { usePublicCms } from './usePublicCms';
import { WebsiteInquiryForm } from './WebsiteInquiryForm';
import { useMarketingMetadata } from './useMarketingMetadata';
import { TechnologySection } from './TechnologySection';
import './homepage.css';

const link='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
const primary=`${link} bg-[#092646] text-white hover:bg-[#173b65]`;
const secondary=`${link} border border-[#cdc5b4] bg-white text-navy hover:bg-[#f6f3eb]`;
const contactLink='inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[#cdc5b4] bg-white px-3 py-2 text-sm font-semibold hover:bg-[#f6f3eb]';
const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const eyebrow='text-sm font-semibold uppercase tracking-[.15em] text-[#795b16]';
const heading='font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl';
const roles=['RN','LPN','CNA','GNA','CMT'];
const pathways=[
 {id:'facilities',icon:'Home',label:'Facilities',tag:'Healthcare staffing',title:'Plan coverage for your facility.',body:'Tell us the care setting, roles, and dates you’re planning for. We’ll discuss whether the request is within scope and what the next steps involve.',steps:['Discuss single shifts or multi-day coverage','Outline unit needs and role requirements','Ask about credential review and scheduling'],noticeLabel:'Staffing licensing notice',note:staffingNotice,cta:'Discuss staffing needs',inquiry:'facility-staffing',photo:'care-team.jpg',alt:'Stock photograph of a healthcare professional using a phone'},
 {id:'professionals',icon:'Credentials',label:'Professionals',tag:'Professional recruitment',title:'Bring your experience to Maryland care teams.',body:'Introduce yourself, your credentials, and the settings where you’d like to work. Our team can explain screening, credential review, and onboarding.',steps:['Share your role and preferred work setting','Discuss screening and credential requirements','Learn how the web workspace supports your schedule'],noticeLabel:'Staffing and recruitment notice',note:'Opportunities are subject to review, availability, and authorized HCSA scope. An inquiry does not guarantee employment or placement.',cta:'Ask about opportunities',inquiry:'careers',photo:'care-professional.jpg',alt:'Stock portrait of a healthcare professional outdoors'},
 {id:'families',icon:'heart',label:'Home Care',tag:'For individuals & families',title:'Find out what support at home could look like.',body:'Tell us what would make daily life easier. We can explain what an assessment involves and whether the support you’re seeking is within scope.',steps:['Discuss companionship and daily routines','Ask about personal care and assessment','Confirm local availability and next steps'],noticeLabel:'Home care licensing notice',note:homeCareNotice,cta:'Discuss care at home',inquiry:'home-care',photo:'care-at-home.webp',alt:'Illustration of a caregiver and an older adult talking at home'},
];
const questions=[
 {q:'Where in Maryland can I request services?',a:'We welcome inquiries from every Maryland region, including all 23 counties and Baltimore City. Specific services, staff availability, scheduling, and eligibility must be confirmed directly with Orellis.'},
 {q:'How do I arrange care or request staffing?',a:'Use the agency-published phone or email in the contact section below to begin a general inquiry. Do not send diagnoses, medical records, or other protected health information through ordinary email. Services are not booked or confirmed on this website.'},
 {q:'How do I access the Orellis app?',a:'Choose “Open your workspace” to use all currently available features in your browser—no download is needed. Sign in with the same agency-assigned account you use on mobile. Families, facility partners, and care professionals are directed to their authorized workspace. Public visitors cannot access private care records.'},
 {q:'Is this an emergency or monitored care service?',a:'No. This website does not monitor care or submit emergency requests. For a medical emergency, call 911 and follow your emergency protocol. Contact the agency to confirm support hours and response expectations.'},
];
export function PublicWebsite(){
 const {content,state,refresh,refreshing}=usePublicContent();
 const cms=usePublicCms(),home=cms.documents['website.home'];
 const servicesIntro=home&&cmsSection(home,'services_intro'),approach=home&&cmsSection(home,'approach'),coverage=home&&cmsSection(home,'coverage'),workspace=home&&cmsSection(home,'workspace');
 const item=content.find(c=>c.channel==='website');
 const phone=dispatchPhone(item?.phone),email=publicEmail(item?.email||'')||'admin@orellis.org';
 const [region,setRegion]=useState('');
 const inquiry=getWebsiteInquiry(window.location.search);
 const communities=marylandCommunities.filter(c=>c.region===region);
 const counties=[...new Set(communities.map(c=>c.county))].sort();
 useMarketingMetadata('Maryland Healthcare Staffing & Home Care | Orellis Group LLC','Explore Maryland facility staffing, healthcare career inquiries, and home care. See how the Orellis mobile web workspace supports professionals, facilities, and families.','/website');
 return <div className="orellis-website orellis-website-home min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader/>
  <main id="website-main">
   <HomepageHero/>
   <nav aria-label="Explore services" className="border-b border-[#BA9236] bg-[#092646] text-[#ead29a] [&_svg]:text-inherit [&_a:hover]:bg-[#173b65] [&_a:focus-visible]:outline-[#ead29a]!">
    <div className={`${wrap} grid grid-cols-2 gap-1 py-2 lg:grid-cols-4 lg:py-4`}>
     {pathways.map(p=><a key={p.id} href={`#${p.id}`} className="flex min-h-12 min-w-0 items-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-semibold hover:bg-[#F8F6F1] sm:gap-3 sm:px-4"><AppIcon name={p.icon} className="!h-4 !w-4 shrink-0 text-[#795b16]"/>{p.label}<AppIcon name="arrow" className="ml-auto hidden !h-4 !w-4 shrink-0 text-[#795b16] sm:block"/></a>)}
     <a href="#technology" className="flex min-h-12 min-w-0 items-center gap-1.5 rounded-lg px-2 py-2.5 text-sm font-semibold hover:bg-[#F8F6F1] sm:gap-3 sm:px-4"><svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 text-[#795b16]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/></svg>Technology<AppIcon name="arrow" className="ml-auto hidden !h-4 !w-4 shrink-0 text-[#795b16] sm:block"/></a>
    </div>
   </nav>
   <section id="services" aria-labelledby="marketing-services-title" className={`${wrap} scroll-mt-6 py-14 lg:py-20`}>
    <div className="mb-8 grid gap-4 md:grid-cols-[1.25fr_.75fr] md:items-end md:gap-10">
     <div><p className={eyebrow}>{servicesIntro?.fields.eyebrow||'A place for you'}</p><h2 id="marketing-services-title" className={`${heading} mt-3 max-w-xl whitespace-pre-wrap`}>{servicesIntro?.fields.title||'Different needs. The same human approach.'}</h2></div>
     <p className="max-w-sm whitespace-pre-wrap text-base leading-7 text-slate-700">{servicesIntro?.fields.body||'Whether you’re looking for support or ready to offer it, let’s start with a conversation.'}</p>
    </div>
    <div className="grid gap-5 lg:grid-cols-3">{pathways.map(p=><article id={p.id} tabIndex={-1} aria-labelledby={`${p.id}-title`} key={p.id} className="home-service-card flex min-w-0 scroll-mt-6 flex-col overflow-hidden rounded-2xl border border-[#ded8c8] bg-white">
     <div className="aspect-[16/10] overflow-hidden border-b border-[#ded8c8]">
      <WebsitePhoto src={`/images/website/${p.photo}`} alt={p.alt} className="home-service-photo h-full w-full object-cover object-center"/>
     </div>
     <div className="flex flex-1 flex-col p-5 sm:p-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#795b16]"><AppIcon name={p.icon} className="!h-4 !w-4 shrink-0"/>{p.tag}</p>
      <h3 id={`${p.id}-title`} className="mt-3 font-serif text-2xl font-semibold leading-tight">{p.title}</h3><p className="mt-3 text-sm leading-7 text-slate-700">{p.body}</p>
      <ul className="mt-4 space-y-2 text-sm leading-6 text-slate-700">{p.steps.map(step=><li key={step} className="flex items-start gap-2"><AppIcon name="check" className="mt-1 !h-4 !w-4 shrink-0 text-[#795b16]"/>{step}</li>)}</ul>
      {p.id!=='families'&&<ul aria-label="Intended staffing categories" className="mt-4 flex flex-wrap gap-1.5">{roles.map(role=><li key={role} className="rounded bg-[#f2eee5] px-2 py-1 text-sm font-semibold">{role}</li>)}</ul>}
      <div className="mb-5 mt-4 rounded-lg border border-[#e8e2d6] bg-[#faf8f2] p-3 text-sm leading-6 text-slate-700"><p className="font-semibold text-[#795b16]">{p.noticeLabel}</p><p>{p.note}</p></div>
      <a href={`/website?inquiry=${p.inquiry}#contact`} className={`${secondary} mt-auto justify-between`}>{p.cta}<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a>
     </div>
    </article>)}</div>
    <p className="mt-4 text-sm leading-6 text-slate-700">Imagery is illustrative and does not depict Orellis staff or clients. An inquiry does not book care, reserve staff, or confirm availability.</p>
   </section>
   {(!home||approach)&&<ApproachSection content={approach?.fields}/>}
   {(!home||coverage)&&<section id="coverage" className={`${wrap} scroll-mt-6 py-10 lg:py-14`}><div className="grid items-start gap-5 rounded-2xl border border-[#ded8c8] bg-[#f2eee4] p-5 sm:p-7 lg:grid-cols-[1fr_.8fr] lg:gap-10"><div><p className={eyebrow}>{coverage?.fields.eyebrow||'Maryland, together'}</p><h2 className="mt-2 whitespace-pre-wrap font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{coverage?.fields.title||'One state. Every community matters.'}</h2><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{coverage?.fields.body||'From Western Maryland to the Eastern Shore, we welcome inquiries from all 23 counties and Baltimore City.'}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{coverage?.fields.note||'Contact us to confirm service and staff availability in your community.'}</p><a href={coverage?.fields.cta_href||'#contact'} className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">{coverage?.fields.cta_label||'Ask about your community'}<AppIcon name="arrow" className="!h-4 !w-4"/></a></div>
    <div className="min-w-0 rounded-xl border border-[#ded8c8] bg-white p-4 sm:p-5">
     <label className="grid gap-2 text-sm font-semibold"><span className="flex items-center gap-2"><AppIcon name="pin" className="!h-4 !w-4 text-[#795b16]"/>Explore a Maryland region</span><select value={region} onChange={e=>setRegion(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-[#c9c1ae] bg-[#faf9f5] px-3 py-2 text-base"><option value="">Choose a region</option>{marylandRegions.map(r=><option key={r} value={r}>{r}</option>)}</select></label>
     <p role="status" className="mt-2 text-sm leading-6 text-slate-700">{region?`${counties.length} ${counties.length===1?'jurisdiction':'jurisdictions'} in ${region}`:'Select a region to see the counties it includes.'}</p>
     {region&&<ul className="mt-3 flex flex-wrap gap-2">{counties.map(c=><li key={c} className="rounded-md bg-[#f5f3ec] px-2.5 py-1.5 text-sm">{c}{c==='Baltimore City'||c==='Baltimore County'?'':' County'}</li>)}</ul>}
    </div>
   </div></section>}
   <TechnologySection/>
   <section aria-labelledby="website-workspace-title" className="border-b border-[#ded8c8] bg-[#eeeade]">
    <div className={`${wrap} grid items-center gap-5 py-10 lg:grid-cols-[1fr_auto] lg:gap-12`}>
     <div><p className={eyebrow}>{workspace?.fields.eyebrow||'Already connected?'}</p><h2 id="website-workspace-title" className="mt-3 whitespace-pre-wrap font-serif text-3xl font-semibold leading-tight tracking-tight">{workspace?.fields.title||'Your Orellis workspace is here.'}</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-slate-700">Use your assigned account to access the tools and records authorized for your role on mobile or desktop. No download is needed.</p></div>
     <div className="flex flex-wrap gap-3"><a href={workspace?.fields.cta_href||'/workspace'} className={primary}>{workspace?.fields.cta_label||'Sign in to your workspace'}<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a><a href="/agencies" className={secondary}>Existing agency workspace</a></div>
    </div>
   </section>
   <section className={`${wrap} py-14 lg:py-20`}><div className="grid gap-7 lg:grid-cols-[.8fr_1.2fr] lg:gap-16"><div><p className={eyebrow}>A little clarity</p><h2 className={`${heading} mt-3`}>Good questions.<br/>A clear place to start.</h2></div><div className="divide-y divide-[#ded8c8] border-y border-[#ded8c8]">{questions.map(q=><details key={q.q} className="group py-1"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 font-serif text-lg font-semibold leading-7 [&::-webkit-details-marker]:hidden">{q.q}<span aria-hidden="true" className="shrink-0 font-sans text-xl text-[#795b16] group-open:hidden">+</span><span aria-hidden="true" className="hidden shrink-0 font-sans text-xl text-[#795b16] group-open:inline">−</span></summary><p className="pb-4 pr-4 text-sm leading-7 text-slate-700">{q.a}</p></details>)}</div></div></section>
   <section id="contact" aria-labelledby="website-contact-title" className={`${wrap} scroll-mt-6 pb-14 lg:pb-20`}><div className="grid items-start gap-5 rounded-2xl border border-[#d5c8a5] bg-[#eee8d9] p-5 sm:p-7 lg:grid-cols-[.85fr_1.15fr] lg:gap-10"><div><p className={eyebrow}>General enquiries</p><h2 id="website-contact-title" className="mt-2 font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{item?.title||'Contact Orellis Group LLC'}</h2><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{item?.body||'Ask about home care, staffing, or working with Orellis.'}</p><p className="mt-2 text-sm leading-6 text-slate-700">Please don’t share sensitive health information. For emergencies, call 911.</p>
     <div className="mt-3 flex flex-wrap gap-2">{phone&&<a href={`tel:${phone}`} className={`${contactLink} break-all`}><AppIcon name="phone" className="!h-4 !w-4 shrink-0"/>{item?.phone}</a>}<a href={`mailto:${encodeURIComponent(email).replace('%40','@')}`} className={contactLink}><AppIcon name="mail" className="!h-4 !w-4 shrink-0"/><span className="min-w-0 break-all">{email}</span></a></div>
     {state==='unavailable'&&<button type="button" disabled={refreshing} onClick={()=>void refresh()} className="mt-1 min-h-11 rounded-lg text-sm font-semibold underline decoration-[#a98735] underline-offset-4 disabled:cursor-wait">{refreshing?'Checking agency details…':'Retry loading agency contact details'}</button>}
    </div>
    <div className="min-w-0 rounded-xl border border-[#ded8c8] bg-white px-4 sm:px-5">{inquiry&&<div className="mt-4 rounded-lg border border-[#d5c8a5] bg-[#faf9f5] p-3"><h3 className="font-serif text-lg font-semibold">{inquiry.title}</h3><p className="mt-1 text-sm leading-6 text-slate-700">{inquiry.body}</p></div>}
     <details open={inquiry ? true : undefined} className="group"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-lg py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden"><span className="flex items-center gap-2"><AppIcon name="mail" className="!h-4 !w-4 shrink-0 text-[#795b16]"/>Send a general enquiry</span><span aria-hidden="true" className="text-xl leading-none text-[#795b16] group-open:hidden">+</span><span aria-hidden="true" className="hidden text-xl leading-none text-[#795b16] group-open:inline">−</span></summary><WebsiteInquiryForm/></details>
    </div>
   </div></section>
  </main>
  <WebsiteFooter/>
 </div>;
}
