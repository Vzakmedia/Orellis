import { useEffect, useRef, useState } from 'react';
import { AnimatedBrandMark } from '../BrandMark';
import { AppIcon } from '../AppIcon';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
type WebsitePage='home'|'about'|'legal'|'sms';
export function WebsiteHeader({page='home'}:{page?:WebsitePage}){
 const [open,setOpen]=useState(false),[scrolled,setScrolled]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const update=()=>setScrolled(window.scrollY>8);
  update();
  window.addEventListener('scroll',update,{passive:true});
  return()=>window.removeEventListener('scroll',update);
 },[]);
 const base=page==='home'?'':'/website';
 const links=[['Facilities',`${base}#facilities`],['Professionals',`${base}#professionals`],['Home Care',`${base}#families`],['Technology',`${base}#technology`],['About us','/website/about'],['Contact',`${base}#contact`]];
 return <>
  <a href="#website-main" className="sr-only z-50 rounded-lg bg-white p-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to main content</a>
  <header data-scrolled={scrolled} className="marketing-header sticky top-0 z-40 border-b border-[#ded8c8] bg-[#F8F6F1] text-[#092646]">
   <div className={`mx-auto flex min-h-20 w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-10 xl:px-16 ${page==='home'?'max-sm:min-h-0 max-sm:px-4 max-sm:py-2':''}`}>
    <a href="/website" aria-label="Orellis Group LLC home" aria-current={page==='home'?'page':undefined} className="marketing-wordmark inline-flex min-h-11 items-center gap-2 rounded-md"><AnimatedBrandMark size={44}/><span><span className="block font-serif text-2xl leading-none font-semibold tracking-[.075em] uppercase">Orellis</span><span className="block text-sm leading-none font-semibold tracking-[.10em] uppercase">Group LLC</span></span></a>
    <nav aria-label="Main website" className="hidden items-center gap-5 xl:gap-7 lg:flex">{links.map(([label,href])=><a key={href} href={href} aria-current={page==='about'&&label==='About us'?'page':undefined} className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold hover:underline hover:decoration-[#BA9236] hover:underline-offset-8 aria-[current=page]:underline">{label}</a>)}</nav>
    <div className="flex flex-wrap items-center gap-2"><a href="/workspace" className={`${button} hidden border border-[#092646] hover:bg-white sm:inline-flex ${page==='home'?'max-sm:hidden':''}`}>Sign in<AppIcon name="arrow" className="!h-4 !w-4"/></a><button type="button" ref={trigger} aria-label={open?'Close website menu':'Open website menu'} aria-expanded={open} aria-controls="website-menu" className={`${button} border border-[#cdc5b4] bg-white lg:hidden`} onClick={()=>setOpen(v=>!v)} onKeyDown={e=>{if(e.key==='Escape'&&open)setOpen(false);}}>{open?'Close':'Menu'}</button></div>
   </div>
   <nav id="website-menu" hidden={!open} aria-label="Mobile website" className={`${wrap} ${open?'grid':'hidden'} max-h-[calc(100dvh-5rem)] gap-1 overflow-y-auto border-t border-[#ded8c8] pb-4 lg:hidden`} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}}}>{[...links,['Maryland coverage',`${base}#coverage`],['Sign in','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={page==='about'&&label==='About us'?'page':undefined} onClick={()=>{setOpen(false);trigger.current?.focus({preventScroll:true});}} className="flex min-h-12 items-center rounded-lg px-2 text-sm font-semibold">{label}<AppIcon name="arrow" className="ml-auto"/></a>)}</nav>
  </header>
 </>;
}
export function WebsiteFooter({page='home'}:{page?:WebsitePage}){
 const base=page==='home'?'':'/website';
 return <footer className="bg-[#092646] text-white"><div className={`${wrap} py-10`}><div className="flex flex-wrap items-start justify-between gap-7"><div className="max-w-sm"><p className="font-serif text-xl font-semibold">Orellis Group LLC</p><p className="mt-3 text-sm leading-7 text-slate-200">Better Care. Stronger Workforce.<br/>Healthier Communities.</p></div><nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">{[['Services',`${base}#services`],['Maryland coverage',`${base}#coverage`],['About us','/website/about'],['SMS consent','/website/sms-consent'],['Privacy','/website/privacy'],['Terms','/website/terms'],['Contact',`${base}#contact`],['App sign in','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={page==='about'&&label==='About us'||page==='sms'&&label==='SMS consent'?'page':undefined} className="inline-flex min-h-11 items-center rounded-md text-sm text-slate-100 hover:underline">{label}</a>)}</nav></div><div className="mt-8 flex flex-wrap justify-between gap-4 border-t border-[#39506a] pt-6 text-sm leading-7 text-slate-200"><p>© {new Date().getFullYear()} Orellis Group LLC.</p><p>Maryland healthcare staffing and home care inquiries.</p></div></div></footer>;
}
