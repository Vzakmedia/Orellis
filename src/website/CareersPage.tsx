import { AppIcon } from '../AppIcon';
import { staffingNotice } from './about-content';
import { heroGutters, innerHeroCopy, innerHeroMedia, innerHeroStage, innerHeroWidePhoto, WebsitePhoto } from './HomepageHero';
import { WebsiteHeader, WebsiteFooter } from './WebsiteChrome';
import { useMarketingMetadata } from './useMarketingMetadata';
import './homepage.css';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const eyebrow='text-sm font-bold uppercase tracking-[.15em] text-[#795b16]';
const heading='font-serif text-3xl font-semibold leading-tight tracking-[-.035em] sm:text-4xl lg:text-5xl';
const inquiryHref='/website?inquiry=careers#contact';
const careersPhoto='/images/website/orellis-careers-team.webp';
const opportunities=[
 {icon:'shield',title:'Nursing',body:'Tell us about your nursing license, clinical experience, and the units or settings where you’d like to work.',roles:[['RN','Registered Nurse'],['LPN','Licensed Practical Nurse']]},
 {icon:'heart',title:'Nursing assistance & medication support',body:'Share your certifications and the care settings you know. Specific duties depend on the role, setting, and authorized scope.',roles:[['CNA','Certified Nursing Assistant'],['GNA','Geriatric Nursing Assistant'],['CMT','Certified Medication Technician']]},
];
const steps=[
 {title:'Introduce yourself',body:'Share your role, work experience, preferred Maryland locations, and typical availability.'},
 {title:'Talk with recruitment',body:'If there’s a potential fit, our team can discuss the setting, schedule, and role requirements with you.'},
 {title:'Review credentials',body:'Orellis will explain what needs to be verified and how to send any documents securely if you move forward.'},
 {title:'Complete onboarding',body:'If selected, follow the onboarding instructions for your role. Orellis will confirm any assignment separately.'},
];
const questions=[
 {question:'Does the page list current openings?',answer:'No. The roles above are categories you can ask about, not a list of active vacancies. Opportunities depend on review, authorized scope, and availability.'},
 {question:'Should I send my résumé or license with the inquiry?',answer:'Not through the public form. Describe your experience and credentials briefly. Please don’t include license numbers, identity documents, or patient information. Orellis will explain the next steps if documents are needed.'},
 {question:'Where do I sign in if I already have an account?',answer:'Use the Sign in link in the website header to open your assigned Orellis workspace. A careers inquiry does not create an account.'},
];

function CareersInquiryLink(){
 return <a href={inquiryHref} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-[#e7c46a] px-5 py-3 text-sm font-bold text-[#092646] hover:bg-[#f3d88c] focus-visible:outline-[#f3d88c]!">Start a careers inquiry<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a>;
}

export function CareersPage(){
 useMarketingMetadata('Healthcare Careers in Maryland | Orellis Group LLC','Explore Maryland healthcare staffing opportunities for RNs, LPNs, CNAs, GNAs, and CMTs. See what to expect from recruitment, credential review, and onboarding.','/website/careers');
 return <div className="orellis-website orellis-website-home min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="careers"/>
  <main id="website-main" tabIndex={-1}>
   <section aria-labelledby="career-hero-title" className="border-b border-[#ba9236] bg-[#081e36] text-[#fcfaf5]">
    <div className={innerHeroStage}>
     <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden min-[1120px]:block">
      <div className="absolute inset-0 bg-[url('/images/website/orellis-careers-hallway.webp')] bg-cover bg-right-top blur-[5px]"/>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,#071d36_0%,#071d36f7_27%,#0a2846c9_38%,#0a284654_46%,transparent_60%)]"/>
     </div>
     <svg aria-hidden="true" focusable="false" className="pointer-events-none absolute bottom-[4%] left-0 hidden h-[8%] w-[40%] min-[1120px]:block" viewBox="0 0 672 94" preserveAspectRatio="none">
      <defs><linearGradient id="career-hero-gold"><stop stopColor="#b68234"/><stop offset=".45" stopColor="#f8d97d"/><stop offset=".8" stopColor="#dfb35c"/><stop offset="1" stopColor="#dfb35c" stopOpacity="0"/></linearGradient></defs>
      <path d="M-4 20C186-24 396 10 676 90" fill="none" stroke="url(#career-hero-gold)" strokeWidth="4" vectorEffect="non-scaling-stroke"/>
     </svg>
     <div className={`${heroGutters} relative z-20`}><div className={`${innerHeroCopy} min-[1120px]:max-w-[min(37%,28rem)]`}>
      <p className="text-sm font-bold uppercase tracking-[.25em] text-[#efbd62]">Careers at Orellis</p>
      <h1 id="career-hero-title" className="mt-5 font-serif text-[clamp(2rem,8.75vw,2.625rem)] font-semibold leading-[1.08] tracking-[-.045em] sm:text-[clamp(2.3rem,4.35vw,4.55rem)] sm:leading-[1.03]">Build your <span className="block italic text-[#efbd62]">next chapter</span> in healthcare.</h1>
      <p className="mt-5 max-w-[33ch] text-lg font-medium leading-snug sm:text-xl md:text-[1.375rem]">Your skills. Your purpose. A future built around the care you give.</p>
      <p className="mt-4 max-w-[45ch] text-base leading-6 text-slate-100">Tell us about your experience, the settings where you’d like to work, and the schedule you’re looking for. We’ll explain what to expect from recruitment and credential review.</p>
      <ul aria-label="Staffing categories" className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-sm font-semibold">{opportunities.flatMap(({roles})=>roles).map(([code,label])=><li key={code} className="flex items-center gap-2 not-first:before:size-1.5 not-first:before:rounded-full not-first:before:bg-[#efbd62]"><abbr title={label} className="no-underline">{code}</abbr></li>)}</ul>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2"><CareersInquiryLink/><a href="#career-opportunities" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold underline decoration-[#efbd62] underline-offset-4 focus-visible:outline-[#f3d88c]!">Explore staffing roles</a></div>
     </div></div>
     <figure className={`${innerHeroMedia} pointer-events-none z-10`}>
      <div className="absolute inset-0">
       <div aria-hidden="true" className={`${innerHeroWidePhoto} bg-[url('/images/website/orellis-careers-hallway.webp')] bg-cover bg-right-top blur-[5px] min-[1120px]:hidden`}/>
       <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(120deg,#081e36_0%,#081e3699_23%,transparent_60%)] min-[1120px]:hidden"/>
       <WebsitePhoto src={careersPhoto} alt="Illustrative portrait of three healthcare professionals wearing blue scrubs in a bright hallway" priority className={`${innerHeroWidePhoto} rounded-none`}/>
       <svg aria-hidden="true" focusable="false" className="pointer-events-none absolute inset-x-0 bottom-0 h-[10%] w-full min-[1120px]:hidden" viewBox="0 0 600 42" preserveAspectRatio="none"><path d="M-2 5C158-13 386 39 602 28" fill="none" stroke="#efbd62" strokeWidth="2" vectorEffect="non-scaling-stroke"/></svg>
      </div>
     </figure>
    </div>
   </section>
   <section id="career-opportunities" tabIndex={-1} aria-labelledby="career-opportunities-title" className={`${wrap} scroll-mt-28 py-14 lg:py-20`}>
    <p className={eyebrow}>Professional opportunities</p><h2 id="career-opportunities-title" className={`${heading} mt-3`}>Roles you can ask about</h2><p className="mt-4 max-w-[63ch] text-base leading-7 text-slate-700">These are staffing categories, not current job postings. Tell us which role fits your experience so we can discuss whether there may be a match.</p>
    <div className="mt-7 grid gap-4 md:grid-cols-2">{opportunities.map(item=><article key={item.title} className="rounded-2xl border border-[#ded8c8] bg-white p-5 sm:p-7">
     <div className="flex items-center gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#f0ecdf] text-[#795b16]"><AppIcon name={item.icon}/></span><h3 className="font-serif text-xl font-semibold leading-tight sm:text-2xl">{item.title}</h3></div>
     <p className="mt-3 text-base leading-7 text-slate-700">{item.body}</p>
     <ul className="mt-4 divide-y divide-[#e8e2d6]">{item.roles.map(([code,label])=><li key={code} className="flex items-center gap-3 py-2 text-sm font-semibold leading-6"><span className="min-w-12 rounded-md bg-[#092646] px-2 py-0.5 text-center text-[#efd38d]">{code}</span>{label}</li>)}</ul>
    </article>)}</div>
    <p className="mt-5 text-sm leading-6 text-slate-700">{staffingNotice}</p>
   </section>
   <section id="recruitment" tabIndex={-1} aria-labelledby="recruitment-title" className="scroll-mt-28 border-y border-[#ded8c8] bg-[#f0ecdf]">
    <div className={`${wrap} grid gap-8 py-14 lg:grid-cols-[.8fr_1.2fr] lg:gap-14 lg:py-20`}>
     <div><p className={eyebrow}>The recruitment experience</p><h2 id="recruitment-title" className={`${heading} mt-3 max-w-[17ch]`}>What happens after you reach out</h2><p className="mt-4 max-w-md text-base leading-7 text-slate-700">An inquiry starts a conversation. It does not guarantee an interview, employment, or placement.</p></div>
     <ol className="space-y-4">{steps.map((step,index)=><li key={step.title} className="flex items-start gap-4 rounded-xl border border-[#ded8c8] bg-[#fcfaf5] p-4 sm:p-5"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#e8d8ac] text-sm font-bold text-[#092646]">0{index+1}</span><div><h3 className="font-serif text-xl font-semibold">{step.title}</h3><p className="mt-1 text-base leading-7 text-slate-700">{step.body}</p></div></li>)}</ol>
    </div>
   </section>
   <div className={`${wrap} py-14 lg:py-20`}>
    <section aria-labelledby="careers-faq" className="grid gap-6 lg:grid-cols-[.8fr_1.2fr] lg:gap-14">
     <div><p className={eyebrow}>Before you reach out</p><h2 id="careers-faq" className={`${heading} mt-3`}>Common questions</h2></div>
     <div className="divide-y divide-[#ded8c8] border-y border-[#ded8c8]">{questions.map(q=><details key={q.question} className="group"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 text-base font-semibold leading-6 [&::-webkit-details-marker]:hidden">{q.question}<span aria-hidden="true" className="shrink-0 text-xl text-[#795b16] group-open:hidden">+</span><span aria-hidden="true" className="hidden shrink-0 text-xl text-[#795b16] group-open:inline">−</span></summary><p className="pb-4 text-base leading-7 text-slate-700">{q.answer}</p></details>)}</div>
    </section>
    <section aria-labelledby="careers-inquiry-title" className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-[#092646] p-5 text-white sm:p-8 lg:p-10"><div><h2 id="careers-inquiry-title" className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">Tell us what you’re looking for.</h2><p className="mt-2 max-w-lg text-base leading-7 text-slate-200">Start with your role, preferred setting, and availability. No documents are needed for this first step.</p></div><CareersInquiryLink/></section>
   </div>
  </main>
  <WebsiteFooter page="careers"/>
 </div>;
}
