import { AppIcon } from '../AppIcon';
import { AnimatedBrandMark } from '../BrandMark';
import { useBackend } from '../lib/backend';
import { PublicWebsiteLink } from './PublicWebsiteLink';

export type WorkspaceDestination<T extends string> = {value:T;label:string;icon:string;count?:number};
export function WorkspaceNavigation<T extends string>({items,active,onNavigate,name,role,onSupport,onExit}:{items:WorkspaceDestination<T>[];active:T;onNavigate:(value:T)=>void;name:string;role:string;onSupport:()=>void;onExit:()=>void}){
 const cloud=useBackend(),live=cloud.mode==='live';
 function navigate(value:T){
  onNavigate(value);
  requestAnimationFrame(()=>{
   const content=document.querySelector<HTMLElement>('.workspace-content');
   const target=content?.querySelector<HTMLElement>('h1')||content;
   target?.setAttribute('tabindex','-1');target?.focus({preventScroll:true});
  });
 }
 return <aside className="workspace-sidebar hidden min-h-0 flex-col overflow-y-auto border-r border-[#233e5d] bg-navy text-white xl:flex">
  <PublicWebsiteLink aria-label="Orellis Care Partners website" className="mx-5 mt-6 flex min-h-14 items-center rounded-lg focus-visible:ring-2 focus-visible:ring-[#e5c876]"><AnimatedBrandMark size={64}/></PublicWebsiteLink>
  <div className="mx-5 mb-5 mt-8 rounded-xl border border-[#39516d] bg-[#142e4c] p-3"><p className="text-sm font-semibold">{role}</p><p className="mt-2 text-sm leading-6 text-slate-200">{live?'Your shared care workspace':'Demo workspace · Sample data'}</p></div>
  <nav aria-label="Desktop workspace navigation" className="space-y-2 px-3">{items.map(item=><button type="button" key={item.value} aria-current={active===item.value?'page':undefined} onClick={()=>navigate(item.value)} className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c876] focus-visible:ring-offset-2 focus-visible:ring-offset-navy ${active===item.value?'bg-[#f0dfad] text-navy':'text-slate-100 hover:bg-[#1a3859]'}`}><AppIcon name={item.icon}/><span className="min-w-0 flex-1">{item.label}</span>{!!item.count&&<span className={`rounded-md px-2 py-1 text-xs ${active===item.value?'bg-navy text-white':'bg-white text-navy'}`}>{item.count}</span>}</button>)}</nav>
  <div className="mt-auto space-y-3 px-5 pb-5 pt-8">
   <div className="rounded-xl border border-[#39516d] p-3"><p className="flex items-center gap-2 text-sm font-semibold"><AppIcon name={live?'lock':'file'} className="!h-4 !w-4"/>{live?'Secure shared account':'Local demo only'}</p><p className="mt-2 text-sm leading-6 text-slate-200">{live?'Web and mobile use the same authorized records.':'Preview actions do not change live records.'}</p></div>
   <button type="button" onClick={onSupport} className="flex min-h-11 w-full items-center gap-3 rounded-lg text-left text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[#e5c876]"><AppIcon name="phone"/>Agency support</button>
   <PublicWebsiteLink className="flex min-h-11 items-center gap-3 rounded-lg text-sm text-slate-100 focus-visible:ring-2 focus-visible:ring-[#e5c876]"><AppIcon name="Home"/>Public website<AppIcon name="arrow" className="ml-auto !h-4 !w-4"/></PublicWebsiteLink>
   <div className="border-t border-[#39516d] pt-4"><p className="break-words text-sm font-semibold">{name}</p><button type="button" onClick={onExit} className="mt-1 flex min-h-11 items-center gap-2 rounded-lg text-sm text-slate-200 underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-[#e5c876]">{live?'Sign out':'Switch demo account'}<AppIcon name="arrow" className="!h-4 !w-4"/></button></div>
  </div>
 </aside>;
}
export function WorkspacePageHeading({section,role}:{section:string;role:string}){
 return <div className="mb-7 hidden items-center justify-between gap-4 border-b border-slate-200 pb-5 xl:flex"><div><p className="text-sm text-slate-600">{role}<span className="mx-2" aria-hidden="true">/</span><span className="font-semibold text-navy">{section}</span></p><p className="mt-2 text-sm text-slate-600">Your people. Your work. One connected workspace.</p></div><PublicWebsiteLink className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-navy focus-visible:ring-2 focus-visible:ring-[#946e14]">Visit website<AppIcon name="arrow" className="!h-4 !w-4"/></PublicWebsiteLink></div>;
}
