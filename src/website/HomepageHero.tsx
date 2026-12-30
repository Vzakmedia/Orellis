import { useEffect, useState } from 'react';
import { AppIcon } from '../AppIcon';
import type { CmsFields } from '../content-cms';

export function WebsitePhoto({src,alt,className='',eager=false}:{src:string;alt:string;className?:string;eager?:boolean}){
 const [failed,setFailed]=useState(false);
 return failed?<div role="img" aria-label={`${alt}. Photograph unavailable.`} className={`${className} flex items-center justify-center bg-[#e6e0d2] p-6 text-center text-navy`}><span><AppIcon name="heart" className="mx-auto mb-3 !h-8 !w-8"/><span className="text-sm">People at the heart of care.</span></span></div>:<img src={src} alt={alt} className={className} loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} decoding="async" width={1264} height={848} onError={()=>setFailed(true)}/>;
}
function CmsHeadline({title,accent}:{title:string;accent:string}){
 const index=accent?title.toLowerCase().indexOf(accent.toLowerCase()):-1;
 return index<0?<>{title}</>:<>{title.slice(0,index)}<span className="text-[#efd38c]">{title.slice(index,index+accent.length)}</span>{title.slice(index+accent.length)}</>;
}
export function HomepageHero({content,imageSrc}:{content?:CmsFields;imageSrc?:string}){
 const [reduced,setReduced]=useState(false),[visible,setVisible]=useState(true);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(preference.matches),visibility=()=>setVisible(!document.hidden);
  update();visibility();preference.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 return <section aria-label="Care with a human connection" className="orellis-home-hero relative isolate mx-auto max-w-[1480px] overflow-hidden bg-navy text-white sm:rounded-[28px]" data-motion={reduced||!visible?'paused':'playing'}>
  <div className="hero-orbit hero-orbit-one" aria-hidden="true"/><div className="hero-orbit hero-orbit-two" aria-hidden="true"/><div className="hero-aurora" aria-hidden="true"/>
  <div className="relative grid lg:grid-cols-[.97fr_1.03fr]">
   <div className="hero-copy relative z-20 px-6 pb-10 pt-20 sm:px-10 sm:pb-14 sm:pt-20 lg:py-20 lg:pl-14 lg:pr-0 xl:pl-16">
    <p className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-[#6a644b] bg-[#1b334b] px-4 py-2 text-sm font-medium text-[#f1d892]"><span className="h-1.5 w-1.5 rounded-full bg-[#e5c876]"/>{content?.eyebrow||'A more human kind of care'}</p>
    <h1 className="max-w-[620px] font-serif text-[clamp(2.65rem,4.9vw,4.55rem)] font-medium leading-[1.08] tracking-[-.055em]"><CmsHeadline title={content?.title||'At the heart of better care.'} accent={content?.accent||'better care.'}/></h1>
    <p className="mt-7 max-w-[460px] whitespace-pre-wrap text-base leading-8 text-[#e1e8ef] sm:text-lg">{content?.body||'Life is better with the right people beside you. Thoughtful care, dedicated professionals, and stronger teams—connected across Maryland.'}</p>
    <div className="mt-8 flex flex-wrap gap-3"><a href={content?.primary_href||'#services'} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-[#e7c46a] px-5 py-3 text-sm font-bold text-navy transition-colors hover:bg-[#f1d58d] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-4 focus-visible:ring-offset-navy">{content?.primary_label||'Find care & support'}<AppIcon name="arrow"/></a><a href={content?.secondary_href||'#professionals'} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-xl border border-[#8291a1] bg-navy px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1c3958] focus-visible:ring-2 focus-visible:ring-[#e7c46a] focus-visible:ring-offset-4 focus-visible:ring-offset-navy">{content?.secondary_label||'Grow your care career'}<AppIcon name="arrow" className="!h-4 !w-4"/></a></div>
    <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-[#42536a] pt-6 text-sm text-[#e1e8ef]">{[['heart','People first'],['pin','Maryland-wide'],['user','Personally connected']].map(([icon,label])=><span key={label} className="flex items-center gap-2"><AppIcon name={icon} className="!h-4 !w-4 text-[#efd38c]"/>{label}</span>)}</div>
   </div>
   <div className="hero-visual relative min-h-[480px] sm:min-h-[510px] lg:min-h-[660px]">
    <div className="absolute inset-0 overflow-hidden"><WebsitePhoto src={imageSrc||'/images/website/care-at-home.webp'} alt={content?.image_alt||'Illustrative AI-created image of a care professional sharing a warm conversation with an older woman at home'} eager className="hero-human-photo h-full w-full object-cover object-right"/><div className="hero-photo-blend absolute inset-0" aria-hidden="true"/></div>
    <div className="hero-human-note absolute right-5 top-6 z-10 hidden max-w-[220px] rounded-2xl border border-[#e3ddcb] bg-[#fffdf7] p-4 text-navy shadow-xl shadow-navy/10 sm:right-8 sm:top-9 sm:block"><span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-[#f3e6c4]"><AppIcon name="heart" className="text-[#795b16]"/></span><p className="font-serif text-base font-semibold leading-6">A little support.<br/>A meaningful difference.</p></div>
    <a href="/workspace" className="hero-workspace-card absolute bottom-24 left-5 right-5 z-20 rounded-2xl border border-[#ddd5c3] bg-white p-5 text-navy shadow-2xl shadow-navy/20 transition-shadow hover:shadow-navy/30 focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4 sm:left-9 sm:right-9 lg:-left-8 lg:right-9">
     <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-semibold text-[#795b16]">YOUR ORELLIS WORKSPACE</span><span className="hidden rounded-md bg-[#f2eee3] px-2 py-1 text-xs font-semibold text-[#695b3d] sm:inline-flex">WEB + MOBILE</span></div>
     <div className="my-4 flex items-center gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy text-[#e7c46a]"><AppIcon name="heart"/></span><div><p className="font-serif text-lg font-bold">Care feels closer.</p><p className="mt-1 text-sm leading-6 text-slate-600">One place for the people who matter.</p></div></div>
     <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3"><span className="flex items-center gap-2 text-sm font-semibold"><AppIcon name="lock" className="!h-4 !w-4 text-[#795b16]"/>Open your workspace</span><AppIcon name="arrow" className="!h-4 !w-4"/></div>
    </a>
    <p className="absolute bottom-4 right-5 z-20 max-w-[90%] rounded-md bg-navy px-3 py-1.5 text-right text-sm leading-5 text-white">AI-created illustration · Not Orellis clients or employees</p>
   </div>
  </div>
 </section>;
}
