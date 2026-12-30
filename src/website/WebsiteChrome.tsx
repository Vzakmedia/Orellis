import { useRef, useState } from 'react';
import { AnimatedBrandMark } from '../BrandMark';
import { AppIcon } from '../AppIcon';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
type WebsitePage='home'|'about'|'legal'|'sms';
export function WebsiteHeader({page='home'}:{page?:WebsitePage}){
 const [open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 const base=page==='home'?'':'/website';
 const links=[['Home','/website'],['Our services',`${base}#services`],['Maryland coverage',`${base}#coverage`],['About us','/website/about']];
 return <>
  <a href="#website-main" className="sr-only z-50 rounded-lg bg-white p-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to main content</a>
  <div className="border-b border-[#253f5d] bg-navy text-[#f1e5c6]"><div className={`${wrap} flex flex-wrap items-center justify-between gap-x-4 py-2 text-sm leading-6`}><p>Serving communities across Maryland.</p><a href="/workspace" className="inline-flex min-h-11 items-center gap-2 rounded-lg font-semibold underline decoration-[#a98735] underline-offset-4">Already with Orellis? Sign in<AppIcon name="arrow" className="!h-4 !w-4"/></a></div></div>
  <header className="relative z-40 border-b border-[#ded8c8] bg-[#faf9f5]">
   <div className={`${wrap} flex min-h-24 flex-wrap items-center justify-between gap-3 py-3`}>
    <a href="/website" aria-label="Orellis Care Partners home" className="inline-flex min-h-11 items-center rounded-lg"><AnimatedBrandMark size={64}/></a>
    <nav aria-label="Main website" className="hidden items-center gap-5 xl:gap-7 lg:flex">{links.map(([label,href])=><a key={href} href={href} aria-current={(page==='about'&&label==='About us'||page==='home'&&label==='Home')?'page':undefined} className={`inline-flex min-h-11 items-center rounded-lg text-sm font-semibold ${page==='about'&&label==='About us'?'text-[#795b16] underline decoration-[#c59b27] underline-offset-8':''}`}>{label}</a>)}</nav>
    <div className="flex items-center gap-2"><a href={`${base}#contact`} className={`${button} hidden bg-navy text-white sm:inline-flex`}>Let’s connect<AppIcon name="arrow"/></a><button type="button" ref={trigger} aria-label={open?'Close website menu':'Open website menu'} aria-expanded={open} aria-controls="website-menu" className={`${button} border border-[#cdc5b4] bg-white text-navy lg:hidden`} onClick={()=>setOpen(v=>!v)}> {open?'Close':'Menu'}</button></div>
   </div>
   {open&&<nav id="website-menu" aria-label="Mobile website" className={`${wrap} grid gap-1 border-t border-[#ded8c8] pb-4 lg:hidden`} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}}}>{[...links,['Contact Orellis',`${base}#contact`],['Open your workspace','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={page==='about'&&label==='About us'?'page':undefined} onClick={()=>setOpen(false)} className="flex min-h-12 items-center rounded-lg px-2 text-sm font-semibold">{label}<AppIcon name="arrow" className="ml-auto"/></a>)}</nav>}
  </header>
 </>;
}
export function WebsiteFooter({page='home'}:{page?:WebsitePage}){
 const base=page==='home'?'':'/website';
 return <footer className="bg-navy text-white"><div className={`${wrap} py-10`}><div className="flex flex-wrap items-start justify-between gap-7"><div className="max-w-sm"><p className="font-serif text-xl font-semibold">Orellis Care Partners</p><p className="mt-3 text-sm leading-7 text-slate-200">Better Care. Stronger Workforce.<br/>Healthier Communities.</p></div><nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">{[['Services',`${base}#services`],['About us','/website/about'],['SMS consent','/website/sms-consent'],['Privacy','/website/privacy'],['Terms','/website/terms'],['Contact',`${base}#contact`],['App sign in','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={page==='about'&&label==='About us'||page==='sms'&&label==='SMS consent'?'page':undefined} className="inline-flex min-h-11 items-center rounded-lg text-sm text-slate-100">{label}</a>)}</nav></div><div className="mt-8 flex flex-wrap justify-between gap-4 border-t border-[#39506a] pt-6 text-sm leading-7 text-slate-200"><p>© {new Date().getFullYear()} Orellis Care Partners, LLC.</p><p>Serving communities across Maryland.</p></div></div></footer>;
}
