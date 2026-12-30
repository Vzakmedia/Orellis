import { useId, useRef, useState, type PointerEvent } from 'react';
import { DemoAccountCards } from '../DemoAccountCards';

const stageLayers=[
 {name:'sign-in',x:1088,y:29,w:537,h:306,alt:'Orellis workspace sign-in screen'},
 {name:'plinths',x:558,y:758,w:1082,h:183,alt:''},
 {name:'laptop',x:490,y:230,w:885,h:578,alt:'Laptop showing the Orellis facility workspace with sample staffing and coverage data'},
 {name:'phone',x:1261,y:290,w:375,h:573,alt:'Phone showing the Orellis care professional workspace with a sample upcoming shift'},
];

function TechnologyArtwork(){
 const id=useId();
 const [failed,setFailed]=useState(false);
 return <div className="technology-artwork relative isolate aspect-[1.06] min-w-0 overflow-hidden md:aspect-[16/10] min-[1120px]:[grid-area:1/1] min-[1120px]:aspect-[1672/941]">
  <div aria-hidden="true" className="technology-artwork-light pointer-events-none absolute -inset-[12%] [background:radial-gradient(ellipse_at_62%_22%,#ffe3acb0,transparent_27%),radial-gradient(ellipse_at_97%_70%,#86bbf69c,transparent_26%)]"/>
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 motion-safe:[background:radial-gradient(ellipse_at_var(--tech-light-x,72%)_var(--tech-light-y,42%),#ffe6b542,transparent_40%)]"/>
  <div className="pointer-events-none absolute bottom-0 right-0 aspect-[1672/941] w-[138%] md:w-full">
   <svg aria-hidden="true" focusable="false" viewBox="0 0 1672 941" className="absolute inset-0 size-full" fill="none">
    <defs><linearGradient id={id} x1="519" y1="841" x2="1550" y2="77" gradientUnits="userSpaceOnUse"><stop stopColor="#957038" stopOpacity=".15"/><stop offset=".44" stopColor="#fff2ca"/><stop offset="1" stopColor="#b68c4e"/></linearGradient></defs>
    <path d="M603 788C565 536 718 214 988 76C1155-9 1378-16 1445 48" stroke={`url(#${id})`} strokeWidth="2.5"/>
   </svg>
  </div>
  {!failed&&<>
   <img src="/images/website/technology/stage-team.webp" alt="Three healthcare professionals reviewing a tablet together" width={675} height={478} loading="lazy" decoding="async" onError={()=>setFailed(true)} className="absolute left-0 top-[-3%] h-auto w-[76%] md:bottom-0 md:top-auto md:w-[40.37%]"/>
   <div className="pointer-events-none absolute bottom-0 right-0 aspect-[1672/941] w-[138%] motion-safe:translate-x-(--tech-offset-x) motion-safe:translate-y-(--tech-offset-y) motion-safe:transition-transform motion-safe:duration-500 md:w-full">
    {stageLayers.map(({name,x,y,w,h,alt})=><img key={name} src={`/images/website/technology/stage-${name}.webp`} alt={alt} width={w} height={h} loading="lazy" decoding="async" onError={()=>setFailed(true)} className="absolute h-auto max-w-none" style={{left:`${x/1672*100}%`,top:`${y/941*100}%`,width:`${w/1672*100}%`}}/>)}
   </div>
  </>}
  {failed&&<p className="absolute bottom-5 right-5 left-5 rounded-lg bg-[#092646] p-4 text-sm font-medium text-white lg:left-auto">The platform artwork is unavailable. You can still choose a demo account.</p>}
 </div>;
}

export function TechnologySection(){
 const [chooserOpen,setChooserOpen]=useState(false);
 const chooser=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const closeButton=useRef<HTMLButtonElement>(null);
 function moveLight(event:PointerEvent<HTMLDivElement>){
  if(event.pointerType==='touch'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const {left,top,width,height}=event.currentTarget.getBoundingClientRect();
  const x=(event.clientX-left)/width,y=(event.clientY-top)/height;
  const style=event.currentTarget.style;
  style.setProperty('--tech-light-x',`${x*100}%`);
  style.setProperty('--tech-light-y',`${y*100}%`);
  style.setProperty('--tech-offset-x',`${(x-.5)*10}px`);
  style.setProperty('--tech-offset-y',`${-(1-y)*6}px`);
 }
 function openDemoChooser(){
  const dialog=chooser.current;
  if(!dialog||dialog.open)return;
  dialog.showModal();
  closeButton.current?.focus({preventScroll:true});
  setChooserOpen(true);
 }
 function onChooserClosed(){
  if(chooser.current?.open)return;
  setChooserOpen(false);
  trigger.current?.focus({preventScroll:true});
 }
 return <section id="technology" aria-labelledby="marketing-tech-title" tabIndex={-1} className="border-y border-[#BA9236] bg-[#092646]">
  <div onPointerMove={moveLight} onPointerLeave={event=>{for(const name of ['light-x','light-y','offset-x','offset-y'])event.currentTarget.style.removeProperty(`--tech-${name}`);}} className="mx-auto max-w-[1672px] overflow-hidden [--tech-offset-x:0px] [--tech-offset-y:0px] min-[1120px]:grid min-[1672px]:overflow-visible">
   <div className="relative z-10 bg-[#f8f5f0] px-5 py-8 sm:px-10 min-[1120px]:[grid-area:1/1] min-[1120px]:w-[41%] min-[1120px]:self-start min-[1120px]:bg-transparent min-[1120px]:px-0 min-[1120px]:pt-[8.6%] min-[1120px]:pb-0 min-[1120px]:pl-[3.5%]">
    <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[.15em] text-[#795b16] min-[1120px]:text-[clamp(.875rem,1.43vw,1.5rem)]"><span aria-hidden="true" className="h-0.5 w-7 shrink-0 bg-[#BA9236] min-[1120px]:w-10"/>Technology-driven care</p>
    <h2 id="marketing-tech-title" className="mt-3 font-serif text-[clamp(1.75rem,7.5vw,3.25rem)] font-semibold leading-[1.08] tracking-[-.055em] text-[#092646] min-[1120px]:text-[clamp(2rem,4.16vw,4.35rem)]">Care, connected.<br/>People, empowered.</h2>
    <p className="mt-3 max-w-[43ch] text-base leading-snug text-[#354254] min-[1120px]:text-[clamp(1rem,1.45vw,1.5rem)]">One connected workspace for care professionals, families and facility partners.</p>
    <p className="mt-2 text-sm font-medium text-[#354254] min-[1120px]:text-[clamp(.875rem,1.1vw,1.125rem)]">Platform preview · Sample data only</p>
    <div className="mt-5 min-[1120px]:absolute min-[1120px]:left-[8.5%] min-[1120px]:top-[clamp(1.25rem,2.53vw,2.65rem)] min-[1120px]:mt-0">
     <button type="button" ref={trigger} aria-haspopup="dialog" aria-controls="technology-demo-chooser" aria-expanded={chooserOpen} onClick={openDemoChooser} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg border border-[#efd38d] bg-[#092646] px-4 py-2 text-sm font-bold text-[#f7e1a9] shadow-lg hover:bg-[#173b65] focus-visible:outline-[#efd38d]! sm:px-6">
      View demo account
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>
     </button>
    </div>
   </div>
   <TechnologyArtwork/>
  </div>
  <dialog ref={chooser} id="technology-demo-chooser" aria-labelledby="technology-demo-title" aria-describedby="technology-demo-description" onClose={onChooserClosed} onClick={event=>{if(event.target===event.currentTarget)chooser.current?.close();}} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-[#cbb781] bg-[#F8F6F1] p-0 text-[#092646] shadow-2xl backdrop:bg-[#07182bd9]">
   <div className="p-4 sm:p-6">
    <div className="mb-3 flex items-start justify-between gap-3">
     <div><p className="text-sm font-bold uppercase tracking-[.12em] text-[#795b16]">Sample data only</p><h2 id="technology-demo-title" className="mt-1 font-serif text-2xl font-semibold leading-tight">Explore demo accounts</h2></div>
    <button type="button" ref={closeButton} onClick={()=>chooser.current?.close()} className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[#d5c7a6] bg-white px-3 text-sm font-semibold hover:bg-[#eee8d9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#092646]">Close</button>
    </div>
    <DemoAccountCards descriptionId="technology-demo-description"/>
   </div>
  </dialog>
 </section>;
}
