import { useEffect, useRef } from 'react';
import './workspace-card-motion.css';

export function WorkspaceMotionControls(){
 const host=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const root=host.current?.closest<HTMLElement>('.care-workspace');
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>{
   if(root)root.dataset.cardMotion=preference.matches||document.hidden?'paused':'playing';
  };
  update();preference.addEventListener('change',update);document.addEventListener('visibilitychange',update);
  return()=>{preference.removeEventListener('change',update);document.removeEventListener('visibilitychange',update);if(root)delete root.dataset.cardMotion;};
 },[]);
 return <span ref={host} hidden aria-hidden="true"/>;
}
export function CardWatermark(){
 return <svg className="workspace-card-art pointer-events-none absolute -right-12 -top-16 h-64 w-72 text-[#e7c46a]" viewBox="0 0 300 260" fill="none" aria-hidden="true" focusable="false">
  <g opacity=".18">{[65,95,125].map(r=><circle key={r} cx="180" cy="100" r={r} stroke="currentColor"/>)}</g>
  <path opacity=".14" d="M0 210C95 250 100 10 290 60" stroke="currentColor" strokeWidth="2"/>
  <path className="workspace-card-trace" opacity=".25" pathLength="1" strokeDasharray=".1 .9" d="M0 210C95 250 100 10 290 60" stroke="currentColor" strokeWidth="2"/>
 </svg>;
}
