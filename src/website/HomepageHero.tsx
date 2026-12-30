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

export function HomepageHero(){
 const [motionPaused,setMotionPaused]=useState(false);
 const motionAction=motionPaused?'Resume hero animation':'Pause hero animation';
 const action='inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-md px-2 py-1 text-center text-sm font-semibold max-sm:leading-[1.125rem] sm:min-h-12 sm:px-3.5 sm:py-3';
 return <section aria-labelledby="marketing-hero-title" data-motion-paused={motionPaused} className="marketing-panorama relative isolate bg-[#F8F6F1] text-[#092646]">
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
   <span className="marketing-hero-orbit marketing-hero-orbit-one"/>
   <span className="marketing-hero-orbit marketing-hero-orbit-two"/>
  </div>
  <div className="relative z-[2] mx-auto flex w-full max-w-[1440px] items-center px-5 sm:px-10 xl:px-16">
   <div className="marketing-hero-copy w-full max-w-xl pb-4 pt-6 sm:py-10">
    <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-[.04em] text-[#6e511a] sm:gap-3 sm:tracking-[.14em]"><span aria-hidden="true" className="h-px w-4 shrink-0 bg-[#BA9236] sm:w-8"/>Maryland healthcare staffing</p>
    <h1 id="marketing-hero-title" className="mt-3 font-serif text-[clamp(2rem,8.75vw,2.625rem)] font-semibold leading-[1.08] tracking-[-.045em] sm:mt-4 sm:text-[clamp(2.3rem,4.35vw,4.55rem)] sm:leading-[1.03]">Healthcare staffing, built around care.</h1>
    <p className="mt-3 border-l-2 border-[#BA9236] pl-3 font-serif text-lg font-semibold italic leading-snug sm:mt-4 sm:text-xl md:text-[1.375rem]">Better Care. Stronger Workforce. Healthier Communities.</p>
    <p className="mt-3 max-w-[47ch] text-base leading-6 text-slate-700 sm:mt-4">A technology-driven healthcare workforce platform designed to connect healthcare facilities and professionals through seamless digital coordination.</p>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:flex sm:flex-wrap"><a href="#facilities" className={`${action} bg-[#092646] text-white hover:bg-[#173b65]`}>Explore Staffing Solutions<AppIcon name="arrow" className="!h-4 !w-4 shrink-0 max-sm:hidden"/></a><a href="#professionals" className={`${action} border border-[#092646] bg-[#F8F6F1] hover:bg-white`}>Healthcare Professionals</a></div>
    <div className="flex flex-wrap gap-x-4 max-sm:mt-1 sm:gap-x-5"><a href="#families" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Home care for families</a><a href="/workspace" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Open your workspace</a></div>
    <p className="mt-1 max-w-[43ch] text-sm leading-6 text-slate-700">Staffing and home care services are subject to applicable licensing and authorized scope.</p>
    <div className="flex flex-wrap items-center gap-x-2">
     <a href="#coverage" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline decoration-[#BA9236] underline-offset-4 sm:pb-[7px] sm:pl-[6px]"><AppIcon name="pin" className="!h-4 !w-4 text-[#795b16]"/>Explore Maryland coverage</a>
     <button type="button" aria-label={motionAction} title={motionAction} onClick={()=>setMotionPaused(value=>!value)} className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-md text-[#795b16] hover:bg-[#eeeade] motion-safe:inline-flex">
      <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{motionPaused?<path d="m6 4 6 4-6 4Z"/>:<path d="M6 4v8m4-8v8"/>}</svg>
     </button>
    </div>
   </div>
  </div>
  <div className="marketing-mobile-photo min-[1120px]:hidden"><WebsitePhoto src={teamPhoto} alt={teamAlt} className="h-auto w-full"/></div>
 </section>;
}
