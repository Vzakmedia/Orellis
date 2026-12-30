import { AppIcon } from '../AppIcon';
import { homeCareNotice } from './about-content';
import { WebsitePhoto } from './HomepageHero';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import { useMarketingMetadata } from './useMarketingMetadata';
import './homepage.css';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const eyebrow='text-sm font-bold uppercase tracking-[.15em] text-[#70531c]';
const heading='font-serif text-3xl font-semibold leading-tight tracking-[-.035em] sm:text-4xl lg:text-5xl';
const inquiryHref='/website?inquiry=home-care#contact';
const heroPhoto='/images/website/orellis-home-care-hero.webp';
const heroServices=['Personal care','Companionship','Family support'];
const services=[
 {icon:'heart',title:'Companionship',body:'Ask about visits that make room for conversation, shared activities, and the routines your loved one enjoys.'},
 {icon:'Home',title:'Daily living support',body:'Talk with us about where an extra hand could help, such as mealtime routines or getting ready for the day.'},
 {icon:'user',title:'Personal care',body:'If your loved one needs help with personal routines, ask what support can be considered through an assessment and within authorized scope.'},
];
const steps=[
 {title:'Tell us a little about your situation',body:'Share your Maryland location, the kind of support you’re looking for, and the best way to reach you. You don’t need to know exactly what to ask for.'},
 {title:'Talk through an assessment',body:'We’ll explain what an assessment involves, discuss everyday needs and preferences, and review whether support is within scope and available.'},
 {title:'Decide on next steps together',body:'If support is available, discuss services, scheduling, and cost before deciding whether to move forward. Care is not scheduled until confirmed directly.'},
];
const questions=[
 {question:'Can I inquire for someone I care about?',answer:'Yes. You can start a conversation for yourself or a loved one. Orellis can explain how the person receiving care and their authorized representatives can be involved.'},
 {question:'Where in Maryland can I ask about home care?',answer:'Families can inquire from any Maryland county or Baltimore City. Availability depends on the location, requested support, and scheduling. Orellis must confirm availability directly.'},
 {question:'What should I include in the inquiry?',answer:'Your general location, preferred contact method, and a brief description of the day-to-day support you’re exploring are a useful start. Please don’t submit diagnoses, medical records, or other sensitive information.'},
];

function AssessmentLink({onDark=false}:{onDark?:boolean}){
 return <a href={inquiryHref} className={`inline-flex min-h-12 items-center justify-center gap-3 rounded-xl px-5 py-3 text-sm font-bold ${onDark?'bg-[#e7c46a] text-[#092646] hover:bg-[#f3d88c] focus-visible:outline-[#f3d88c]!':'bg-[#092646] text-white hover:bg-[#173b65]'}`}>Ask about a home care assessment<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a>;
}

export function HomeCarePage(){
 useMarketingMetadata('Home Care for Maryland Families | Orellis Group LLC','Explore companionship, daily living support, and personal care inquiries in Maryland. Learn what families can expect from a home care assessment.','/website/home-care');
 return <div className="orellis-website orellis-website-home min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="home-care"/>
  <main id="website-main" tabIndex={-1}>
   <section aria-labelledby="home-care-hero-title" className="border-b border-[#ba9236] bg-[#0b1e35] text-[#fcfaf5]">
    <div className="relative isolate mx-auto max-w-[1920px] lg:flex lg:min-h-[min(56.28vw,1080px)] lg:items-center">
     <div className="relative z-10 px-5 pb-7 pt-10 sm:px-8 sm:pt-12 lg:w-[42%] lg:pl-[3.85%] lg:pr-0 lg:pt-10 lg:pb-[max(5.5rem,8%)]">
      <p className="text-sm font-bold uppercase tracking-[.3em] text-[#efbd62] lg:text-[clamp(1rem,1.75vw,1.875rem)]">Home Care</p>
      <h1 id="home-care-hero-title" className="mt-5 font-serif text-[clamp(2.375rem,7.4vw,4.5rem)] font-semibold leading-[1.04] tracking-[-.05em] lg:text-[clamp(3rem,5.25vw,6rem)]">Care that feels <span className="block italic text-[#efbd62]">like home.</span></h1>
      <p className="mt-5 max-w-[29ch] text-lg leading-snug sm:text-xl lg:text-[clamp(1.125rem,2vw,2.125rem)]">Compassion, dignity and personal attention, centered around the people who matter most.</p>
      <ul aria-label="Home care topics" className="mt-6 flex flex-wrap gap-x-3 gap-y-2 text-sm font-semibold lg:text-base">{heroServices.map(topic=><li key={topic} className="flex items-center gap-2 not-first:before:size-1.5 not-first:before:rounded-full not-first:before:bg-[#efbd62]">{topic}</li>)}</ul>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2"><AssessmentLink onDark/><a href="#home-care-services" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold underline decoration-[#efbd62] underline-offset-4 focus-visible:outline-[#f3d88c]!">Explore care options</a></div>
     </div>
     <figure className="relative min-w-0 lg:absolute lg:inset-0">
      <div className="relative aspect-[1.02] overflow-hidden lg:absolute lg:inset-0 lg:aspect-auto">
       <WebsitePhoto src={heroPhoto} alt="Illustrative image of a caregiver holding an older woman’s hand as they smile together on a sofa" priority className="h-full w-full object-cover object-right-top"/>
       <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,#0b1e35,transparent_12%)] lg:bg-[linear-gradient(90deg,#0b1e35_0%,#0b1e35cc_31%,#0b1e3533_40%,transparent_47%)] lg:[mask-image:linear-gradient(#000_78%,transparent_86%)]"/>
      </div>
      <figcaption className="px-5 pb-3 pt-2 text-sm text-slate-200 sm:px-8 lg:absolute lg:bottom-4 lg:left-[3.85%] lg:px-0">Illustrative image; not Orellis staff or clients.</figcaption>
     </figure>
    </div>
   </section>
   <section id="home-care-services" tabIndex={-1} aria-labelledby="home-care-services-title" className={`${wrap} scroll-mt-28 py-14 lg:py-20`}>
    <p className={eyebrow}>Home care services</p><h2 id="home-care-services-title" className={`${heading} mt-3`}>What you can ask about</h2><p className="mt-4 max-w-[62ch] text-base leading-7 text-slate-700">Support starts with the person’s preferences and daily routines. These are topics to discuss with Orellis, not services booked through this page.</p>
    <div className="mt-7 grid gap-4 md:grid-cols-3">{services.map(service=><article key={service.title} className="rounded-2xl border border-[#ded8c8] bg-white p-5 sm:p-6"><span className="grid size-11 place-items-center rounded-xl bg-[#eeeadd] text-[#70531c]"><AppIcon name={service.icon}/></span><h3 className="mt-4 font-serif text-xl font-semibold sm:text-2xl">{service.title}</h3><p className="mt-2 text-base leading-7 text-slate-700">{service.body}</p></article>)}</div>
    <p className="mt-5 flex items-start gap-2 text-sm leading-6 text-slate-700"><AppIcon name="shield" className="mt-1 !h-4 !w-4 shrink-0 text-[#70531c]"/>{homeCareNotice}</p>
   </section>
   <section id="family-experience" tabIndex={-1} aria-labelledby="family-experience-title" className="scroll-mt-28 border-y border-[#cbd4c6] bg-[#e8ede4]">
    <div className={`${wrap} grid gap-8 py-14 lg:grid-cols-[.9fr_1.1fr] lg:gap-14 lg:py-20`}>
     <div><p className={eyebrow}>The family experience</p><h2 id="family-experience-title" className={`${heading} mt-3 max-w-[17ch]`}>Start with a conversation.</h2><p className="mt-4 max-w-md text-base leading-7 text-slate-700">We’ll ask what matters to the person receiving care, which routines they want to keep, and how they’d like family members to be involved.</p></div>
     <ol className="divide-y divide-[#bdcbbb] border-y border-[#bdcbbb]">{steps.map((step,index)=><li key={step.title} className="flex items-start gap-4 py-5"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-[#f8faf5] text-sm font-bold text-[#365244]">0{index+1}</span><div><h3 className="font-serif text-xl font-semibold">{step.title}</h3><p className="mt-1 text-base leading-7 text-slate-700">{step.body}</p></div></li>)}</ol>
    </div>
   </section>
   <div className={`${wrap} py-14 lg:py-20`}>
    <section aria-labelledby="home-care-faq" className="grid gap-6 lg:grid-cols-[.9fr_1.1fr] lg:gap-14">
     <div><p className={eyebrow}>Before you contact us</p><h2 id="home-care-faq" className={`${heading} mt-3`}>Questions families ask</h2></div>
     <div className="divide-y divide-[#ded8c8] border-y border-[#ded8c8]">{questions.map(q=><details key={q.question} className="group"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 text-base font-semibold leading-6 [&::-webkit-details-marker]:hidden">{q.question}<span aria-hidden="true" className="shrink-0 text-xl text-[#70531c] group-open:hidden">+</span><span aria-hidden="true" className="hidden shrink-0 text-xl text-[#70531c] group-open:inline">−</span></summary><p className="pb-4 text-base leading-7 text-slate-700">{q.answer}</p></details>)}</div>
    </section>
    <section aria-labelledby="home-care-inquiry-title" className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-[#092646] p-5 text-white sm:p-8 lg:p-10">
     <div><h2 id="home-care-inquiry-title" className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">Not sure what kind of help you need?</h2><p className="mt-2 max-w-lg text-base leading-7 text-slate-200">Tell us a little about what has changed at home. An inquiry does not schedule an assessment or confirm care. For a medical emergency, call 911.</p></div>
     <AssessmentLink onDark/>
    </section>
   </div>
  </main>
  <WebsiteFooter page="home-care"/>
 </div>;
}
