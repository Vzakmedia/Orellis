import { useState } from 'react';
import { AppIcon } from '../AppIcon';
import { dispatchPhone } from '../lib/dispatch-phone';
import { marylandCommunities, marylandRegions } from '../../supabase/functions/server/maryland-locations';
import { publicEmail } from './public-content';
import { usePublicContent } from './usePublicContent';
import { HomepageHero, teamAlt, teamPhoto, WebsitePhoto } from './HomepageHero';
import { ApproachSection } from './ApproachSection';
import { WebsiteHeader, WebsiteFooter } from './WebsiteChrome';
import { getWebsiteInquiry } from './about-content';
import { cmsSection } from '../content-cms';
import { usePublicCms } from './usePublicCms';
import { WebsiteInquiryForm } from './WebsiteInquiryForm';
import { useMarketingMetadata } from './useMarketingMetadata';
import './homepage.css';

const link='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
const primary=`${link} bg-[#092646] text-white hover:bg-[#173b65]`;
const secondary=`${link} border border-[#cdc5b4] bg-white text-navy hover:bg-[#f6f3eb]`;
const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const roles=['RN','LPN','CNA','GNA','CMT'];
const pathways=[
 {id:'facilities',number:'01',icon:'Home',tag:'For facility partners',title:'Staffing solutions',body:'Discuss coverage needs for your facility, from individual shifts to longer-term scheduling. These are intended staffing categories, not a live roster.',note:'Facility staffing is subject to Maryland Health Care Staff Agency (HCSA) licensing and authorized scope.',cta:'Discuss staffing needs'},
 {id:'professionals',number:'02',icon:'Credentials',tag:'For healthcare professionals',title:'Build your career in care',body:'Tell us about your experience and credentials. Our team can explain screening, credential review, and next steps. An inquiry does not guarantee work or placement.',note:'Staffing opportunities are subject to review, availability, and authorized HCSA scope.',cta:'Connect with our team'},
 {id:'families',number:'03',icon:'heart',tag:'For individuals & families',title:'Home care inquiries',body:'Start a conversation about personal care, companionship, or support with day-to-day routines. We can discuss your needs and explain the next steps.',note:'Home care is separate from facility staffing and is subject to Maryland Residential Service Agency (RSA) licensing and authorized scope.',cta:'Discuss care at home'},
];
const technology=[
 {icon:'user',title:'Role-based dashboards',body:'Authorized users can access their workspace from browsers on iOS, Android, and desktop. No download or app-store listing.'},
 {icon:'shield',title:'Screening & credential review',body:'Orellis uses Checkr for background screening and reviews credentials as part of onboarding. Screening alone does not establish eligibility.'},
 {icon:'lock',title:'Payroll & oversight',body:'Gusto supports payroll for eligible staff. Administrators oversee onboarding, staffing, and account workflows.'},
];
const questions=[
 {q:'Where in Maryland can I request services?',a:'We welcome inquiries from every Maryland region, including all 23 counties and Baltimore City. Specific services, staff availability, scheduling, and eligibility must be confirmed directly with Orellis.'},
 {q:'How do I arrange care or request staffing?',a:'Use the agency-published phone or email in the contact section below to begin a general inquiry. Do not send diagnoses, medical records, or other protected health information through ordinary email. Services are not booked or confirmed on this website.'},
 {q:'How do I access the Orellis app?',a:'Choose “Open your workspace” to use all currently available features in your browser—no download is needed. Sign in with the same agency-assigned account you use on mobile. Families, facility partners, and care professionals are directed to their authorized workspace. Public visitors cannot access private care records.'},
 {q:'Is this an emergency or monitored care service?',a:'No. This website does not monitor care or submit emergency requests. For a medical emergency, call 911 and follow your emergency protocol. Contact the agency to confirm support hours and response expectations.'},
];
export function PublicWebsite(){
 const {content,state,refresh,refreshing,updatedAt}=usePublicContent();
 const cms=usePublicCms(),home=cms.documents['website.home'];
 const approach=home&&cmsSection(home,'approach'),coverage=home&&cmsSection(home,'coverage'),workspace=home&&cmsSection(home,'workspace');
 const item=content.find(c=>c.channel==='website');
 const phone=dispatchPhone(item?.phone),email=publicEmail(item?.email||'');
 const [region,setRegion]=useState('All Maryland');
 const inquiry=getWebsiteInquiry(window.location.search);
 const communities=marylandCommunities.filter(c=>region==='All Maryland'||c.region===region);
 const counties=[...new Set(communities.map(c=>c.county))].sort();
 useMarketingMetadata('Maryland Healthcare Staffing | Orellis Group LLC','Explore Maryland healthcare staffing, professional onboarding, and home care inquiries with Orellis Group LLC. Services are subject to applicable licensing and authorized scope.');
 return <div className="orellis-website min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader/>
  <main id="website-main">
   <HomepageHero/>
   <div className="border-b border-[#ded8c8] bg-[#F8F6F1]"><div className={`${wrap} flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-2.5`}><a href="#coverage" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline decoration-[#BA9236] underline-offset-4"><AppIcon name="pin" className="!h-4 !w-4 text-[#795b16]"/>Explore Maryland coverage</a><p className="text-sm leading-6 text-slate-700">Imagery is illustrative and does not depict Orellis staff or clients.</p></div></div>
   <section id="services" aria-labelledby="marketing-services-title" className={`${wrap} scroll-mt-6 py-14 lg:py-20`}>
    <div className="mb-9 grid gap-4 md:grid-cols-[1.2fr_.8fr] md:items-end"><div><p className="text-sm font-bold uppercase tracking-[.15em] text-[#795b16]">Who we work with</p><h2 id="marketing-services-title" className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-tight lg:text-5xl">Connecting the people<br className="hidden md:block"/> who make care possible.</h2></div><p className="max-w-md text-base leading-7 text-slate-700">Orellis Group LLC helps Maryland facilities, healthcare professionals, and families understand their options and take the next step.</p></div>
    <div className="grid gap-5 lg:grid-cols-3">{pathways.map(p=><article id={p.id} key={p.id} className="flex min-w-0 scroll-mt-6 flex-col rounded-xl border border-[#ded8c8] border-t-2 border-t-[#BA9236] bg-white p-6 sm:p-7">
     <div className="flex items-center justify-between"><span className="grid h-11 w-11 place-items-center rounded-full bg-[#f4eee0] text-[#795b16]"><AppIcon name={p.icon} className="!h-5 !w-5"/></span><span className="text-sm font-semibold tracking-widest text-[#795b16]">{p.number}</span></div>
     <p className="mt-5 text-sm font-semibold text-[#795b16]">{p.tag}</p><h3 className="mt-2 font-serif text-2xl font-semibold leading-tight">{p.title}</h3><p className="mt-3 text-sm leading-7 text-slate-700">{p.body}</p>
     {p.id!=='families'&&<ul aria-label="Intended staffing categories" className="mt-4 flex flex-wrap gap-1.5">{roles.map(role=><li key={role} className="rounded bg-[#f2eee5] px-2 py-1 text-sm font-semibold">{role}</li>)}</ul>}
     <p className="mb-5 mt-4 text-sm leading-6 text-slate-700">{p.note}</p>
     <a href="#contact" className={`${secondary} mt-auto justify-between`}>{p.cta}<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a>
    </article>)}</div>
    <p className="mt-4 text-sm leading-6 text-slate-700">An inquiry does not book care, reserve staff, or confirm availability.</p>
    <div className="mt-10 grid overflow-hidden rounded-xl border border-[#ded8c8] bg-white md:grid-cols-2 md:items-center">
     <WebsitePhoto src={teamPhoto} alt={teamAlt} className="h-auto w-full"/>
     <div className="p-6 sm:p-9"><p className="text-sm font-bold uppercase tracking-[.15em] text-[#795b16]">For healthcare professionals</p><h3 className="mt-3 font-serif text-3xl font-semibold tracking-tight">Bring your experience to the conversation.</h3><p className="mt-4 text-base leading-7 text-slate-700">Ask about credential review and onboarding for nursing, nursing assistant, or medication technician roles. If you already have an assigned account, sign in to your workspace.</p><a href="#contact" className={`${primary} mt-5`}>Ask about onboarding<AppIcon name="arrow" className="!h-4 !w-4"/></a></div>
    </div>
   </section>
   {(!home||approach)&&<ApproachSection content={approach?.fields}/>}
   <section id="technology" aria-labelledby="marketing-tech-title" className="scroll-mt-6 border-[#BA9236] bg-[#092646] text-white border-[2px]">
    <div className={`${wrap} grid gap-8 py-14 lg:grid-cols-2 lg:items-center lg:gap-14 lg:py-20`}>
     <div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#e6c775]">Technology</p><h2 id="marketing-tech-title" className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-tight lg:text-5xl">Tools to coordinate care and staffing.</h2>
      <ul className="mt-6 divide-y divide-[#426080] border-y border-[#426080]">{technology.map(feature=><li key={feature.title} className="flex gap-4 py-4"><AppIcon name={feature.icon} className="mt-1 !h-5 !w-5 shrink-0 text-[#e6c775]"/><div><h3 className="font-semibold">{feature.title}</h3><p className="mt-1 text-sm leading-6 text-slate-200">{feature.body}</p></div></li>)}</ul>
     </div>
     <figure className="min-w-0"><WebsitePhoto src="/images/website/orellis-technology-concept.webp" alt="Concept artwork of a workforce dashboard on a laptop and a schedule on a phone" className="h-auto w-full rounded-xl border border-[#8093a8]"/><figcaption className="mt-3 text-sm leading-6 text-[#f1dbab]">Illustrative interface concept</figcaption></figure>
    </div>
   </section>
   {(!home||coverage)&&<section id="coverage" className={`${wrap} scroll-mt-6 py-16 lg:py-24`}><div className="grid gap-10 lg:grid-cols-[.85fr_1.15fr] lg:gap-20"><div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#795b16]">{coverage?.fields.eyebrow||'Maryland, together'}</p><h2 className="mt-4 whitespace-pre-wrap font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{coverage?.fields.title||'One state. Every community matters.'}</h2><p className="mt-5 whitespace-pre-wrap text-base leading-8 text-slate-600">{coverage?.fields.body||'From Western Maryland to the Eastern Shore, we welcome inquiries from all 23 counties and Baltimore City.'}</p><p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-600">{coverage?.fields.note||'This is our statewide inquiry area, not a live staffing map. Contact us to confirm service and staff availability in your community.'}</p><a href={coverage?.fields.cta_href||'#contact'} className={`${primary} mt-7`}>{coverage?.fields.cta_label||'Ask about your community'}<AppIcon name="pin"/></a></div>
    <div className="min-w-0 rounded-2xl border border-[#ded8c8] bg-white p-5 sm:p-7"><label className="grid gap-3 text-sm font-semibold">Explore a Maryland region<select value={region} onChange={e=>setRegion(e.target.value)} className="min-h-12 w-full min-w-0 rounded-xl border border-[#c9c1ae] bg-[#faf9f5] p-3 text-base"><option>All Maryland</option>{marylandRegions.map(r=><option key={r}>{r}</option>)}</select></label><p aria-live="polite" className="my-5 text-sm text-slate-600">{counties.length} {region==='All Maryland'?'Maryland jurisdictions':'jurisdictions in this region'}</p><ul className="grid gap-3 sm:grid-cols-2">{counties.map(c=><li key={c} className="flex min-h-11 items-center gap-2 rounded-lg bg-[#f5f3ec] px-3 py-2 text-sm"><AppIcon name="pin" className="!h-4 !w-4 text-[#795b16]"/>{c}{c==='Baltimore City'||c==='Baltimore County'?'':' County'}</li>)}</ul><p className="mt-5 border-t border-[#e4dfd2] pt-4 text-sm leading-7 text-slate-600">{communities.slice(0,5).map(c=>c.city).join(' · ')}{communities.length>5?' · and communities beyond':''}</p></div>
   </div></section>}
   {(!home||workspace)&&<section className="border-y border-[#ded8c8] bg-[#f0ecdf]"><div className={`${wrap} grid items-center gap-8 py-12 lg:grid-cols-[1fr_auto]`}><div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#795b16]">{workspace?.fields.eyebrow||'Already connected?'}</p><h2 className="mt-3 whitespace-pre-wrap font-serif text-2xl font-semibold sm:text-3xl">{workspace?.fields.title||'Your Orellis workspace is here.'}</h2><p className="mt-4 max-w-2xl text-sm leading-7 text-slate-700">Use your assigned account to access the tools and records authorized for your role. No download is needed.</p></div><div className="flex flex-wrap gap-3"><a href={workspace?.fields.cta_href||'/workspace'} className={primary}>{workspace?.fields.cta_label||'Sign in to your workspace'}<AppIcon name="arrow"/></a><a href="/agencies" className={secondary}>Existing agency workspace</a></div></div></section>}
   <section className={`${wrap} py-16 lg:py-24`}><div className="grid gap-10 lg:grid-cols-[.7fr_1.3fr] lg:gap-20"><div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#795b16]">A little clarity</p><h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight">Good questions.<br/>A clear place to start.</h2></div><div className="divide-y divide-[#ded8c8] border-y border-[#ded8c8]">{questions.map(q=><details key={q.q} className="group py-2"><summary className="min-h-14 cursor-pointer rounded-lg py-4 pr-3 font-serif text-base font-semibold leading-7">{q.q}</summary><p className="pb-5 pr-4 text-sm leading-8 text-slate-600">{q.a}</p></details>)}</div></div></section>
   <section id="contact" className={`${wrap} scroll-mt-6 pb-16 lg:pb-24`}><div className="grid gap-8 rounded-3xl border border-[#d5c8a5] bg-[#eee8d9] p-6 sm:p-10 lg:grid-cols-2 lg:gap-16"><div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#795b16]">Let’s take the next step</p><h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">A real conversation.<br/>A more connected tomorrow.</h2><p className="mt-5 text-base leading-8 text-slate-700">Tell our team what you’re looking for. We’ll start with the basics and discuss the right way forward.</p><p className="mt-4 text-sm leading-7 text-slate-700">General inquiries only. Please don’t include patient names, diagnoses, medical records, or other sensitive details in ordinary email. For emergencies, call 911.</p></div>
    <div className="min-w-0 rounded-2xl bg-white p-5 sm:p-7">{inquiry&&<div className="mb-6 rounded-xl border border-[#d5c8a5] bg-[#faf9f5] p-4"><h3 className="font-serif text-lg font-semibold">{inquiry.title}</h3><p className="mt-2 text-sm leading-7 text-slate-700">{inquiry.body}</p></div>}<h3 className="font-serif text-xl font-semibold">{item?.title||'Contact Orellis Group LLC'}</h3>{item?.body&&<p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">{item.body}</p>}
     {state==='loading'&&<p role="status" className="mt-4 text-sm leading-7 text-slate-600">Loading agency-published contact details…</p>}
     {state==='unavailable'&&<p role="status" className="mt-4 text-sm leading-7 text-amber-950">Agency contact information is temporarily unavailable. Try refreshing below. If you already receive services, use the contact details in your agreement.</p>}
     {state==='ready'&&!phone&&!email&&<p className="mt-4 text-sm leading-7 text-slate-600">Public contact details have not been published yet. Existing clients and partners should use their agency agreement for assistance.</p>}
     <div className="mt-5 grid gap-3">{phone&&<a href={`tel:${phone}`} className={`${primary} min-w-0 justify-start break-all`}><AppIcon name="phone"/>{item?.phone}</a>}{email&&<a href={`mailto:${encodeURIComponent(email)}`} className={`${secondary} min-w-0 justify-start`}><AppIcon name="mail"/><span className="min-w-0 break-all">{email}</span></a>}</div>
     <button type="button" disabled={refreshing} onClick={()=>void refresh()} className="mt-4 min-h-11 rounded-lg text-sm font-semibold underline decoration-[#a98735] underline-offset-4 disabled:cursor-wait">{refreshing?'Checking agency details…':'Refresh agency contact details'}</button>{updatedAt&&state==='ready'&&<p className="mt-2 text-sm leading-6 text-slate-600">Public details checked at {new Date(updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.</p>}<WebsiteInquiryForm/>
    </div>
   </div></section>
  </main>
  <WebsiteFooter/>
 </div>;
}
