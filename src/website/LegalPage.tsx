import { useEffect } from 'react';
import { WebsiteFooter, WebsiteHeader } from './WebsiteChrome';
import './homepage.css';

const wrap='mx-auto w-full max-w-4xl px-5 sm:px-8 lg:px-12';
const section='rounded-2xl border border-[#ded8c8] bg-white p-6 sm:p-8';

export function LegalPage({kind}:{kind:'privacy'|'terms'}){
 const privacy=kind==='privacy';
 const title=privacy?'Privacy notice':'Terms & Conditions';
 useEffect(()=>{const previous=document.title;document.title=`${title} | Orellis Care Partners`;return()=>{document.title=previous;};},[title]);
 return <div className="orellis-website min-h-dvh bg-[#faf9f5] font-sans text-navy">
  <WebsiteHeader page="legal"/>
  <main id="website-main" className={`${wrap} py-12 sm:py-16`}>
   <nav aria-label="Breadcrumb" className="mb-6 text-sm text-slate-600"><a href="/website" className="underline decoration-[#C59B27] underline-offset-4">Home</a><span aria-hidden="true"> / </span><span aria-current="page">{title}</span></nav>
   <p className="text-sm font-semibold uppercase tracking-[.14em] text-[#795b16]">Orellis Care Partners, LLC</p>
   <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
   <p className="mt-5 max-w-3xl text-base leading-8 text-slate-700">This operational notice describes the website and workspace. It is not a statement that organizational legal or privacy review is complete.</p>
   <div className="mt-10 space-y-5">
    {privacy?<>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">Information and purpose</h2><p className="mt-4 text-sm leading-7 text-slate-700">The public website does not require an account. If you submit a general inquiry, Orellis stores your name, reply email, inquiry category, message, submission status, and a pseudonymous abuse-prevention fingerprint so the request can be reviewed and duplicate or excessive submissions can be limited. Private workspace access uses an agency-assigned account.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">Email and enquiries</h2><p className="mt-4 text-sm leading-7 text-slate-700">Authorized staff review inquiries in the admin inbox. Staff alerts omit the visitor’s contact details and message. Staff may send a reply to the email address you provide. Orellis does not send SMS notifications through this website or workspace.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">Choices and contact</h2><p className="mt-4 text-sm leading-7 text-slate-700">For privacy questions, use the agency-published contact information on the Orellis website or the contact details in your service or employment agreement. Do not send medical details through ordinary email.</p></section>
    </>:<>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">1. Acceptance and scope</h2><p className="mt-4 text-sm leading-7 text-slate-700">These Terms & Conditions apply to the Orellis Care Partners public website and authenticated workspace. By using them, you agree to use them lawfully and in accordance with these terms. If you do not agree, do not use the website or workspace.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">2. Website and workspace use</h2><p className="mt-4 text-sm leading-7 text-slate-700">Public information supports general inquiries only. It does not confirm care, staffing, availability, eligibility, appointments, assignments, or response times. Authorized workspace access is personal. Keep your credentials confidential, use your own assigned account, and promptly report suspected unauthorized access through the agency-published contact information.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">3. Your account information</h2><p className="mt-4 text-sm leading-7 text-slate-700">Provide accurate account information and only submit contact details that you control or have authority to use. Information is handled as described in the <a href="/website/privacy" className="font-semibold underline decoration-[#C59B27] underline-offset-4">Privacy notice</a>.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">4. Safety and medical limitations</h2><p className="mt-4 text-sm leading-7 text-slate-700">The website and workspace are not emergency, continuous-monitoring, or medical-advice services. Do not use them to report urgent symptoms, request emergency assistance, or replace instructions from a qualified healthcare professional. Call 911 for emergencies and follow the emergency procedures provided by your care organization or facility.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">5. Availability and changes</h2><p className="mt-4 text-sm leading-7 text-slate-700">Website and workspace availability may be interrupted by maintenance, connectivity, or circumstances outside Orellis control. Email delivery and response times are not guaranteed. Orellis may update these terms or modify or discontinue a feature. Material changes should be reviewed before continued production use.</p></section>
     <section className={section}><h2 className="font-serif text-2xl font-semibold">6. Contact</h2><p className="mt-4 text-sm leading-7 text-slate-700">For questions about these terms or account access, use the current agency-published information in the <a href="/website#contact" className="font-semibold underline decoration-[#C59B27] underline-offset-4">public contact section</a>. Do not include diagnoses, medical records, or other sensitive health information in ordinary email.</p></section>
    </>}
   </div>
   <p className="mt-8 text-sm leading-7 text-slate-600">Questions? Visit the <a href="/website#contact" className="font-semibold underline decoration-[#C59B27] underline-offset-4">public contact section</a> for current agency-published contact information.</p>
  </main>
  <WebsiteFooter page="legal"/>
 </div>;
}
