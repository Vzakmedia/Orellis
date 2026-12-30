import { useEffect, useState } from 'react';
import { AppIcon } from '../AppIcon';
import { ApproachCards } from './ApproachCards';
import { HouseWatermark } from './HouseWatermark';
import type { CmsFields } from '../content-cms';

export function ApproachSection({content}:{content?:CmsFields}){
 const [reduced,setReduced]=useState(false),[visible,setVisible]=useState(true);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(preference.matches),visibility=()=>setVisible(!document.hidden);
  update();visibility();preference.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 return <section id="about" className="relative isolate overflow-hidden scroll-mt-6 bg-navy text-white" data-motion={reduced||!visible?'paused':'playing'}>
  <HouseWatermark/>
  <div className="relative z-10 mx-auto grid w-full max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:px-12 lg:py-20">
   <div><p className="text-sm font-semibold uppercase tracking-[.15em] text-[#e1c573]">{content?.eyebrow||'The Orellis approach'}</p><h2 className="mt-4 whitespace-pre-wrap font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{content?.title||'Behind every care need, there’s a person.'}</h2><p className="mt-6 whitespace-pre-wrap text-base leading-8 text-slate-200">{content?.body||'We believe the best place to begin is by listening. To the family looking for guidance. To the facility building a stronger team. To the professional who wants their work to matter.'}</p>
    <a href={content?.cta_href||'#contact'} className="mt-7 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#e1c573] px-5 py-3 text-sm font-semibold text-[#f1d994] focus-visible:ring-2 focus-visible:ring-[#e7c46a] focus-visible:ring-offset-4 focus-visible:ring-offset-navy">{content?.cta_label||'Get to know Orellis'}<AppIcon name="arrow"/></a>
   </div>
   <ApproachCards/>
  </div>
 </section>;
}
