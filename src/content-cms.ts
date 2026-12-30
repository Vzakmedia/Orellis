export type CmsDocumentKey = 'website.home' | 'website.about' | 'app.welcome';
export type CmsBlockType = 'hero' | 'text' | 'text_cta' | 'message';
export type CmsFields = Record<string, string>;
export type CmsSection = { key: string; type: CmsBlockType; visible: boolean; order: number; fields: CmsFields };
export type CmsDocument = { sections: CmsSection[] };
export type CmsMedia = { id: string; path: string; alt: string; mime_type?: string; size_bytes?: number };

export type CmsBlockDefinition = {
 key: string;
 label: string;
 type: CmsBlockType;
 fields: { key: string; label: string; multiline?: boolean; href?: boolean; image?: boolean; max?: number }[];
 defaults: CmsFields;
};

export const cmsDefinitions: Record<CmsDocumentKey, { label: string; description: string; blocks: CmsBlockDefinition[] }> = {
 'website.home': {
  label: 'Website · Home',
  description: 'Homepage hero, service introduction, approach, coverage and workspace callout.',
  blocks: [
   {key:'hero',label:'Hero',type:'hero',fields:[
    {key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Headline',max:180},{key:'accent',label:'Highlighted words',max:80},
    {key:'body',label:'Introduction',multiline:true,max:1200},{key:'primary_label',label:'Primary action label',max:80},{key:'primary_href',label:'Primary action link',href:true,max:300},
    {key:'secondary_label',label:'Secondary action label',max:80},{key:'secondary_href',label:'Secondary action link',href:true,max:300},
    {key:'image_id',label:'Hero image',image:true},{key:'image_alt',label:'Image description',multiline:true,max:300},
   ],defaults:{eyebrow:'A more human kind of care',title:'At the heart of better care.',accent:'better care.',body:'Life is better with the right people beside you. Thoughtful care, dedicated professionals, and stronger teams—connected across Maryland.',primary_label:'Find care & support',primary_href:'#services',secondary_label:'Grow your care career',secondary_href:'#professionals',image_id:'',image_alt:'Illustrative AI-created image of a care professional sharing a warm conversation with an older woman at home'}},
   {key:'services_intro',label:'Services introduction',type:'text',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:220},{key:'body',label:'Introduction',multiline:true,max:1200}],defaults:{eyebrow:'A place for you',title:'Different needs. The same human approach.',body:'Whether you’re looking for support or ready to offer it, let’s start with a conversation.'}},
   {key:'approach',label:'Orellis approach',type:'text_cta',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:220},{key:'body',label:'Body',multiline:true,max:1600},{key:'cta_label',label:'Action label',max:80},{key:'cta_href',label:'Action link',href:true,max:300}],defaults:{eyebrow:'The Orellis approach',title:'Behind every care need, there’s a person.',body:'We believe the best place to begin is by listening. To the family looking for guidance. To the facility building a stronger team. To the professional who wants their work to matter.',cta_label:'Get to know Orellis',cta_href:'#contact'}},
   {key:'coverage',label:'Maryland coverage',type:'text_cta',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:220},{key:'body',label:'Body',multiline:true,max:1600},{key:'note',label:'Availability note',multiline:true,max:1200},{key:'cta_label',label:'Action label',max:80},{key:'cta_href',label:'Action link',href:true,max:300}],defaults:{eyebrow:'Maryland, together',title:'One state. Every community matters.',body:'From Western Maryland to the Eastern Shore, we welcome inquiries from all 23 counties and Baltimore City.',note:'This is our statewide inquiry area, not a live staffing map. Contact us to confirm service and staff availability in your community.',cta_label:'Ask about your community',cta_href:'#contact'}},
   {key:'workspace',label:'Workspace callout',type:'text_cta',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:220},{key:'body',label:'Body',multiline:true,max:1600},{key:'cta_label',label:'Action label',max:80},{key:'cta_href',label:'Action link',href:true,max:300}],defaults:{eyebrow:'Already connected?',title:'Your Orellis workspace is here.',body:'Use your agency-assigned account on the web or mobile for the same authorized schedule, care records, and facility tools. No download is needed.',cta_label:'Sign in to your workspace',cta_href:'/workspace'}},
  ],
 },
 'website.about': {
  label: 'Website · About',
  description: 'About-page hero, story and final public call to action.',
  blocks: [
   {key:'hero',label:'Hero',type:'hero',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Headline',max:240},{key:'accent',label:'Highlighted words',max:100},{key:'body',label:'Introduction',multiline:true,max:1800},{key:'cta_label',label:'Action label',max:80},{key:'cta_href',label:'Action link',href:true,max:300},{key:'image_id',label:'Hero image',image:true},{key:'image_alt',label:'Image description',multiline:true,max:300}],defaults:{eyebrow:'About Orellis Care Partners • Serving Maryland',title:'Better Care. Stronger Workforce. Healthier Communities.',accent:'Stronger Workforce.',body:'Orellis Care Partners, LLC is a Maryland healthcare organization uniting compassionate, RN-supervised in-home care for families with reliable, audit-ready clinical staffing for hospitals, skilled nursing facilities, and assisted living communities—proudly serving Maryland.',cta_label:'Discover our story',cta_href:'#our-story',image_id:'',image_alt:'Stock portrait of a healthcare professional outdoors; not an Orellis employee'}},
   {key:'story',label:'Story and mission',type:'text',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:220},{key:'body',label:'First paragraph',multiline:true,max:2500},{key:'body_secondary',label:'Second paragraph',multiline:true,max:2500},{key:'quote',label:'Callout',multiline:true,max:600}],defaults:{eyebrow:'Our story & mission',title:'Two needs. One standard of care.',body:'Families navigating aging or post-hospital recovery deserve dependable care at home—and healthcare facilities deserve clinical staffing partners who never compromise on credentialing or safety. Orellis Care Partners, LLC was established to deliver both under one unified standard of clinical accountability, transparency, and respect.',body_secondary:'Through our two specialized divisions—Orellis Home Care and Orellis Healthcare Staffing—we support older adults aging in place, individuals recovering from surgery or illness, and healthcare facilities serving Maryland. Every care plan and every shift is backed by Registered Nurse oversight, primary-source credential verification, and real-time digital transparency.',quote:'Clinical accountability. Transparency. Respect.'}},
   {key:'final_cta',label:'Final call to action',type:'text_cta',fields:[{key:'eyebrow',label:'Eyebrow',max:120},{key:'title',label:'Heading',max:240},{key:'body',label:'Body',multiline:true,max:1600},{key:'primary_label',label:'Primary action label',max:100},{key:'primary_href',label:'Primary action link',href:true,max:300},{key:'secondary_label',label:'Secondary action label',max:100},{key:'secondary_href',label:'Secondary action link',href:true,max:300},{key:'note',label:'Important note',multiline:true,max:1200}],defaults:{eyebrow:'Your next step starts here',title:'Ready to Experience a Higher Standard of Care and Staffing?',body:'Whether you are arranging safe in-home support for a loved one or securing credentialed nursing coverage for your facility, our Maryland clinical coordination team is available 24/7.',primary_label:'Schedule a Free Home Care Assessment',primary_href:'/website?inquiry=home-care#contact',secondary_label:'Request Facility Staffing Coverage',secondary_href:'/website?inquiry=facility-staffing#contact',note:'These links open the agency contact section to begin your inquiry. No appointment, staffing assignment, or response time is confirmed by this website. For a medical emergency, call 911.'}},
  ],
 },
 'app.welcome': {
  label: 'App · Welcome',
  description: 'A public welcome message and safe sign-in action. This does not send a push notification.',
  blocks: [{key:'welcome',label:'Welcome message',type:'message',fields:[{key:'title',label:'Heading',max:150},{key:'body',label:'Message',multiline:true,max:3000},{key:'cta_label',label:'Action label',max:80},{key:'cta_href',label:'Action link',href:true,max:300}],defaults:{title:'Welcome to Orellis',body:'Use your agency-assigned account to open your authorized workspace.',cta_label:'Open your workspace',cta_href:'/workspace'}}],
 },
};

export function defaultCmsDocument(key: CmsDocumentKey): CmsDocument {
 return {sections: cmsDefinitions[key].blocks.map((block,index)=>({key:block.key,type:block.type,visible:true,order:index,fields:{...block.defaults}}))};
}

const keys = Object.keys(cmsDefinitions) as CmsDocumentKey[];
export function isCmsDocumentKey(value: unknown): value is CmsDocumentKey { return typeof value === 'string' && keys.includes(value as CmsDocumentKey); }
export function safeCmsHref(value: string): string {
 const href=value.trim();
 return /^(#[a-z0-9_-]+|\/(?:website(?:\/about)?|workspace|agencies)(?:[/?#][^\s]*)?)$/i.test(href)?href:'#';
}
export function parseCmsDocument(key: CmsDocumentKey, value: unknown): CmsDocument {
 const fallback=defaultCmsDocument(key);
 if(!value||typeof value!=='object'||Array.isArray(value)||!Array.isArray((value as {sections?:unknown}).sections))return fallback;
 const source=(value as {sections:unknown[]}).sections;
 return {sections:cmsDefinitions[key].blocks.map((definition,index)=>{
  const candidate=source.find(row=>!!row&&typeof row==='object'&&!Array.isArray(row)&&(row as {key?:unknown}).key===definition.key) as Record<string,unknown>|undefined;
  const rawFields=candidate?.fields&&typeof candidate.fields==='object'&&!Array.isArray(candidate.fields)?candidate.fields as Record<string,unknown>:{};
  const fields=Object.fromEntries(definition.fields.map(field=>{
   const raw=typeof rawFields[field.key]==='string'?String(rawFields[field.key]).slice(0,field.max||300):definition.defaults[field.key]||'';
   return [field.key,field.href?safeCmsHref(raw):raw];
  }));
  return {key:definition.key,type:definition.type,visible:typeof candidate?.visible==='boolean'?candidate.visible:true,order:Number.isInteger(candidate?.order)?Math.max(0,Math.min(100,Number(candidate?.order))):index,fields};
 }).sort((a,b)=>a.order-b.order)};
}
export function cmsSection(document: CmsDocument, key: string): CmsSection | undefined { return document.sections.find(section=>section.key===key&&section.visible); }
