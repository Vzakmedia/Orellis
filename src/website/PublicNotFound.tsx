import { AppIcon } from '../AppIcon';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import './homepage.css';

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold';

export function PublicNotFound() {
 return <div className="orellis-website flex min-h-dvh flex-col bg-[#F8F6F1] font-sans text-[#092646]">
  <WebsiteHeader page="not-found"/>
  <main id="website-main" tabIndex={-1} className="mx-auto flex w-full max-w-7xl flex-1 scroll-mt-24 items-center px-5 py-12 sm:px-8 sm:py-20 lg:px-12">
   <section aria-labelledby="not-found-title" className="w-full rounded-2xl border border-[#ded8c8] border-t-4 border-t-[#BA9236] bg-white p-6 sm:p-10 lg:p-14">
    <p className="text-sm font-bold uppercase tracking-[.15em] text-[#795b16]">Error 404</p>
    <h1 id="not-found-title" className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">Page not found</h1>
    <p className="mt-4 max-w-lg text-base leading-7 text-[#354254]">This page may have moved, or the link may be incorrect. Return to the Orellis website or contact us for help finding what you need.</p>
    <div className="mt-7 flex flex-wrap gap-3">
     <a href="/website" className={`${action} bg-[#092646] text-white hover:bg-[#173b65]`}>Back to the website <AppIcon name="arrow" className="!h-4 !w-4"/></a>
     <a href="/website#contact" className={`${action} border border-[#cdc5b4] bg-white hover:bg-[#F8F6F1]`}>Contact Orellis</a>
    </div>
   </section>
  </main>
  <WebsiteFooter page="not-found"/>
 </div>;
}
