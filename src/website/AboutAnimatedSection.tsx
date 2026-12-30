import { useEffect, useState, type ReactNode } from 'react';

export function AboutAnimatedSection({variant,id,children}:{variant:'hero'|'values';id?:string;children:ReactNode}){
 const [reduced,setReduced]=useState(false),[visible,setVisible]=useState(true);
 useEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(preference.matches),visibility=()=>setVisible(!document.hidden);
  update();visibility();preference.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 return <section id={id} className={`about-animated-section about-background-${variant} relative isolate overflow-hidden ${variant==='hero'?'bg-[#06203b] text-[#fbf8f1]':'bg-navy text-white'}`} data-motion={reduced||!visible?'paused':'playing'}>
  <div aria-hidden="true" className="about-background-art pointer-events-none absolute inset-0">
   <div className="about-background-glow absolute -inset-20"/>
   {variant==='hero'?<svg className="absolute -top-6 left-0 h-auto w-[min(88%,34rem)] lg:w-[33%]" viewBox="0 0 550 320" focusable="false">
    <path className="about-background-rings" fill="currentColor" d="M70 226C232 110 409 34 483 46C559 59 485 177 176 310C360 222 475 139 486 89C499 27 310 73 70 226Z"/>
   </svg>:<svg className="absolute inset-0 h-full w-full" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" focusable="false" fill="none">
    <g className="about-background-rings" stroke="currentColor">
     {[250,340,430].map(r=><circle key={r} cx="1190" cy="300" r={r}/>)}
    </g>
    <g className="about-background-ribbon" stroke="currentColor" strokeWidth="1.5">
     <path d="M-150 700C200 280 480 1050 900 540S1350 80 1600 220"/>
     <path d="M-150 730C200 310 480 1080 900 570S1350 110 1600 250"/>
     <path className="about-background-trace" pathLength="1" strokeWidth="3" strokeDasharray=".08 .92" d="M-150 700C200 280 480 1050 900 540S1350 80 1600 220"/>
    </g>
   </svg>}
  </div>
  <div className={variant==='values'?'relative z-10':undefined}>{children}</div>
 </section>;
}
