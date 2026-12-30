import { useState } from 'react';
import { AppIcon } from '../AppIcon';

export const teamPhoto='/images/website/orellis-team.webp';
export const teamAlt='Illustrative portrait of three healthcare professionals in blue scrubs';

export function WebsitePhoto({src,alt,className=''}:{src:string;alt:string;className?:string}){
 const [failed,setFailed]=useState(false);
 return failed
  ? <div role="img" aria-label={`${alt}. Image unavailable.`} className={`${className} grid min-h-36 place-items-center bg-[#e6e0d2] p-6 text-center text-[#092646]`}><span className="text-sm">Illustrative image unavailable.</span></div>
  : <img src={src} alt={alt} className={className} loading="lazy" decoding="async" width={1536} height={1024} onError={()=>setFailed(true)}/>;
}

function HeroSignature(){
 const sweep='M90 600C230 650 280 30 660 180';
 return <svg className="marketing-signature pointer-events-none absolute inset-0 -z-10 h-full w-full" viewBox="0 0 760 760" fill="none" aria-hidden="true" focusable="false">
  <g stroke="#4f80aa" strokeOpacity=".25" strokeWidth="1.5">
   <circle cx="380" cy="380" r="280"/>
   <circle cx="380" cy="380" r="340"/>
  </g>
  <path d={sweep} stroke="#4f80aa" strokeOpacity=".3" strokeWidth="2"/>
  <path d={sweep} className="marketing-signature-trace" pathLength="1" strokeDasharray=".12 .88" stroke="#245e93" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round"/>
 </svg>;
}

export function HomepageHero(){
 const action='inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-3.5 py-3 text-center text-sm font-semibold';
 return <section aria-labelledby="marketing-hero-title" className="marketing-panorama bg-[#F8F6F1] text-[#092646]">
  <div className="mx-auto flex w-full max-w-[1440px] items-center px-5 sm:px-10 xl:px-16">
   <div className="marketing-hero-copy relative isolate w-full max-w-xl py-8 sm:py-10">
    <HeroSignature/>
    <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[.14em] text-[#6e511a]"><span aria-hidden="true" className="h-px w-8 shrink-0 bg-[#BA9236]"/>Maryland healthcare staffing</p>
    <h1 id="marketing-hero-title" className="mt-4 font-serif text-[clamp(2.3rem,4.35vw,4.55rem)] font-semibold leading-[1.03] tracking-[-.045em]">Healthcare staffing, built around care.</h1>
    <p className="mt-4 border-l-2 border-[#BA9236] pl-3 font-serif text-xl font-semibold italic leading-snug md:text-[1.375rem]">Better Care. Stronger Workforce. Healthier Communities.</p>
    <p className="mt-4 max-w-[47ch] text-base leading-6 text-slate-700">A technology-driven healthcare workforce platform designed to connect healthcare facilities and professionals through seamless digital coordination.</p>
    <div className="mt-5 flex flex-wrap gap-2"><a href="#facilities" className={`${action} bg-[#092646] text-white hover:bg-[#173b65]`}>Explore Staffing Solutions<AppIcon name="arrow" className="!h-4 !w-4 shrink-0"/></a><a href="#professionals" className={`${action} border border-[#092646] bg-[#F8F6F1] hover:bg-white`}>Healthcare Professionals</a></div>
    <div className="flex flex-wrap gap-x-5"><a href="#families" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Home care for families</a><a href="/workspace" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Open your workspace</a></div>
    <p className="mt-1 max-w-[43ch] text-sm leading-6 text-slate-700">Staffing and home care services are subject to applicable licensing and authorized scope.</p>
    <a href="#coverage" className="inline-flex min-h-11 items-center gap-2 pt-0 pr-0 pb-[7px] pl-[6px] text-sm font-semibold underline decoration-[#BA9236] underline-offset-4"><AppIcon name="pin" className="!h-4 !w-4 text-[#795b16]"/>Explore Maryland coverage</a>
   </div>
  </div>
  <div className="min-[1120px]:hidden"><WebsitePhoto src={teamPhoto} alt={teamAlt} className="h-auto w-full"/></div>
 </section>;
}
