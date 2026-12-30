import { useRef, useState, type KeyboardEvent } from 'react';

const assetRoot='/images/website/technology/';
const disclosure='Actual Orellis demo interface. Sample data only; no live clinical records, location tracking or performance metrics shown.';
type Screen={file:string; label:string; alt:string; width:number; height:number};
const roles: {id:string; label:string; description:string; screens:Screen[]}[]=[
 {id:'professionals',label:'Professionals',description:'Review a sample shift summary and explore the demo shift list.',screens:[
  {file:'caregiver-home.webp',label:'Shift summary',alt:'Professional demo home screen with an upcoming shift card and workspace navigation.',width:411,height:831},
  {file:'caregiver-shifts.webp',label:'Shift browsing',alt:'Professional demo shift list with work-setting filters and a confirmed schedule tab.',width:454,height:838},
 ]},
 {id:'facilities',label:'Facilities',description:'See how a facility team can review a staffing overview, prepare a request, and navigate rosters and timecards in the demo.',screens:[
  {file:'facility-overview.webp',label:'Staffing overview',alt:'Facility demo overview with sample coverage indicators and a shift request entry point.',width:441,height:825},
  {file:'facility-request.webp',label:'Staffing request',alt:'Facility demo request form with fields for care setting, role, department, and dates.',width:414,height:832},
  {file:'facility-roster.webp',label:'Roster review',alt:'Facility demo roster with sample clinician records and credential packet statuses.',width:412,height:829},
  {file:'facility-timecard.webp',label:'Timecard review',alt:'Facility demo timecard showing sample entries and the supervisor review form.',width:433,height:818},
 ]},
 {id:'families',label:'Families',description:'See sample care updates, scheduled visits, and a care checklist from the family view.',screens:[
  {file:'family-home.webp',label:'Care overview',alt:'Family demo home screen with a sample care update and a link to the care checklist.',width:405,height:837},
  {file:'family-schedule.webp',label:'Visit schedule',alt:'Family demo schedule with a calendar and sample visits.',width:394,height:812},
  {file:'family-care-log.webp',label:'Care checklist',alt:'Family demo care log with sample visit information and a checklist of care tasks.',width:428,height:834},
 ]},
];
const signIn:Screen={file:'workspace-sign-in.webp',label:'Workspace sign-in',alt:'Orellis mobile web sign-in screen with password and email-link options.',width:412,height:836};

function DemoScreen({screen,describedBy,index}:{screen:Screen;describedBy:string;index?:number}){
 const [failed,setFailed]=useState(false);
 const src=`${assetRoot}${screen.file}`;
 return <figure aria-describedby={describedBy} className="mx-auto flex w-full min-w-0 max-w-[340px] flex-col gap-3">
  <figcaption className="flex min-h-11 items-center gap-2.5 border-b border-[#e0d4b8] pb-2 text-base font-semibold text-[#092646]">
   {index!==undefined&&<span aria-hidden="true" className="font-serif text-sm text-[#795b16]">{String(index+1).padStart(2,'0')}</span>}
   {screen.label}
  </figcaption>
  {failed
   ? <p className="grid min-h-32 place-items-center rounded-lg border border-[#ded8c8] bg-white p-4 text-center text-sm text-slate-700">{screen.label} screenshot unavailable.</p>
   : <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`View full-size ${screen.label} screenshot (opens in a new tab)`} aria-describedby={describedBy} className="grid min-h-11 place-items-start justify-items-center rounded-xl border border-[#ded8c8] bg-[#f4f4f4] p-1.5 shadow-sm hover:border-[#a88028]">
      <img src={src} width={screen.width} height={screen.height} loading="lazy" decoding="async" alt={screen.alt} onError={()=>setFailed(true)} className="block h-auto max-w-full rounded-lg"/>
     </a>}
 </figure>;
}

export function TechnologySection(){
 const [active,setActive]=useState(0);
 const tabs=useRef<(HTMLButtonElement|null)[]>([]);
 function handleTabKey(event:KeyboardEvent<HTMLButtonElement>,index:number){
  let next:number;
  switch(event.key){
   case 'ArrowRight': next=(index+1)%roles.length; break;
   case 'ArrowLeft': next=(index+roles.length-1)%roles.length; break;
   case 'Home': next=0; break;
   case 'End': next=roles.length-1; break;
   default: return;
  }
  event.preventDefault();
  setActive(next);
  tabs.current[next]?.focus();
 }
 return <section id="technology" aria-labelledby="marketing-tech-title" className="scroll-mt-6 border-2 border-[#BA9236] bg-[#092646] text-white">
  <div className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-8 lg:px-12 lg:py-20">
   <div className="grid items-end gap-4 lg:grid-cols-[1.3fr_.7fr] lg:gap-12">
    <div>
     <p className="flex items-center gap-3 text-sm font-semibold uppercase tracking-[.15em] text-[#e6c775]"><span aria-hidden="true" className="h-px w-7 bg-[#BA9236]"/>Technology</p>
     <h2 id="marketing-tech-title" className="mt-4 max-w-[18ch] font-serif text-[clamp(2.125rem,4.5vw,3.75rem)] font-semibold leading-[1.08] tracking-tight">Powered by technology. Driven by people.</h2>
    </div>
    <p className="max-w-md text-base leading-7 text-slate-200 sm:text-lg">One connected mobile web experience for healthcare professionals, facility teams and families.</p>
   </div>
   <div className="mt-8 rounded-2xl border border-[#BA9236] bg-[#F8F6F1] text-[#092646] lg:mt-10">
    <div className="border-b border-[#ded8c8] px-3 pt-4 sm:px-7 sm:pt-6">
     <p className="mb-3 px-1 text-sm font-semibold uppercase tracking-[.14em] text-[#795b16]">Explore the demo</p>
     <div role="tablist" aria-label="Orellis demo workspace roles" className="grid grid-cols-[minmax(max-content,1.25fr)_minmax(max-content,1fr)_minmax(max-content,1fr)] gap-1 sm:inline-grid sm:min-w-[420px] sm:gap-2">
      {roles.map((role,index)=><button key={role.id} ref={element=>{tabs.current[index]=element;}} type="button" role="tab" id={`tech-tab-${role.id}`} aria-controls={`tech-panel-${role.id}`} aria-selected={active===index} tabIndex={active===index?0:-1} onClick={()=>setActive(index)} onKeyDown={event=>handleTabKey(event,index)} className="min-h-12 min-w-0 rounded-t-lg border-b-2 border-transparent px-1 py-2.5 text-center text-sm font-semibold hover:bg-[#eee8d9] aria-selected:border-[#BA9236] aria-selected:bg-[#092646] aria-selected:text-white sm:px-4">{role.label}</button>)}
     </div>
    </div>
    <p id="tech-demo-disclosure" className="mx-3 mt-4 rounded-lg border border-[#dfd0a9] bg-[#f0eadd] px-3 py-3 text-sm leading-6 text-[#594315] sm:mx-7 sm:px-4">{disclosure}</p>
    {roles.map((role,index)=><div key={role.id} role="tabpanel" id={`tech-panel-${role.id}`} aria-labelledby={`tech-tab-${role.id}`} aria-describedby="tech-demo-disclosure" tabIndex={0} hidden={active!==index} className="rounded-b-2xl px-3 pb-6 pt-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#926914] sm:px-7 sm:pb-8">
     <p className="mb-5 text-sm leading-6 text-slate-700">{role.description}</p>
     <div className={`mx-auto grid gap-x-4 gap-y-6 sm:grid-cols-2 ${role.screens.length===4?'xl:grid-cols-4':role.screens.length===3?'lg:grid-cols-3':'max-w-[700px]'}`}>
      {role.screens.map((screen,screenIndex)=><DemoScreen key={screen.file} screen={screen} index={screenIndex} describedBy="tech-demo-disclosure"/>)}
     </div>
    </div>)}
   </div>
   <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
    <div className="rounded-xl border border-[#48617d] bg-[#112f50] p-5 sm:p-6">
     <h3 className="font-serif text-xl font-semibold">Administration & oversight</h3>
     <p className="mt-2 text-sm leading-7 text-slate-200">Role-based oversight supports authentication, credential workflows, and payroll coordination for authorized staff.</p>
    </div>
    <div className="rounded-xl border border-[#48617d] bg-[#112f50] px-5 pb-4 pt-5 sm:px-6">
     <h3 className="font-serif text-xl font-semibold">Access in your browser</h3>
     <p className="mt-2 text-sm leading-7 text-slate-200">Use the mobile web workspace on iOS, Android, and desktop browsers. No app download is required.</p>
     <details className="mt-3 border-t border-[#48617d]">
      <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold text-[#f3d994]">View the demo sign-in screen</summary>
      <div className="my-2 rounded-xl bg-[#F8F6F1] p-3 text-[#092646]">
       <p id="tech-sign-in-disclosure" className="mb-3 text-sm leading-6 text-slate-700">{disclosure}</p>
       <DemoScreen screen={signIn} describedBy="tech-sign-in-disclosure"/>
      </div>
     </details>
    </div>
   </div>
   <p className="mt-5 text-sm leading-6 text-slate-200">Staffing and home care services remain subject to applicable licensing and scope.</p>
  </div>
 </section>;
}
