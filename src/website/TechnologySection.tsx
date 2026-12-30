import { useRef, useState, type KeyboardEvent } from 'react';

const assetRoot='/images/website/technology/';
const disclosure='Actual Orellis demo interface. Sample data only; no live clinical records, location tracking or performance metrics shown.';
type Screen={file:string; label:string; alt:string; width:number; height:number};
const roles: {id:string; label:string; description:string; dashboard:string; tasks:string[]; screens:Screen[]}[]=[
 {id:'professionals',label:'Professionals',description:'Find shifts, check your schedule, and see what comes next from your phone or a desktop browser.',dashboard:'Your shift workspace',tasks:['Find available shifts','Review upcoming assignments','Check onboarding steps'],screens:[
  {file:'caregiver-home.webp',label:'Shift summary',alt:'Professional demo home screen with an upcoming shift card and workspace navigation.',width:411,height:831},
  {file:'caregiver-shifts.webp',label:'Shift browsing',alt:'Professional demo shift list with work-setting filters and a confirmed schedule tab.',width:454,height:838},
 ]},
 {id:'facilities',label:'Facilities',description:'Review staffing needs, prepare shift requests, and keep roster and timecard tasks in view.',dashboard:'Your staffing overview',tasks:['Prepare a staffing request','Review the roster','Check timecards'],screens:[
  {file:'facility-overview.webp',label:'Staffing overview',alt:'Facility demo overview with sample coverage indicators and a shift request entry point.',width:441,height:825},
  {file:'facility-request.webp',label:'Staffing request',alt:'Facility demo request form with fields for care setting, role, department, and dates.',width:414,height:832},
  {file:'facility-roster.webp',label:'Roster review',alt:'Facility demo roster with sample clinician records and credential packet statuses.',width:412,height:829},
  {file:'facility-timecard.webp',label:'Timecard review',alt:'Facility demo timecard showing sample entries and the supervisor review form.',width:433,height:818},
 ]},
 {id:'families',label:'Families',description:'See scheduled visits, authorized care updates, and the people on your care team.',dashboard:'Your family workspace',tasks:['Look ahead to the next visit','Review the care checklist','Find your care team'],screens:[
  {file:'family-home.webp',label:'Care overview',alt:'Family demo home screen with a sample care update and a link to the care checklist.',width:405,height:837},
  {file:'family-schedule.webp',label:'Visit schedule',alt:'Family demo schedule with a calendar and sample visits.',width:394,height:812},
  {file:'family-care-log.webp',label:'Care checklist',alt:'Family demo care log with sample visit information and a checklist of care tasks.',width:428,height:834},
  {file:'family-next-visit.webp',label:'Next visit',alt:'Family demo page showing the next sample visit and a supervisory visit card.',width:412,height:828},
  {file:'family-care-team.webp',label:'Care team',alt:'Family demo care team with sample primary and backup care professionals.',width:411,height:820},
  {file:'family-account.webp',label:'Family account',alt:'Family demo account page with a fictional family member profile.',width:422,height:831},
  {file:'family-recipient.webp',label:'Care recipient profile',alt:'Family demo page illustrating a separate care recipient profile.',width:419,height:830},
 ]},
];
const signIn:Screen={file:'workspace-sign-in.webp',label:'Workspace sign-in',alt:'Orellis mobile web sign-in screen with password and email-link options.',width:412,height:836};

function DemoScreen({screen,describedBy}:{screen:Screen;describedBy:string}){
 const [failed,setFailed]=useState(false);
 const src=`${assetRoot}${screen.file}`;
 return <figure aria-describedby={describedBy} className="mx-auto flex w-full min-w-0 max-w-[260px] flex-col gap-2">
  {failed
   ? <p className="grid min-h-32 place-items-center rounded-lg border border-[#ded8c8] bg-white p-4 text-center text-sm text-slate-700">{screen.label} screenshot unavailable.</p>
   : <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`View full-size ${screen.label} screenshot (opens in a new tab)`} className="block min-h-11 rounded-xl">
      <img src={src} width={screen.width} height={screen.height} loading="lazy" decoding="async" alt={screen.alt} onError={()=>setFailed(true)} className="mx-auto block h-auto w-full drop-shadow-[0_16px_18px_#0007]"/>
     </a>}
  <figcaption className="text-center text-sm font-semibold text-[#f4dc9a]">{screen.label} · Mobile web</figcaption>
 </figure>;
}

function DesktopMockup({role}:{role:(typeof roles)[number]}){
 return <figure className="mx-auto w-full max-w-[620px]">
  <div className="overflow-hidden rounded-xl border border-[#54708c] bg-[#f3f5f8] text-[#092646] shadow-xl">
   <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 bg-[#e6ebf2] px-3 py-2 text-sm font-semibold sm:px-4">
    <span aria-hidden="true" className="flex gap-1.5">{[0,1,2].map(dot=><span key={dot} className="size-2 rounded-full bg-[#708397]"/>)}</span><span>Orellis workspace</span><span className="rounded bg-[#f6ecd0] px-2 py-1 text-xs text-[#654b14]">Demo</span>
   </div>
   <div className="grid sm:grid-cols-[9rem_1fr]">
    <div className="bg-[#102b49] px-3 py-3 text-sm font-semibold text-[#f1d695] sm:py-5"><p>{role.label}</p><ul className="mt-4 hidden space-y-3 text-sm font-normal text-white sm:block"><li>Overview</li><li>Activity</li><li>Account</li></ul></div>
    <div className="min-w-0 p-3 sm:p-5">
     <p className="text-xs font-bold uppercase tracking-[.12em] text-[#795b16]">Workspace preview</p>
     <h3 className="mt-1 font-serif text-xl font-semibold sm:text-2xl">{role.dashboard}</h3>
     <div className="mt-3 rounded-lg border border-[#d6deea] bg-white p-3 sm:mt-4">
      <p className="text-sm font-semibold">At a glance</p>
      <ul className="mt-1 divide-y divide-[#e6ebf2]">{role.tasks.map((task,index)=><li key={task} className="flex items-center gap-2 py-2 text-sm"><span aria-hidden="true" className="rounded bg-[#f3eee1] px-1.5 py-1 text-xs font-semibold text-[#795b16]">0{index+1}</span>{task}</li>)}</ul>
     </div>
    </div>
   </div>
  </div>
  <figcaption className="mt-3 text-center text-sm font-semibold text-[#f4dc9a]">Illustrative desktop mockup · Not a live dashboard</figcaption>
 </figure>;
}

export function TechnologySection(){
 const [active,setActive]=useState(0);
 const [device,setDevice]=useState<'mobile'|'desktop'>('mobile');
 const [selected,setSelected]=useState<Record<string,string>>({});
 const [signInOpen,setSignInOpen]=useState(false);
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
 return <section id="technology" aria-labelledby="marketing-tech-title" tabIndex={-1} className="border-y border-[#BA9236] bg-[#092646] text-white">
  <div className="mx-auto w-full max-w-7xl px-5 py-14 sm:px-8 lg:px-12 lg:py-20">
   <div className="grid items-end gap-4 lg:grid-cols-[1.3fr_.7fr] lg:gap-12">
    <div>
     <p className="flex items-center gap-3 text-sm font-semibold uppercase tracking-[.15em] text-[#e6c775]"><span aria-hidden="true" className="h-px w-7 bg-[#BA9236]"/>Technology</p>
     <h2 id="marketing-tech-title" className="mt-4 max-w-[18ch] font-serif text-[clamp(2.125rem,4.5vw,3.75rem)] font-semibold leading-[1.08] tracking-tight">Powered by technology. Driven by people.</h2>
    </div>
    <p className="max-w-md text-base leading-7 text-slate-200 sm:text-lg">One browser-based workspace for healthcare professionals, facility teams, and families. Explore the mobile web dashboards and see how the experience can look on desktop.</p>
   </div>
   <div className="mt-8 rounded-2xl border border-[#48617d] bg-[#102d4d] lg:mt-10">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#48617d] p-3 sm:p-5">
     <div role="tablist" aria-label="Orellis demo workspace roles" className="flex w-full flex-wrap gap-1 sm:w-auto">
      {roles.map((role,index)=><button key={role.id} ref={element=>{tabs.current[index]=element;}} type="button" role="tab" id={`tech-tab-${role.id}`} aria-controls={`tech-panel-${role.id}`} aria-selected={active===index} tabIndex={active===index?0:-1} onClick={()=>setActive(index)} onKeyDown={event=>handleTabKey(event,index)} className="min-h-11 min-w-0 flex-1 rounded-lg px-2 text-sm font-semibold text-white hover:bg-[#254667] aria-selected:bg-[#f0d18a] aria-selected:text-[#092646] sm:px-4">{role.label}</button>)}
     </div>
     <div role="group" aria-label="Device view" className="flex gap-1 rounded-xl border border-[#647e97] p-1">{(['mobile','desktop'] as const).map(view=><button key={view} type="button" aria-pressed={device===view} onClick={()=>setDevice(view)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-white hover:bg-[#254667] aria-pressed:bg-[#e9eef5] aria-pressed:text-[#092646]">{view==='mobile'?'Mobile web':'Desktop'}</button>)}</div>
    </div>
    <p id="tech-demo-disclosure" className="px-4 pt-4 text-sm leading-6 text-[#d8e4ef] sm:px-6">{disclosure}</p>
    {roles.map((role,index)=><div key={role.id} role="tabpanel" id={`tech-panel-${role.id}`} aria-labelledby={`tech-tab-${role.id}`} aria-describedby="tech-demo-disclosure" tabIndex={0} hidden={active!==index} className="rounded-b-2xl p-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#f1d695] sm:p-6">
     <div className="grid gap-5 lg:grid-cols-[.75fr_1.25fr] lg:items-center">
      <div>
       <p className="text-sm font-semibold uppercase tracking-[.14em] text-[#f1d695]">{device==='mobile'?'Mobile web dashboard':'Desktop concept'}</p>
       <p className="mt-2 max-w-sm text-base leading-7 text-white">{role.description}</p>
       {device==='mobile'&&<label className="mt-4 grid max-w-xs gap-2 text-sm font-semibold">Choose a mobile screen<select value={selected[role.id]||role.screens[0].file} onChange={e=>setSelected(prev=>({...prev,[role.id]:e.target.value}))} className="min-h-11 min-w-0 rounded-lg border border-[#b4c2d2] bg-white px-3 text-base text-[#092646]">{role.screens.map(screen=><option key={screen.file} value={screen.file}>{screen.label}</option>)}</select></label>}
      </div>
      <div className="min-w-0 rounded-xl border border-[#48617d] bg-[radial-gradient(ellipse_at_top,#29527a,#0b2039_72%)] p-4 sm:p-6">
       {device==='mobile'?<DemoScreen key={selected[role.id]||role.screens[0].file} screen={role.screens.find(screen=>screen.file===selected[role.id])||role.screens[0]} describedBy="tech-demo-disclosure"/>:<DesktopMockup role={role}/>}
      </div>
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
     <details className="mt-3 border-t border-[#48617d]" onToggle={event=>setSignInOpen(event.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm font-semibold text-[#f3d994]">View the demo sign-in screen</summary>
      <div className="my-2 rounded-xl bg-[#0b2039] p-3 text-white">
       <p id="tech-sign-in-disclosure" className="mb-3 text-sm leading-6 text-slate-200">{disclosure}</p>
       {signInOpen&&<DemoScreen screen={signIn} describedBy="tech-sign-in-disclosure"/>}
      </div>
     </details>
    </div>
   </div>
  </div>
 </section>;
}
