import { useState } from 'react';
import { AppIcon } from './AppIcon';
import type { AccountRole } from './lib/backend';

const demoStaffAccounts=[
 {role:'family',title:'Client / Family',name:'Eleanor Vance',portrait:'eleanor'},
 {role:'facility_don',title:'Facility DON / account manager',name:'Marcus Sterling, BSN, RN',portrait:'marcus'},
 {role:'caregiver_cna',title:'Home Care CNA',name:'Amara Okafor, CNA',portrait:'amara'},
 {role:'clinician_rn',title:'Per-Diem RN',name:'David Mensah, BSN, RN',portrait:'david'},
] as const satisfies ReadonlyArray<{role:AccountRole;title:string;name:string;portrait:string}>;

const agencyAccounts=[
 {role:'owner',title:'Agency Owner',name:'Jordan Ellis',scope:'Explore every agency demo function'},
 {role:'operations',title:'Operations Manager',name:'Morgan Reed',scope:'Directory, staffing, timecards & credential review'},
 {role:'billing',title:'Billing Specialist',name:'Taylor Brooks',scope:'Invoices, payroll export & subscription preview'},
];

const focus='focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#946e14] focus-visible:ring-offset-2';

function DemoPortrait({name,portrait}:{name:string;portrait:string}){
 const [failed,setFailed]=useState(false);
 return <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full border border-[#d8cba9] bg-[#f0ecdf] text-sm font-semibold text-navy">
  {failed?name.split(/[\s,]+/).slice(0,2).map(part=>part[0]).join(''):<img src={`/images/website/demo-${portrait}-thumb.webp`} width={48} height={48} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={()=>setFailed(true)}/>}
 </span>;
}

export function DemoAccountCards({descriptionId}:{descriptionId?:string}){
 return <>
  <p id={descriptionId} className="mb-5 text-sm leading-7 text-slate-600">Choose a role to explore a fictional workspace. No password is needed. Each demo opens in a separate tab and does not change your live sign-in. Do not enter real personal or health information.</p>
  <div className="grid gap-3 sm:grid-cols-2">{demoStaffAccounts.map(account=>
   <a key={account.role} href={`/demo?role=${account.role}`} target="_blank" rel="noopener noreferrer" className={`flex min-h-28 min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 hover:border-[#946e14] sm:p-4 ${focus}`}>
    <DemoPortrait name={account.name} portrait={account.portrait}/>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{account.title}</span><span className="mt-1 block text-sm text-slate-600">{account.name}</span><span className="mt-1 block text-xs font-semibold text-[#795b0c]">DEMO · NEW TAB</span></span>
    <AppIcon name="arrow" className="!h-4 !w-4"/>
   </a>
  )}</div>
  <h3 className="mb-3 mt-7 font-serif text-xl font-semibold">Staffing agency demos</h3>
  <p className="mb-4 text-sm leading-7 text-slate-600">Explore connected sample directories, scheduling, timecards, credentials, invoices, payroll, subscriptions, and team settings. These workflows are simulations, not live tenant services.</p>
  <div className="grid gap-3">{agencyAccounts.map(item=>
   <a key={item.role} href={`/agencies/demo?role=${item.role}`} target="_blank" rel="noopener noreferrer" className={`flex min-h-20 items-center gap-3 rounded-2xl border border-[#ddcd9b] bg-[#fcf9ef] p-3 hover:border-[#946e14] sm:p-4 ${focus}`}>
    <AppIcon name="Home"/>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.title} · {item.name}</span><span className="mt-1 block text-sm text-slate-600">{item.scope}</span><span className="mt-1 block text-xs font-semibold text-[#795b0c]">DEMO · NEW TAB</span></span>
    <AppIcon name="arrow" className="!h-4 !w-4"/>
   </a>
  )}</div>
 </>;
}
