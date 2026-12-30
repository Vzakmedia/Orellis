import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { AnimatedBrandMark } from '../BrandMark';
import { AppIcon } from '../AppIcon';
import { AppearanceControl } from '../AppearanceControl';

const wrap='mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12';
const button='min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-4';
type WebsitePage='home'|'about'|'facilities'|'careers'|'home-care'|'app'|'privacy'|'terms'|'sms'|'not-found';
export function WebsiteHeader({page='home'}:{page?:WebsitePage}){
 const [open,setOpen]=useState(false),[scrolled,setScrolled]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 const [wordmarkUnavailable,setWordmarkUnavailable]=useState(false);
 const wideNav=useRef<HTMLElement>(null),compactNav=useRef<HTMLElement>(null);
 const [hash,setHash]=useState(()=>window.location.hash);
 useEffect(()=>{
  const update=()=>setScrolled(window.scrollY>8);
  const updateHash=()=>setHash(window.location.hash);
  const wide=window.matchMedia('(min-width: 80rem)');
  let wasWide=wide.matches;
  const syncNavigation=()=>{
   if(wasWide===wide.matches)return;
   wasWide=wide.matches;
   const active=document.activeElement;
   if(wasWide){
    setOpen(false);
    if(active===trigger.current||compactNav.current?.contains(active)){
     const href=active?.getAttribute('href');
     const links=Array.from(wideNav.current?.querySelectorAll('a')??[]);
     (links.find(link=>link.getAttribute('href')===href)??links[0])?.focus();
    }
   }else if(wideNav.current?.contains(active))trigger.current?.focus();
  };
  update();
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('hashchange',updateHash);
  wide.addEventListener('change',syncNavigation);
  window.addEventListener('resize',syncNavigation);
  const initialTarget=document.getElementById(window.location.hash.slice(1));
  const frame=initialTarget?requestAnimationFrame(()=>initialTarget.scrollIntoView()):undefined;
  return()=>{
   window.removeEventListener('scroll',update);
   window.removeEventListener('hashchange',updateHash);
   wide.removeEventListener('change',syncNavigation);
   window.removeEventListener('resize',syncNavigation);
   if(frame!==undefined)cancelAnimationFrame(frame);
  };
 },[]);
 const base=page==='home'?'':'/website';
 const links=[['Facilities','/website/facilities'],['Professionals','/website/careers'],['Home Care','/website/home-care'],['Technology',`${base}#technology`],['About us','/website/about'],['Contact',`${base}#contact`]];
 const [facilitiesLink,professionalsLink,homeCareLink,technologyLink,...remainingLinks]=links;
 const desktopLinks=[technologyLink,facilitiesLink,professionalsLink,homeCareLink,...remainingLinks];
 const current=(href:string)=>href===`/website/${page}`?'page':page==='home'&&href===hash?'location':undefined;
 function followWebsiteLink(event:MouseEvent<HTMLAnchorElement>,href:string){
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const target=href.startsWith('#')?document.getElementById(href.slice(1)):null;
  setOpen(false);
  if(target){
   event.preventDefault();
   if(window.location.hash!==href)window.history.pushState(window.history.state,'',href);
   if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');
   // Wait for the compact menu to collapse before measuring the destination.
   requestAnimationFrame(()=>{
    target.focus({preventScroll:true});
    target.scrollIntoView();
   });
   setHash(href);
  }
 }
 return <>
  <a href="#website-main" onClick={event=>followWebsiteLink(event,'#website-main')} className="sr-only z-50 rounded-lg bg-white p-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to main content</a>
  <header data-scrolled={scrolled} onBlur={event=>{
   if(open&&event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);
  }} className="marketing-header sticky top-0 z-40 border-b border-[#ded8c8] bg-[#F8F6F1] text-[#092646]">
   <div className="mx-auto flex min-h-16 w-full max-w-[1440px] items-center justify-between gap-2 px-4 py-2 sm:min-h-20 sm:px-8 xl:px-12">
    <a href="/website" aria-label="Orellis Group LLC home" aria-current={page==='home'?'page':undefined} className="marketing-wordmark inline-flex min-h-11 shrink-0 items-center rounded-md">
     <span aria-hidden="true" className="flex items-center gap-1">
      {!wordmarkUnavailable&&<AnimatedBrandMark size={56}/>}
      <span className="flex flex-col items-start">
       <span className="flex h-8 items-center">
        {wordmarkUnavailable ? <span className="font-[Georgia,serif] text-2xl leading-none font-bold tracking-wide max-[359px]:text-xl">ORELLIS</span> : <img src="/images/orellis-wordmark-bold.webp" width={520} height={113} alt="" className="h-6 w-auto max-[359px]:h-5" onError={()=>setWordmarkUnavailable(true)}/>}
       </span>
       <span className="font-sans text-sm leading-none font-bold tracking-[.14em] uppercase">Group LLC</span>
      </span>
     </span>
    </a>
   <nav ref={wideNav} aria-label="Main website" className="hidden items-center gap-2 xl:flex">{desktopLinks.map(([label,href])=><a key={href} href={href} aria-current={current(href)} onClick={event=>followWebsiteLink(event,href)} className="inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold hover:bg-[#eee8d9] aria-[current=page]:bg-[#eee8d9] aria-[current=location]:bg-[#eee8d9]">{label}</a>)}</nav>
    <div className="flex shrink-0 items-center gap-2"><AppearanceControl compact /><a href="/workspace" className={`${button} hidden whitespace-nowrap border border-[#092646] hover:bg-white sm:inline-flex`}>Sign in<AppIcon name="arrow" className="!h-4 !w-4"/></a><button type="button" ref={trigger} aria-label={open?'Close website menu':'Open website menu'} aria-expanded={open} aria-controls="website-menu" className={`${button} inline-flex border border-[#cdc5b4] bg-white xl:hidden`} onClick={()=>setOpen(v=>!v)} onKeyDown={e=>{if(e.key==='Escape'&&open)setOpen(false);}}>{open?'Close':'Menu'}</button></div>
   </div>
   <nav ref={compactNav} id="website-menu" hidden={!open} aria-label="Mobile website" className={`${wrap} ${open?'grid':'hidden'} max-h-[calc(100dvh-5rem)] grid-cols-2 gap-2 overflow-y-auto overscroll-contain border-t border-[#ded8c8] py-3 md:grid-cols-3 xl:hidden`} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}}}>{[...links,['Maryland coverage',`${base}#coverage`],['Sign in','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={current(href)} onClick={event=>followWebsiteLink(event,href)} className="flex min-h-12 min-w-0 items-center gap-2 rounded-lg border border-[#ded8c8] bg-white px-2.5 py-2 text-sm font-semibold hover:bg-[#eee8d9] aria-[current=page]:bg-[#eee8d9] aria-[current=location]:bg-[#eee8d9]">{label}<AppIcon name="arrow" className="ml-auto hidden !h-4 !w-4 shrink-0 sm:block"/></a>)}</nav>
  </header>
 </>;
}
export function WebsiteFooter({page='home'}:{page?:WebsitePage}){
 const base=page==='home'?'':'/website';
 return <footer className="bg-[#092646] text-white"><div className={`${wrap} py-10`}><div className="flex flex-wrap items-start justify-between gap-7"><div className="max-w-sm"><p className="font-serif text-xl font-semibold">Orellis Group LLC</p><p className="mt-3 text-sm leading-7 text-slate-200">Better Care. Stronger Workforce.<br/>Healthier Communities.</p></div><nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">{[['Services',`${base}#services`],['Maryland coverage',`${base}#coverage`],['About us','/website/about'],['Privacy','/website/privacy'],['Terms','/website/terms'],['Contact',`${base}#contact`],['About the app','/website/app'],['App sign in','/workspace']].map(([label,href])=><a key={href} href={href} aria-current={href===`/website/${page}`?'page':undefined} className="inline-flex min-h-11 items-center rounded-md text-sm text-slate-100 hover:underline">{label}</a>)}</nav></div><div className="mt-8 flex flex-wrap justify-between gap-4 border-t border-[#39506a] pt-6 text-sm leading-7 text-slate-200"><p>© {new Date().getFullYear()} Orellis Group LLC.</p><p>Maryland healthcare staffing and home care inquiries.</p></div></div></footer>;
}
