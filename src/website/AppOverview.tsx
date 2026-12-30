import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import { HeroRings } from './HomepageHero';
import './homepage.css';

const audiences = [
 { title: 'Care professionals', description: 'View scheduled shifts, use electronic visit verification (EVV) to record visits, and check credential requirements in your assigned workspace.' },
 { title: 'Facility partners', description: 'See scheduled coverage, review timecards, and access staffing records for your facility, depending on your permissions.' },
 { title: 'Families', description: 'See upcoming visits and information your care team has made available to your authorized account.' },
];
const action = 'inline-flex min-h-12 items-center justify-center rounded-xl px-5 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#795b16]';

export function AppOverview() {
 return <div className="orellis-website min-h-dvh bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="app"/>
  <main id="website-main" className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-20 lg:px-12">
   <section aria-labelledby="app-hero-title" className="relative isolate">
    <HeroRings/>
    <div className="relative z-[2]">
     <p className="text-sm font-bold uppercase tracking-[.15em] text-[#795b16]">Orellis technology</p>
     <h1 id="app-hero-title" className="mt-4 max-w-3xl font-serif text-4xl font-semibold tracking-tight sm:text-6xl">Orellis Care Partners app</h1>
     <p className="mt-5 max-w-2xl text-base leading-8 text-[#354254] sm:text-lg">Manage staffing and care visits from a browser on your phone or computer. Your agency-assigned account opens the workspace for your role. No app-store download is needed.</p>
     <div className="mt-7 flex flex-wrap gap-3">
      <a href="/workspace" className={`${action} bg-[#092646] text-white hover:bg-[#173b65]`}>Sign in to your workspace</a>
      <a href="/#technology" className={`${action} border border-[#cdc5b4] bg-white hover:bg-[#f6f3eb]`}>View the sample workspace</a>
     </div>
    </div>
   </section>
   <section className="mt-14" aria-labelledby="workspace-roles">
    <h2 id="workspace-roles" className="font-serif text-3xl font-semibold">What you can do in the app</h2>
    <div className="mt-5 grid gap-4 md:grid-cols-3">{audiences.map(({title,description})=><article key={title} className="rounded-2xl border border-[#ded8c8] bg-white p-6">
     <h3 className="font-serif text-2xl font-semibold">{title}</h3><p className="mt-3 text-base leading-7 text-[#354254]">{description}</p>
    </article>)}</div>
   </section>
   <section className="mt-10 max-w-2xl" aria-labelledby="workspace-access">
    <h2 id="workspace-access" className="font-serif text-3xl font-semibold">Need help with access?</h2>
    <p className="mt-3 text-base leading-7 text-[#354254]">If you haven’t received your sign-in details, <a href="/#contact" className="font-semibold underline underline-offset-4">contact Orellis</a> or your agency administrator. Do not include medical records or account passwords in a public inquiry.</p>
   </section>
  </main>
  <WebsiteFooter page="app"/>
 </div>;
}
