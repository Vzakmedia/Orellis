import { useState } from 'react';

export function TechnologySection(){
 const [imageFailed,setImageFailed]=useState(false);
 return <section id="technology" aria-labelledby="marketing-tech-title" tabIndex={-1} className="border-y border-[#BA9236] bg-[#092646]">
  <div className="mx-auto max-w-[1672px]">
   <div className={imageFailed?'bg-[#f8f5f0] px-5 py-9 sm:px-10 lg:py-12':'bg-[#f8f5f0] px-5 py-8 sm:px-10 lg:sr-only'}>
    <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[.15em] text-[#795b16]"><span aria-hidden="true" className="h-px w-7 bg-[#BA9236]"/>Technology-driven care</p>
    <h2 id="marketing-tech-title" className="mt-3 max-w-xl font-serif text-[clamp(2rem,6vw,3.25rem)] font-semibold leading-tight tracking-tight text-[#092646]">Care, connected.<br/>People, empowered.</h2>
    <p className="mt-3 max-w-md text-base leading-6 text-[#354254]">One connected workspace for care professionals, families and facility partners.</p>
    <p className="mt-2 text-sm font-medium text-[#354254]">Platform preview · Sample data only</p>
    {imageFailed&&<p className="mt-4 text-sm text-[#354254]">The platform artwork is unavailable. You can still view the demo account below.</p>}
   </div>
   {!imageFailed&&<picture className="block">
    <source media="(max-width: 1023px)" srcSet="/images/website/technology-showcase-mobile.webp" width={850} height={791}/>
    <img src="/images/website/technology-showcase.webp" width={1672} height={941} loading="lazy" decoding="async" alt="Illustrative Orellis workspace mockups on a laptop and phone, with healthcare professionals collaborating." className="block h-auto w-full" onError={()=>setImageFailed(true)}/>
   </picture>}
   <div className="flex justify-center border-t border-[#BA9236] px-5 py-5 sm:py-6">
    <a href="/agencies/demo" className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-[#efd38d] px-6 py-2 text-sm font-bold text-[#092646] hover:bg-[#f7e1a9] focus-visible:outline-[#efd38d]!">
     View demo account
     <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>
    </a>
   </div>
  </div>
 </section>;
}
