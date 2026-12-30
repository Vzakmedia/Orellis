import { useId, useRef, useState } from 'react';

const demoAccounts=[
 {role:'owner',name:'Jordan Ellis',title:'Agency owner',description:'Explore agency oversight, scheduling, and team settings.'},
 {role:'operations',name:'Morgan Reed',title:'Operations manager',description:'Review staffing, provider records, and schedules.'},
 {role:'billing',name:'Taylor Brooks',title:'Billing specialist',description:'Explore sample timecards, invoices, and payroll summaries.'},
];

function ArtworkLight({mobile=false}:{mobile?:boolean}){
 const id=useId();
 return <svg aria-hidden="true" focusable="false" viewBox={mobile?'661 0 1011 941':'0 0 1672 941'} preserveAspectRatio="none" className={`pointer-events-none absolute inset-0 size-full ${mobile?'lg:hidden':'hidden lg:block'}`}>
  <defs>
   <clipPath id={`${id}-sky`}>
    <path d="M550 0H1672V25H1570L1092 60L1086 229L723 239L666 304V215L622 126Z M1640 26H1672V800L1620 777L1555 770L1572 701L1637 362L1638 308Z"/>
   </clipPath>
   <radialGradient id={`${id}-gold`}>
    <stop stopColor="#ffe3ac" stopOpacity=".75"/><stop offset="1" stopColor="#ffe3ac" stopOpacity="0"/>
   </radialGradient>
   <radialGradient id={`${id}-blue`}>
    <stop stopColor="#86bbf6" stopOpacity=".7"/><stop offset="1" stopColor="#86bbf6" stopOpacity="0"/>
   </radialGradient>
  </defs>
  <g clipPath={`url(#${id}-sky)`}>
   <g className="technology-artwork-light">
    <ellipse cx="970" cy="119" rx="430" ry="237" fill={`url(#${id}-gold)`}/>
    <ellipse cx="1636" cy="483" rx="245" ry="393" fill={`url(#${id}-blue)`}/>
   </g>
  </g>
 </svg>;
}

export function TechnologySection(){
 const [imageFailed,setImageFailed]=useState(false);
 const [chooserOpen,setChooserOpen]=useState(false);
 const chooser=useRef<HTMLDialogElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 function openDemoChooser(){
  chooser.current?.showModal();
  chooser.current?.querySelector<HTMLButtonElement>('button')?.focus();
  setChooserOpen(true);
 }
 return <section id="technology" aria-labelledby="marketing-tech-title" tabIndex={-1} className="border-y border-[#BA9236] bg-[#092646]">
  <div className="mx-auto max-w-[1672px]">
   <div className={imageFailed?'bg-[#f8f5f0] px-5 py-9 sm:px-10 lg:py-12':'bg-[#f8f5f0] px-5 py-8 sm:px-10 lg:sr-only'}>
    <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[.15em] text-[#795b16]"><span aria-hidden="true" className="h-px w-7 bg-[#BA9236]"/>Technology-driven care</p>
    <h2 id="marketing-tech-title" className="mt-3 max-w-xl font-serif text-[clamp(2rem,6vw,3.25rem)] font-semibold leading-tight tracking-tight text-[#092646]">Care, connected.<br/>People, empowered.</h2>
    <p className="mt-3 max-w-md text-base leading-6 text-[#354254]">One connected workspace for care professionals, families and facility partners.</p>
    <p className="mt-2 text-sm font-medium text-[#354254]">Platform preview · Sample data only</p>
    {imageFailed&&<p className="mt-4 text-sm text-[#354254]">The platform artwork is unavailable. You can still choose a demo account.</p>}
   </div>
   <div className="technology-artwork relative">
    {!imageFailed&&<><picture className="block">
     <source media="(max-width: 1023px)" srcSet="/images/website/technology-showcase-mobile.webp" width={850} height={791}/>
     <img src="/images/website/technology-showcase.webp" width={1672} height={941} loading="lazy" decoding="async" alt="Illustrative Orellis workspace mockups on a laptop and phone, with healthcare professionals collaborating." className="block h-auto w-full" onError={()=>setImageFailed(true)}/>
    </picture><ArtworkLight/><ArtworkLight mobile/></>}
    <div className={imageFailed?'px-5 py-5':'absolute bottom-4 left-4 sm:bottom-6 sm:left-6 lg:bottom-auto lg:left-[3.5%] lg:top-[4.5%]'}>
     <button type="button" ref={trigger} aria-haspopup="dialog" aria-controls="technology-demo-chooser" aria-expanded={chooserOpen} onClick={openDemoChooser} className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg border border-[#efd38d] bg-[#092646] px-4 py-2 text-sm font-bold text-[#f7e1a9] shadow-lg hover:bg-[#173b65] focus-visible:outline-[#efd38d]! sm:px-6">
      View demo account
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>
     </button>
    </div>
   </div>
  </div>
  <dialog ref={chooser} id="technology-demo-chooser" aria-labelledby="technology-demo-title" aria-describedby="technology-demo-description" onClose={()=>{setChooserOpen(false);trigger.current?.focus({preventScroll:true});}} onClick={event=>{if(event.target===event.currentTarget)chooser.current?.close();}} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-[#cbb781] bg-[#F8F6F1] p-0 text-[#092646] shadow-2xl backdrop:bg-[#07182bd9]">
   <div className="p-4 sm:p-6">
    <div className="flex items-start justify-between gap-3">
     <div><p className="text-sm font-bold uppercase tracking-[.12em] text-[#795b16]">Sample data only</p><h2 id="technology-demo-title" className="mt-1 font-serif text-2xl font-semibold leading-tight">Choose a demo account</h2></div>
     <button type="button" onClick={()=>chooser.current?.close()} className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[#d5c7a6] bg-white px-3 text-sm font-semibold hover:bg-[#eee8d9]">Close</button>
    </div>
    <p id="technology-demo-description" className="mt-2 text-sm leading-6 text-[#354254]">Explore a fictional agency workspace. No sign-in required, and no live records are connected.</p>
    <ul className="mt-4 grid gap-2">
     {demoAccounts.map(account=><li key={account.role}><a href={`/agencies/demo?role=${account.role}`} className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-3 rounded-xl border border-[#d5c7a6] bg-white p-3 hover:bg-[#f1ead9]">
      <span><span className="block text-base font-bold">{account.title}</span><span className="mt-0.5 block text-sm leading-5 text-[#354254]">{account.name} · {account.description}</span></span><span aria-hidden="true" className="text-lg leading-none text-[#795b16]">→</span>
     </a></li>)}
    </ul>
   </div>
  </dialog>
 </section>;
}
