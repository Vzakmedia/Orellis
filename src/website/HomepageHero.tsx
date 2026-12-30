import { useState } from 'react';
import { AppIcon } from '../AppIcon';
import { homepageHero } from './hero-media';

export const teamPhoto='/images/website/orellis-team.webp';
export const teamAlt='Illustrative portrait of three healthcare professionals in blue scrubs';
const responsivePhotos:Record<string,readonly [number,number]>={
 'orellis-homepage-team.webp':[1536,1024], 'orellis-about-team.webp':[1536,1024],
 'orellis-facilities-team.webp':[1671,941], 'orellis-careers-team.webp':[1672,941], 'orellis-home-care-hero.webp':[1672,941],
};
const cardPhotoSizes:Record<string,readonly [number,number]>={
 'care-team.jpg':[900,600], 'care-at-home.webp':[1264,848], 'orellis-professional-recruitment.webp':[1200,800],
};

export function WebsitePhoto({src,alt,className='',priority=false,srcSet,sizes}:{src:string;alt:string;className?:string;priority?:boolean;srcSet?:string;sizes?:string}){
 const [failed,setFailed]=useState(false);
 const name=src.split('/').pop()||'';
 const variant=responsivePhotos[name];
 const dimensions=variant ?? cardPhotoSizes[name];
 return failed
  ? <div role="img" aria-label={`${alt}. Image unavailable.`} className={`${className} grid min-h-36 place-items-center bg-[#e6e0d2] p-6 text-center text-[#092646]`}><span className="text-sm">Illustrative image unavailable.</span></div>
  : <img src={src} srcSet={srcSet ?? (variant?`${src.replace(/\.webp$/,'-768.webp')} 768w, ${src} ${variant[0]}w`:undefined)} sizes={sizes ?? (variant?'100vw':undefined)} alt={alt} className={className} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':undefined} decoding="async" width={dimensions?.[0]} height={dimensions?.[1]} onError={()=>setFailed(true)}/>;
}

export const heroGutters='mx-auto w-full max-w-[1440px] px-5 sm:px-10 xl:px-16';
export const innerHeroStage='relative isolate mx-auto max-w-[1920px] overflow-hidden min-[1120px]:flex min-[1120px]:min-h-[clamp(550px,41.66vw,850px)] min-[1120px]:items-center';
export const innerHeroCopy='w-full pb-4 pt-6 sm:py-10';
export const innerHeroMedia='relative h-[clamp(10rem,52vw,22rem)] overflow-hidden min-[1120px]:absolute min-[1120px]:inset-0 min-[1120px]:h-auto';
export const innerHeroWidePhoto='absolute right-0 top-0 h-full w-[145%] max-w-none object-cover object-right-top min-[1120px]:w-full';

export function HeroRings({onDark=false,layer='z-[1]'}:{onDark?:boolean;layer?:string}){
 return <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${layer}${onDark?' [--hero-orbit-stroke:#efbd6266]':''}`}>
  <span className="marketing-hero-orbit marketing-hero-orbit-one"/>
  <span className="marketing-hero-orbit marketing-hero-orbit-two"/>
 </div>;
}

export function HomepageHero(){
 const action='inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-md px-2 py-1 text-center text-sm font-semibold max-sm:leading-[1.125rem] sm:min-h-12 sm:px-3.5 sm:py-3';
 return <section aria-labelledby="marketing-hero-title" className="marketing-panorama relative isolate bg-[#F8F6F1] text-[#092646]">
  <HeroRings/>
  <div className={`${heroGutters} relative z-[2] flex items-center`}>
   <div className="marketing-hero-copy w-full max-w-xl pb-4 pt-6 sm:py-10">
    <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-[.04em] text-[#6e511a] sm:gap-3 sm:tracking-[.14em]"><span aria-hidden="true" className="h-px w-4 shrink-0 bg-[#BA9236] sm:w-8"/>Maryland healthcare staffing</p>
    <h1 id="marketing-hero-title" className="mt-3 font-serif text-[clamp(2rem,8.75vw,2.625rem)] font-semibold leading-[1.08] tracking-[-.045em] sm:mt-4 sm:text-[clamp(2.3rem,4.35vw,4.55rem)] sm:leading-[1.03]">Healthcare staffing, built around care.</h1>
    <p className="mt-3 border-l-2 border-[#BA9236] pl-3 font-serif text-lg font-semibold italic leading-snug sm:mt-4 sm:text-xl md:text-[1.375rem]">Better Care. Stronger Workforce. Healthier Communities.</p>
    <p className="mt-3 max-w-[47ch] text-base leading-6 text-slate-700 sm:mt-4">A technology-driven healthcare workforce platform designed to connect healthcare facilities and professionals through seamless digital coordination.</p>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:flex sm:flex-wrap"><a href="/website/facilities" className={`${action} bg-[#092646] text-white hover:bg-[#173b65]`}>Explore Staffing Solutions<AppIcon name="arrow" className="!h-4 !w-4 shrink-0 max-sm:hidden"/></a><a href="/website/careers" className={`${action} border border-[#092646] bg-[#F8F6F1] hover:bg-white`}>Healthcare Professionals</a></div>
    <div className="flex flex-wrap gap-x-4 max-sm:mt-1 sm:gap-x-5"><a href="/website/home-care" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Home care for families</a><a href="/workspace" className="inline-flex min-h-11 items-center text-sm font-semibold underline decoration-[#BA9236] underline-offset-4">Open your workspace</a></div>
    <p className="mt-1 max-w-[43ch] text-sm leading-6 text-slate-700">Staffing and home care services are subject to applicable licensing and authorized scope.</p>
   </div>
  </div>
  <div className="marketing-hero-photo min-[1120px]:absolute min-[1120px]:inset-y-0 min-[1120px]:right-0 min-[1120px]:w-[68%]">
   <WebsitePhoto {...homepageHero} alt={`${teamAlt} in a bright hallway`} priority className="h-auto w-full md:max-[1120px]:aspect-[16/9] md:max-[1120px]:object-cover md:max-[1120px]:object-right-top min-[1120px]:h-full min-[1120px]:object-cover min-[1120px]:object-right-top"/>
  </div>
  <svg aria-hidden="true" focusable="false" viewBox="0 0 1000 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-[min(9vw,160px)] w-full">
   <defs>
    <linearGradient id="orellis-hero-gold">
     <stop stopColor="#E2BD6B" stopOpacity="0"/>
     <stop offset=".38" stopColor="#C39B4B"/>
     <stop offset=".7" stopColor="#DCB463"/>
     <stop offset="1" stopColor="#E7C37A"/>
    </linearGradient>
    <linearGradient id="orellis-hero-shine">
     <stop stopColor="#FFF7DB" stopOpacity="0"/>
     <stop offset=".5" stopColor="#FFF7DB" stopOpacity=".85"/>
     <stop offset="1" stopColor="#FFF7DB" stopOpacity="0"/>
    </linearGradient>
    <path id="orellis-hero-gold-band" d="M190 60 C300 91 425 98 550 90 C740 83 900 51 1000 0 L1000 11 C900 58 740 89 550 96 C425 103 300 95 190 63 Z"/>
    <clipPath id="orellis-hero-gold-clip"><use href="#orellis-hero-gold-band"/></clipPath>
   </defs>
   <path fill="#092646" d="M466 100 C495 99 522 98 550 96 C740 89 900 58 1000 11 V100 Z"/>
   <use href="#orellis-hero-gold-band" fill="url(#orellis-hero-gold)"/>
   <g clipPath="url(#orellis-hero-gold-clip)"><rect className="marketing-hero-trim-shine motion-reduce:hidden" x="-220" width="220" height="100" fill="url(#orellis-hero-shine)"/></g>
  </svg>
 </section>;
}
