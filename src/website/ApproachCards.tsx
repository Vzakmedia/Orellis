import { useEffect, useRef, useState } from 'react';
import { HouseWatermark } from './HouseWatermark';

const principles=[
 {number:'01',title:'People before processes',body:'A conversation about what matters to you—not a one-size-fits-all answer.'},
 {number:'02',title:'Clarity at every step',body:'Discuss expectations, availability, and the right next steps with our team.'},
 {number:'03',title:'Connection beyond a single shift',body:'One shared point of connection for families, partners, and care professionals.'},
];
export function ApproachCards(){
 const container=useRef<HTMLDivElement>(null),[entered,setEntered]=useState(false);
 useEffect(()=>{
  const element=container.current;if(!element)return;
  let revealed=false;
  const reveal=()=>{if(!revealed){revealed=true;setEntered(true);observer?.disconnect();}};
  const observer='IntersectionObserver' in window?new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting))reveal();
  },{threshold:0.15}):null;
  // Also handle anchor navigation and browsers that defer observer delivery.
  const check=()=>{if(revealed)return;const rect=element.getBoundingClientRect();if(rect.top<window.innerHeight*.9&&rect.bottom>0)reveal();};
  observer?.observe(element);check();
  window.addEventListener('scroll',check,{passive:true});window.addEventListener('resize',check);window.addEventListener('hashchange',check);
  return()=>{observer?.disconnect();window.removeEventListener('scroll',check);window.removeEventListener('resize',check);window.removeEventListener('hashchange',check);};
 },[]);
 return <div ref={container} className="approach-cards space-y-4 lg:pt-3" data-entered={entered}>
  {principles.map(p=><article key={p.number} className="approach-card relative isolate overflow-hidden rounded-2xl border border-[#3c536c] bg-[#132f4d] p-5 sm:p-6">
   <div aria-hidden="true" className="approach-card-accent"/>
   <HouseWatermark compact/>
   <div className="relative flex gap-4 sm:gap-5"><span className="approach-card-number flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#776a45] bg-[#20384c] text-sm font-semibold text-[#efd38c]">{p.number}</span><div className="min-w-0"><h3 className="font-serif text-xl font-semibold">{p.title}</h3><p className="mt-2 text-sm leading-7 text-slate-200">{p.body}</p></div></div>
  </article>)}
 </div>;
}
