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
   <div className="border-b border-[#ded8c8] bg-[#efe9dc]">
    <div className={`${wrap} grid items-center gap-8 py-10 sm:py-14 lg:grid-cols-[.92fr_1.08fr] lg:gap-12 lg:py-16`}>
     <div>
      <p className={`${eyebrow} flex items-center gap-3`}><span aria-hidden="true" className="h-px w-7 shrink-0 bg-[#ba9236]"/>Home care for Maryland families</p>
      <h1 className="mt-4 max-w-[14ch] font-serif text-[clamp(2.45rem,5.25vw,4.7rem)] font-semibold leading-[1.04] tracking-[-.05em]">Support for everyday life at home.</h1>
      <p className="mt-5 max-w-[45ch] text-base leading-7 text-slate-700 sm:text-lg">When familiar routines get harder, it can be difficult to know where to start. Tell us what would make the day easier for you or someone you love.</p>
      <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2"><AssessmentLink/><a href="#home-care-services" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold underline decoration-[#a6802e] underline-offset-4">Explore care options</a></div>
     </div>
     <figure className="min-w-0">
      <div className="aspect-[16/11] overflow-hidden rounded-t-[2rem] rounded-b-xl border border-[#c7ae74] bg-[#ded8c8]"><WebsitePhoto src="/images/website/care-at-home.webp" alt="A caregiver and an older woman smiling together on a sofa at home" priority className="h-full w-full object-cover object-[78%_center]"/></div>
      <figcaption className="mt-2 text-sm leading-6 text-slate-700">Illustrative image; not Orellis staff or clients.</figcaption>
     </figure>
    </div>
   </div>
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
