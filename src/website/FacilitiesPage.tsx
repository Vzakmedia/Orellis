import { AppIcon } from '../AppIcon';
import { staffingNotice } from './about-content';
import { WebsitePhoto } from './HomepageHero';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import { useMarketingMetadata } from './useMarketingMetadata';
import './homepage.css';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const eyebrow='text-sm font-bold uppercase tracking-[.15em] text-[#795b16]';
const heading='font-serif text-3xl font-semibold leading-tight tracking-[-.035em] sm:text-4xl lg:text-5xl';
const inquiryHref='/website?inquiry=facility-staffing#contact';
const heroPhoto='/images/website/orellis-facility-partnerships.webp';
const facilitySettings=['Skilled nursing','Rehabilitation','Healthcare facilities'];
const sections=[['partnerships','Facility partnerships'],['staffing-categories','Staffing categories'],['staffing-request','Request journey']];
const partnerships=[
 {icon:'calendar',title:'One shift or several',body:'Talk through a specific opening or a block of shifts. Share the unit, dates, shift times, and any requirements that affect coverage.'},
 {icon:'Credentials',title:'A recurring staffing need',body:'If your facility regularly needs coverage, we can discuss how you submit requests, who handles credential review, and how scheduling decisions are communicated.'},
];
const roles=[
 {code:'RN',title:'Registered Nurse',body:'Registered nursing coverage aligned with the unit’s requirements.'},
 {code:'LPN',title:'Licensed Practical Nurse',body:'Practical nursing coverage based on the setting and applicable scope.'},
 {code:'CNA',title:'Certified Nursing Assistant',body:'Support with daily care and other assigned tasks within the role’s scope.'},
 {code:'GNA',title:'Geriatric Nursing Assistant',body:'Direct care support in geriatric settings, including long-term care.'},
 {code:'CMT',title:'Certified Medication Technician',body:'Medication-related support where permitted by the setting and applicable rules.'},
];
const steps=[
 {title:'Tell us what you need',body:'Share your facility location, requested roles, shift dates and times, and the best contact for follow-up.'},
 {title:'We review the request',body:'Orellis checks whether the request is within scope and discusses any unit-specific or credential requirements with you.'},
 {title:'Discuss coverage options',body:'If coverage may be available, we’ll go over timing, expectations, and any details we still need.'},
 {title:'Confirm directly with Orellis',body:'Treat coverage as unconfirmed until Orellis and your facility have confirmed the assignment and schedule directly.'},
];

function RequestLink(){
 return <a href={inquiryHref} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-[#e7c46a] px-5 py-3 text-sm font-bold text-[#092646] hover:bg-[#f3d88c] focus-visible:outline-[#f3d88c]!">Start a staffing inquiry<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a>;
}

export function FacilitiesPage(){
 useMarketingMetadata('Healthcare Staffing for Maryland Facilities | Orellis Group LLC','Explore facility partnerships, intended RN, LPN, CNA, GNA and CMT staffing categories, and how to request coverage from Orellis Group LLC.','/website/facilities');
 return <div className="orellis-website orellis-website-home min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="facilities"/>
  <main id="website-main" tabIndex={-1}>
   <section aria-labelledby="facility-hero-title" className="border-b border-[#ba9236] bg-[#081e36] text-[#fcfaf5]">
    <div className="relative isolate mx-auto max-w-[1920px] overflow-hidden lg:flex lg:min-h-[min(56.28vw,1080px)] lg:items-center">
     <div className="relative z-[1] px-5 pb-7 pt-10 sm:px-8 sm:pt-12 lg:w-[47%] lg:py-14 lg:pl-[3.65%]">
      <p className="text-sm font-bold uppercase tracking-[.25em] text-[#efbd62] lg:text-[clamp(1rem,1.65vw,1.75rem)]">Facility partnerships</p>
      <h1 id="facility-hero-title" className="mt-5 font-serif text-[clamp(2.45rem,7.4vw,4.5rem)] font-semibold leading-[1.03] tracking-[-.05em] lg:mt-[2.55vw] lg:text-[clamp(3rem,5.75vw,6.3rem)]">Confidence in <span className="block italic text-[#efbd62]">every shift.</span></h1>
      <p className="mt-5 max-w-[28ch] text-lg leading-snug sm:text-xl lg:mt-[2.5vw] lg:text-[clamp(1.125rem,2.14vw,2.3rem)]">A people-first approach to healthcare staffing, built around the needs of your facility.</p>
      <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold leading-snug lg:mt-[2.3vw] lg:text-[clamp(.875rem,1.4vw,1.5rem)]">{facilitySettings.map(setting=><li key={setting} className="flex items-center gap-2 before:size-1.5 before:shrink-0 before:rounded-full before:bg-[#efbd62]">{setting}</li>)}</ul>
      <div className="mt-6"><RequestLink/></div>
     </div>
     <figure className="relative min-w-0 lg:absolute lg:inset-0">
      <div className="relative aspect-[16/11] lg:absolute lg:inset-0 lg:aspect-auto">
       <WebsitePhoto src={heroPhoto} alt="Illustrative scene of a facility administrator and two healthcare professionals reviewing a tablet" priority className="h-full w-full object-cover object-[right_top]"/>
       <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#081e36,transparent_22%)] lg:bg-[linear-gradient(90deg,#081e36_0%,#081e36fa_23%,#081e36eb_34%,#081e36a8_42%,#081e362e_51%,transparent_61%)]"/>
       <svg aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-x-0 bottom-0 h-[28%] w-full" viewBox="0 0 1672 264" preserveAspectRatio="none">
        <defs><linearGradient id="facility-hero-gold"><stop stopColor="#b28138"/><stop offset=".24" stopColor="#fff0a6"/><stop offset=".57" stopColor="#c7923e"/><stop offset="1" stopColor="#fff1a7"/></linearGradient></defs>
        <path d="M690 268C873 221 1056 227 1220 181C1406 131 1492 69 1672 1" fill="none" stroke="url(#facility-hero-gold)" strokeWidth="4" vectorEffect="non-scaling-stroke"/>
       </svg>
      </div>
      <figcaption className="relative z-[1] px-5 pb-3 pt-2 text-sm text-slate-200 sm:px-8 lg:absolute lg:bottom-0 lg:left-[3.65%] lg:px-0">Illustrative image; not Orellis staff.</figcaption>
     </figure>
    </div>
   </section>
   <nav aria-label="Healthcare staffing page" className="border-b border-[#ded8c8] bg-[#f0ecdf]">
    <ul className={`${wrap} flex flex-wrap gap-x-5 gap-y-1 py-2 sm:gap-x-8`}>{sections.map(([id,label])=><li key={id}><a href={`#${id}`} className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold underline decoration-[#a6802e] underline-offset-4">{label}<AppIcon name="arrow" className="!h-4 !w-4"/></a></li>)}</ul>
   </nav>
   <section id="partnerships" tabIndex={-1} aria-labelledby="partnership-title" className={`${wrap} grid scroll-mt-28 gap-8 py-14 lg:grid-cols-[.85fr_1.15fr] lg:gap-12 lg:py-20`}>
    <div><p className={eyebrow}>Facility partnerships</p><h2 id="partnership-title" className={`${heading} mt-3`}>Coverage that starts with your needs.</h2><p className="mt-4 max-w-prose text-base leading-7 text-slate-700">Whether you manage a hospital unit, a rehabilitation facility, or a long-term care setting, start by telling us how your team schedules and where you need help.</p></div>
    <ul className="grid gap-4 sm:grid-cols-2">{partnerships.map(p=><li key={p.title} className="rounded-2xl border border-[#ded8c8] bg-white p-5 sm:p-6"><span className="inline-flex size-10 items-center justify-center rounded-lg bg-[#f0ecdf] text-[#795b16]"><AppIcon name={p.icon}/></span><h3 className="mt-4 font-serif text-xl font-semibold">{p.title}</h3><p className="mt-2 text-base leading-7 text-slate-700">{p.body}</p></li>)}</ul>
   </section>
   <section id="staffing-categories" tabIndex={-1} aria-labelledby="staffing-categories-title" className="scroll-mt-28 border-y border-[#ded8c8] bg-[#f0ecdf]">
    <div className={`${wrap} py-14 lg:py-20`}>
     <p className={eyebrow}>Staffing categories</p><h2 id="staffing-categories-title" className={`${heading} mt-3`}>Find the right role for the shift.</h2>
     <p className="mt-4 max-w-[60ch] text-base leading-7 text-slate-700">These are the intended categories for facility inquiries. Orellis reviews the setting, duties, and credential requirements before discussing any assignment.</p>
     <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{roles.map(role=><li key={role.code} className="rounded-xl border border-[#ded8c8] bg-[#fcfaf5] p-4"><span className="inline-block rounded-md bg-[#092646] px-2.5 py-1 text-sm font-bold text-[#efd38d]">{role.code}</span><h3 className="mt-3 text-base font-bold leading-6">{role.title}</h3><p className="mt-2 text-sm leading-6 text-slate-700">{role.body}</p></li>)}</ul>
     <p className="mt-5 flex items-start gap-2 text-sm leading-6 text-slate-700"><AppIcon name="shield" className="mt-1 !h-4 !w-4 shrink-0 text-[#795b16]"/>{staffingNotice}</p>
    </div>
   </section>
   <section id="staffing-request" tabIndex={-1} aria-labelledby="staffing-request-title" className={`${wrap} scroll-mt-28 py-14 lg:py-20`}>
    <p className={eyebrow}>Staffing request journey</p><h2 id="staffing-request-title" className={`${heading} mt-3`}>What happens after you reach out</h2>
    <ol className="mt-8 grid gap-x-6 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">{steps.map((step,index)=><li key={step.title} className="border-t border-[#ba9236] pt-4"><p className="text-sm font-bold tracking-widest text-[#795b16]">STEP 0{index+1}</p><h3 className="mt-2 font-serif text-xl font-semibold">{step.title}</h3><p className="mt-2 text-base leading-7 text-slate-700">{step.body}</p></li>)}</ol>
    <div className="mt-10 grid gap-7 rounded-2xl bg-[#092646] p-5 text-white sm:p-8 lg:grid-cols-[1fr_.85fr] lg:p-10">
     <div><h3 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">Ready to discuss coverage?</h3><p className="mt-3 max-w-md text-base leading-7 text-slate-200">Use the existing facility staffing inquiry form. Sending it does not reserve staff or confirm a shift.</p><div className="mt-5"><RequestLink/></div></div>
     <div className="rounded-xl border border-[#45617e] bg-[#102d4d] p-4 sm:p-5"><p className="text-sm font-bold uppercase tracking-[.1em] text-[#efd38d]">Before you send</p><p className="mt-2 text-sm leading-6 text-slate-100">Have your facility name, location, unit, requested roles, shift dates and times, and contact details ready. Don’t include patient names, medical records, or other protected health information.</p></div>
    </div>
   </section>
  </main>
  <WebsiteFooter page="facilities"/>
 </div>;
}
