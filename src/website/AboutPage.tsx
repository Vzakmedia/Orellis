import { AppIcon } from '../AppIcon';
import { WebsitePhoto } from './HomepageHero';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import { aboutDivisions, aboutStandards, aboutValues } from './about-content';
import { AboutAnimatedSection } from './AboutAnimatedSection';
import { cmsSection } from '../content-cms';
import { usePublicCms } from './usePublicCms';
import { useMarketingMetadata } from './useMarketingMetadata';
import './homepage.css';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const eyebrow='text-sm font-semibold uppercase tracking-[.14em] text-[#795b16]';
const action='inline-flex min-h-12 items-center justify-center gap-3 rounded-xl px-5 py-3 text-center text-sm font-bold focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
const aboutTeamPhoto='/images/website/orellis-about-team.webp';
const desktopArc='M664 -10C644 87 630 164 596 277C527 457 531 625 663 758C809 909 1037 931 1235 911C1404 897 1551 871 1674 840';
const mobileArc='M-2 55C229 112 617 114 1002 31';

function AboutPhotoEdge({desktop=false}:{desktop?:boolean}){
 const curve=desktop?desktopArc:mobileArc;
 const id=desktop?'about-desktop-gold':'about-mobile-gold';
 return <svg aria-hidden="true" focusable="false" className={desktop?'pointer-events-none absolute inset-0 hidden h-full w-full lg:block':'pointer-events-none absolute inset-x-0 bottom-0 h-[15%] min-h-8 w-full lg:hidden'} viewBox={desktop?'0 0 1672 941':'0 0 1000 120'} preserveAspectRatio="none">
  <defs><linearGradient id={id} x1="0" x2={desktop?'.19':'1'} y1="0" y2={desktop?'.65':'0'}><stop stopColor="#efb64c" stopOpacity={desktop?'0':'1'}/><stop offset={desktop?'.3':'1'} stopColor="#efb64c"/></linearGradient></defs>
  <path d={`${curve}${desktop?'V942H-2V-10Z':'V121H-2Z'}`} fill="#06203b"/>
  <path d={curve} fill="none" stroke={`url(#${id})`} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
  <path d={curve} className="about-background-trace about-hero-trace" pathLength="1" strokeDasharray=".08 .92" fill="none" stroke="#fff4c4" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
 </svg>;
}

export function AboutPage(){
 const cms=usePublicCms(),about=cms.documents['website.about'];
 const hero=about&&cmsSection(about,'hero'),story=about&&cmsSection(about,'story'),finalCta=about&&cmsSection(about,'final_cta');
 useMarketingMetadata('About Orellis Group LLC | Maryland Staffing & Home Care','Meet Orellis Group LLC and learn about its separate Maryland healthcare staffing and home care divisions, licensing requirements, and web workspace.','/website/about');
 return <div className="orellis-website oww-about min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="about"/>
  <main id="website-main">
   <AboutAnimatedSection variant="hero">
    <div className="relative z-[2] px-5 pb-8 pt-12 sm:px-8 sm:pt-16 lg:flex lg:min-h-[max(35rem,56.28vw)] lg:items-center lg:px-[3.65vw] lg:py-14">
     <div>
      <p className="text-sm font-bold uppercase tracking-[.32em] text-[#efb64c] lg:text-[clamp(1rem,1.6vw,1.75rem)]">About Orellis</p>
      <h1 className="mt-5 font-[Georgia,serif] text-[clamp(2.45rem,7.5vw,4rem)] font-normal leading-[1.02] tracking-[-.045em] lg:mt-[2vw] lg:text-[4.95vw]"><span className="block">Built around care.</span><span className="block">Driven by</span><span className="block text-[#efb64c]">people.</span></h1>
      <p className="mt-6 max-w-[29ch] text-lg leading-[1.25] sm:text-xl lg:mt-[2.7vw] lg:max-w-[30vw] lg:text-[1.83vw]">Our mission is to connect compassionate care, dedicated professionals and the communities they serve.</p>
      <div className="mt-7 lg:mt-[2.9vw]"><span aria-hidden="true" className="mb-4 block h-1 w-24 bg-[#efb64c] lg:mb-[1.65vw] lg:w-[9.6vw]"/><p className="max-w-[35vw] text-sm leading-snug max-lg:max-w-none lg:text-[1.32vw]">Better Care. Stronger Workforce. Healthier Communities.</p></div>
     </div>
    </div>
    <div className="relative lg:absolute lg:inset-0">
     <div className="lg:absolute lg:inset-y-0 lg:left-[32%] lg:right-0">
      <WebsitePhoto src={aboutTeamPhoto} alt="Illustrative portrait of three healthcare professionals wearing Orellis uniform patches" priority className="h-auto w-full lg:h-full lg:object-cover lg:object-[50%_top]"/>
     </div>
     <div aria-hidden="true" className="about-hero-photo-blend pointer-events-none absolute inset-0"/>
     <AboutPhotoEdge desktop/>
     <AboutPhotoEdge/>
    </div>
   </AboutAnimatedSection>
   <div className={`${wrap} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-4`}>
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><a href="/website" className="inline-flex min-h-11 items-center rounded-lg underline underline-offset-4">Home</a><AppIcon name="chevron" className="!h-3 !w-3"/><span aria-current="page">About us</span></nav>
    <p className="text-sm leading-6 text-slate-700">Illustrative imagery. Not Orellis staff or clients.</p>
    <a href={hero?.fields.cta_href||'#our-story'} className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-bold underline underline-offset-4">{hero?.fields.cta_label||'Discover our story'}<AppIcon name="arrow" className="!h-4 !w-4"/></a>
   </div>
   <section id="our-story" className={`${wrap} grid scroll-mt-6 gap-8 py-16 lg:grid-cols-[.7fr_1.3fr] lg:gap-20 lg:py-24`}>
    <div><p className={eyebrow}>{story?.fields.eyebrow||'Our story & mission'}</p><h2 className="mt-4 whitespace-pre-wrap font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{story?.fields.title||'Two needs. One standard of care.'}</h2></div>
    <div className="space-y-6 text-base leading-8 text-slate-700"><p>Orellis Group LLC was built around two distinct needs: helping facilities coordinate their workforce and helping families understand their options for support at home. Both begin with listening and explaining what happens next.</p><p>Staffing and home care each have distinct licensing requirements. An inquiry starts a conversation; it does not confirm services, placements, or availability.</p><div className="flex items-start gap-4 rounded-xl border border-[#d9cbab] bg-[#f0ecdf] p-5"><AppIcon name="heart" className="mt-1 !h-6 !w-6 shrink-0 text-[#795b16]"/><p className="font-serif text-xl font-semibold leading-8 text-[#092646]">Accountability. Transparency. Respect.<span className="mt-2 block font-sans text-sm font-normal leading-7 text-slate-700">A shared commitment, whether care happens at home or in a facility.</span></p></div></div>
   </section>
   <section id="divisions" className="border-y border-[#ded8c8] bg-[#eeeade]"><div className={`${wrap} py-16 lg:py-20`}><div className="mb-10"><p className={eyebrow}>Our dual-division model</p><h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Specialized support.<br/>A unified commitment.</h2></div>
    <div className="grid gap-6 lg:grid-cols-2">{aboutDivisions.map(d=><article key={d.number} className="home-service-card flex min-w-0 flex-col rounded-3xl border border-[#d8cfba] bg-white p-6 sm:p-8"><div className="flex items-center justify-between"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy text-[#e7c46a]"><AppIcon name={d.icon} className="!h-6 !w-6"/></span><span className="text-sm font-semibold text-[#795b16]">{d.number}</span></div><h3 className="mt-6 font-serif text-2xl font-semibold">{d.name}</h3><p className="mt-2 text-sm font-semibold leading-7 text-[#795b16]">{d.subtitle}</p><p className="mt-5 text-sm leading-8 text-slate-700">{d.body}</p><ul className="mt-5 grid gap-3 sm:grid-cols-2">{d.features.map(f=><li key={f} className="flex items-start gap-2 text-sm leading-6"><AppIcon name="check" className="mt-1 !h-4 !w-4 text-[#795b16]"/>{f}</li>)}</ul><div className="mb-5 mt-4 rounded-lg bg-[#f6f2e7] p-3 text-sm leading-6 text-slate-700"><p className="font-semibold text-[#795b16]">Maryland licensing notice</p><p>{d.notice}</p></div><a href={d.href} className={`${action} mt-auto justify-between border border-[#cec4ad] text-navy`}>{d.cta}<AppIcon name="arrow"/></a></article>)}</div>
    <p className="mt-5 text-sm leading-7 text-slate-600">Services, clinical scope, placements, and schedules are subject to assessment, agency review, and confirmed availability. Credential review and packet delivery are coordinated by the agency—not automatic platform verification.</p>
   </div></section>
   <section id="standards" className={`${wrap} py-16 lg:py-24`}><div className="mb-10 max-w-3xl"><p className={eyebrow}>How we work</p><h2 className="mt-4 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Accountability is<br/>part of our approach.</h2></div>
    <div className="grid gap-5 lg:grid-cols-2">{aboutStandards.map((s,index)=><article key={s.title} className={`rounded-2xl border p-6 sm:p-8 ${index===3?'border-[#314a65] bg-navy text-white':'border-[#ded8c8] bg-white'}`}><AppIcon name={s.icon} className={`mb-5 !h-7 !w-7 ${index===3?'text-[#e7c46a]':'text-[#795b16]'}`}/><h3 className="font-serif text-xl font-semibold leading-8">{s.title}</h3><p className={`mt-4 text-sm leading-8 ${index===3?'text-slate-200':'text-slate-600'}`}>{s.body}</p>{s.note&&<p className="mt-5 rounded-xl border border-[#51627a] bg-[#142e4b] p-4 text-sm leading-7 text-slate-100">{s.note}</p>}{index===3&&<a href="/workspace" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-[#f1d58e] underline underline-offset-4">Explore your shared workspace<AppIcon name="arrow" className="!h-4 !w-4"/></a>}</article>)}</div>
   </section>
   <AboutAnimatedSection id="values" variant="values"><div className={`${wrap} grid gap-10 py-16 lg:grid-cols-[.65fr_1.35fr] lg:gap-16 lg:py-20`}><div><p className="text-sm font-semibold uppercase tracking-[.14em] text-[#e7c46a]">Our core values</p><h2 className="mt-4 font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">The principles<br/>behind the people.</h2><p className="mt-5 text-sm leading-8 text-slate-200">Not just what we believe.<br/>How we aim to show up, every day.</p></div>
    <div><div aria-hidden="true" className="mb-1 hidden grid-cols-[.7fr_1.3fr] gap-8 border-b border-[#617089] pb-4 text-sm font-semibold text-[#e7c46a] sm:grid"><span>Core value</span><span>What it means in practice</span></div><dl className="divide-y divide-[#39506a]">{aboutValues.map(v=><div key={v.title} className="grid gap-3 py-6 sm:grid-cols-[.7fr_1.3fr] sm:gap-8"><dt className="font-serif text-lg font-semibold">{v.title}</dt><dd className="text-sm leading-8 text-slate-200">{v.body}</dd></div>)}</dl></div>
   </div></AboutAnimatedSection>
   {(!about||finalCta)&&<section className={`${wrap} py-16 lg:py-24`}><div className="rounded-3xl border border-[#d5c8a5] bg-[#eee8d9] p-6 sm:p-10 lg:p-12"><p className={eyebrow}>Your next step</p><h2 className="mt-4 max-w-4xl whitespace-pre-wrap font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Let’s talk about what you need.</h2><p className="mt-5 max-w-3xl whitespace-pre-wrap text-base leading-8 text-slate-700">If you’re exploring care for a loved one or planning staffing for a Maryland facility, start with a general inquiry.</p><div className="mt-8 flex flex-wrap gap-3"><a href={finalCta?.fields.primary_href||'/website?inquiry=home-care#contact'} className={`${action} bg-[#C59B27] text-navy hover:bg-[#d5b04c]`}>Ask about home care<AppIcon name="arrow" className="!h-4 !w-4"/></a><a href={finalCta?.fields.secondary_href||'/website?inquiry=facility-staffing#contact'} className={`${action} bg-[#0A2240] text-white hover:bg-[#173b65]`}>Discuss facility staffing<AppIcon name="arrow" className="!h-4 !w-4"/></a></div><p className="mt-5 max-w-3xl whitespace-pre-wrap text-sm leading-7 text-slate-600">No appointment, staffing assignment, or response time is confirmed by this website. For a medical emergency, call 911.</p></div></section>}
  </main>
  <WebsiteFooter page="about"/>
 </div>;
}
