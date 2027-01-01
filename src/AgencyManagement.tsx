import { useEffect, useRef, useState } from 'react';
import { easternInstant, supabase } from './lib/backend';
import { dispatchPhone } from './lib/dispatch-phone';
import operationsSql from '../supabase/migrations/20261204000000_operations.sql?raw';
import clientPhotoAccessSql from '../supabase/migrations/20261215000000_care_recipient_photo_access.sql?raw';
import clientIntakeOptionsSql from '../supabase/migrations/20261224000000_client_intake_options.sql?raw';
import contractPricingSql from '../supabase/migrations/20270117000000_contract_pricing_and_client_rate_privacy.sql?raw';
import startedShiftFeedExpirationSql from '../supabase/migrations/20270127000000_started_shift_feed_expiration_repair.sql?raw';
import { projectId, publicAnonKey } from '../utils/supabase/info';
import { PublicWebsiteLink } from './website/PublicWebsiteLink';
import { cmsSection } from './content-cms';
import { usePublicCms } from './website/usePublicCms';
import { ClientProfile } from './ClientProfile';

type Row = Record<string, any>;
type Section = 'profiles' | 'clients' | 'facilities' | 'shifts' | 'credentials' | 'agency_content';
type Input = { key: string; label: string; type?: string; required?: boolean; options?: { value: string; label: string }[] };
const control = 'min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2';
const actionBase = 'min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2';
const action = `${actionBase} border-slate-300 bg-white text-navy disabled:opacity-60`;
const primaryLink = `${actionBase} inline-flex items-center border-navy bg-navy text-white hover:bg-[#173b65]`;
const sections: { key: Section; title: string; description: string }[] = [
  { key: 'profiles', title: 'Staff & people', description: 'Contact details, titles & W-2 review' },
  { key: 'clients', title: 'Clients & families', description: 'Intake, guardians & care services' },
  { key: 'facilities', title: 'Facility partners', description: 'Managers, contracts & bill rates' },
  { key: 'shifts', title: 'Scheduling & assignments', description: 'Post shifts, assign staff & cancel' },
  { key: 'credentials', title: 'Credential reviews', description: 'Private documents & review decisions' },
  { key: 'agency_content', title: 'Website & mobile app', description: 'Publish content & contact information' },
];
function message(e: unknown) { return e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Unable to reach Supabase.'; }
function downloadSql(kind:Section|false=false) {
  const sql=['shifts','clients','facilities'].includes(kind||'')?contractPricingSql:operationsSql;
  const url = URL.createObjectURL(new Blob([sql], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = ['shifts','clients','facilities'].includes(kind||'')?'orellis-contract-pricing-and-client-rate-privacy.sql':'orellis-agency-operations.sql'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadClientPhotoAccess(){
  const url=URL.createObjectURL(new Blob([clientPhotoAccessSql],{type:'text/plain'}));
  const a=document.createElement('a');a.href=url;a.download='orellis-care-recipient-photo-access.sql';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function downloadStartedShiftFeedExpiration(){
  const url=URL.createObjectURL(new Blob([startedShiftFeedExpirationSql],{type:'text/plain'}));
  const a=document.createElement('a');a.href=url;a.download='20270127000000_started_shift_feed_expiration_repair.sql';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
type AddressSuggestion={placeId:string;label:string;main:string;secondary:string};
type StructuredAddress={address:string;city:string;state:string;postal_code:string;formattedAddress?:string};
const scheduleDays=[{value:1,short:'Mon',label:'Monday'},{value:2,short:'Tue',label:'Tuesday'},{value:3,short:'Wed',label:'Wednesday'},{value:4,short:'Thu',label:'Thursday'},{value:5,short:'Fri',label:'Friday'},{value:6,short:'Sat',label:'Saturday'},{value:7,short:'Sun',label:'Sunday'}];
function scheduleDayNames(days:unknown){const selected=Array.isArray(days)?days.map(Number):[];return scheduleDays.filter(day=>selected.includes(day.value)).map(day=>day.short).join(', ')||'No days selected';}
function CommandDrawer({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  return <div className="fixed inset-0 z-[90] bg-navy/35" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section role="dialog" aria-modal="true" aria-label={title} className="ml-auto flex h-full w-full max-w-xl flex-col bg-[#f5f7fa] shadow-2xl">
      <header className="flex min-h-20 items-center justify-between gap-3 border-b border-slate-200 bg-white px-5"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Orellis Care Partners</p><h2 className="mt-1 font-serif text-xl font-semibold">{title}</h2></div><button type="button" aria-label="Close drawer" onClick={onClose} className={action}>Close</button></header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">{children}</div>
      <footer className="border-t border-slate-200 bg-white px-5 py-3 text-xs text-slate-600">Serving Maryland · Authorized agency operations</footer>
    </section>
  </div>;
}
function AddressSuggestor({value,onChange}:{value:StructuredAddress;onChange:(value:StructuredAddress,placeId:string)=>void}){
  const initial=[value.address,value.city,value.state,value.postal_code].filter(Boolean).join(', ');
  const [search,setSearch]=useState(initial),[query,setQuery]=useState(''),[items,setItems]=useState<AddressSuggestion[]>([]),[loading,setLoading]=useState(false),[hint,setHint]=useState(''),[active,setActive]=useState(-1);
  const sessionToken=useRef(crypto.randomUUID());
  useEffect(()=>{
    if(query.trim().length<3){setItems([]);setHint('');return;}
    const abort=new AbortController(),timer=window.setTimeout(async()=>{
      setLoading(true);setHint('');
      try{
        const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
        if(!token)throw new Error('Sign in again to search addresses.');
        const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-address-suggestions`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${token}`},body:JSON.stringify({input:query,sessionToken:sessionToken.current}),signal:abort.signal});
        const body=await response.json();if(!response.ok)throw new Error(body.error||'Address suggestions are unavailable.');
        setItems(body.suggestions||[]);setActive(-1);if(!body.suggestions?.length)setHint('No verified Maryland addresses found. Add more street or ZIP details.');
      }catch(error){if(!abort.signal.aborted)setHint(message(error));}finally{if(!abort.signal.aborted)setLoading(false);}
    },300);
    return()=>{window.clearTimeout(timer);abort.abort();};
  },[query]);
  async function choose(item:AddressSuggestion){
    setLoading(true);setHint('Confirming the selected address…');setItems([]);
    try{
      const session=await supabase.auth.getSession(),token=session.data.session?.access_token;
      if(!token)throw new Error('Sign in again to confirm the address.');
      const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-address-details`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${token}`},body:JSON.stringify({placeId:item.placeId,sessionToken:sessionToken.current}),signal:AbortSignal.timeout(12000)});
      const body=await response.json();if(!response.ok)throw new Error(body.error||'The selected address could not be confirmed.');
      onChange(body.address,item.placeId);setSearch(body.address.formattedAddress||item.label);setQuery('');setHint('Address confirmed. Street, city, state, and ZIP were filled from Google.');
      sessionToken.current=crypto.randomUUID();
    }catch(error){setHint(message(error));}finally{setLoading(false);}
  }
  return <fieldset className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"><legend className="px-1 font-serif text-base font-semibold">Verified service address</legend><div className="relative space-y-2 text-sm font-semibold"><label htmlFor="service-address-search">Find a Maryland street address</label><input id="service-address-search" required autoComplete="street-address" role="combobox" aria-autocomplete="list" aria-expanded={items.length>0} aria-controls="service-address-options" aria-activedescendant={active>=0?`service-address-${active}`:undefined} className={control} value={search} placeholder="Start with street number and name" onChange={e=>{const next=e.target.value;setSearch(next);setQuery(next);onChange({address:next,city:'',state:'MD',postal_code:''},'');setHint('Choose a Google suggestion to confirm and fill every address field.');}} onKeyDown={e=>{if(e.key==='ArrowDown'&&items.length){e.preventDefault();setActive(i=>Math.min(i+1,items.length-1));}else if(e.key==='ArrowUp'&&items.length){e.preventDefault();setActive(i=>Math.max(i-1,0));}else if(e.key==='Enter'&&active>=0){e.preventDefault();void choose(items[active]);}else if(e.key==='Escape'){setItems([]);}}}/>{loading&&<p role="status" className="text-xs font-normal text-slate-600">Checking Google addresses…</p>}{hint&&<p role="status" className="text-xs font-normal text-slate-600">{hint}</p>}{items.length>0&&<ul id="service-address-options" role="listbox" className="absolute z-30 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{items.map((item,index)=><li key={item.placeId} role="option" aria-selected={active===index} id={`service-address-${index}`}><button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>{void choose(item);}} className={`w-full rounded-lg px-3 py-3 text-left hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none ${active===index?'bg-blue-50':''}`}><span className="block font-semibold text-navy">{item.main}</span><span className="mt-1 block text-xs font-normal text-slate-600">{item.secondary}</span></button></li>)}</ul>}</div><div className="grid gap-3 sm:grid-cols-6"><label className="space-y-2 text-sm font-semibold sm:col-span-6">Street address<input required readOnly autoComplete="address-line1" className={`${control} bg-white read-only:text-slate-700`} value={value.address||''}/></label><label className="space-y-2 text-sm font-semibold sm:col-span-3">City<input required readOnly autoComplete="address-level2" className={`${control} bg-white read-only:text-slate-700`} value={value.city||''}/></label><label className="space-y-2 text-sm font-semibold sm:col-span-1">State<input required readOnly autoComplete="address-level1" className={`${control} bg-white read-only:text-slate-700`} value={value.state||''}/></label><label className="space-y-2 text-sm font-semibold sm:col-span-2">ZIP code<input required readOnly inputMode="numeric" autoComplete="postal-code" className={`${control} bg-white read-only:text-slate-700`} value={value.postal_code||''}/></label></div></fieldset>;
}
export function AgencyManagement({ onChanged, onOnboard, onManageAccount, initialSection = null, recordId, initialStaffId, allowedSections, embedded = false }: { onChanged: () => void; onOnboard?:(role:'family'|'facility_don',context:string)=>void; onManageAccount?:(profileId:string)=>void; initialSection?: Section | null; recordId?: string; initialStaffId?:string; allowedSections?: Section[]; embedded?: boolean }) {
  const [section, setSection] = useState<Section | null>(initialSection);
  const [data, setData] = useState<Partial<Record<Section, Row[]>>>({});
  const [clientOptions,setClientOptions]=useState<{service_tiers:{value:string;label:string}[];payer_types:{value:string;label:string}[];supervising_rns:{value:string;label:string}[]}>({service_tiers:[],payer_types:[],supervising_rns:[]});
  const [clientOptionsError,setClientOptionsError]=useState('');
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [recordConflict,setRecordConflict]=useState(false);
  const [editing, setEditing] = useState<Row | null>(null), [values, setValues] = useState<Row>({});
  const [search, setSearch] = useState(''), [includeArchived, setIncludeArchived] = useState(false);
  const [shiftBoard,setShiftBoard]=useState<'assigned'|'feed'>('assigned');
  const [dispatchMode,setDispatchMode]=useState<'DIRECT_ASSIGN'|'LIVE_FEED'>('LIVE_FEED');
  const [selectedStaff,setSelectedStaff]=useState<Row|null>(null),[selectedClient,setSelectedClient]=useState<Row|null>(null);
  const [calloutShift,setCalloutShift]=useState<Row|null>(null);
  const [calloutReason,setCalloutReason]=useState('SICK_MEDICAL'),[calloutBonus,setCalloutBonus]=useState('4');
  const [pickupApproval,setPickupApproval]=useState<{date:string;approve:boolean}|null>(null),[pickupApprovalNote,setPickupApprovalNote]=useState(''),[pickupApprovalError,setPickupApprovalError]=useState('');
  const [careDraft,setCareDraft]=useState<Row>({});
  const [servicePlaceId,setServicePlaceId]=useState('');
  const [offDateDraft,setOffDateDraft]=useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const generation = useRef(0);
  const [feedNow,setFeedNow]=useState(Date.now());
  async function load() {
    const request = ++generation.current; setLoading(true); setError(''); setClientOptionsError('');
    const expiry=section==='shifts'?await supabase.rpc('orellis_expire_started_shift_feed'):{error:null};
    if(request!==generation.current)return;
    const expiryWarning=expiry.error?`${message(expiry.error)} Existing records remain available. Automatic started-shift feed cleanup is unavailable; verify the function and reload the PostgREST schema cache rather than rerunning unrelated migrations.`:'';
    const [result,intake]=await Promise.all([supabase.rpc('orellis_admin_operations'),supabase.rpc('orellis_admin_client_intake_options')]);
    if (request !== generation.current) return;
    if (result.error) setError(`${message(result.error)} Agency operations require the operations SQL migration.`);
    else setData(result.data);
    if(!result.error&&expiryWarning)setError(expiryWarning);
    if (intake.error) {
      setClientOptions({service_tiers:[],payer_types:[],supervising_rns:[]});
      setClientOptionsError(`${message(intake.error)} Client intake is paused until the intake-options migration is applied.`);
    } else setClientOptions(intake.data);
    setLoading(false);
  }
  useEffect(() => { void load(); return () => { generation.current++; }; }, []);
  useEffect(()=>{const update=()=>setFeedNow(Date.now()),timer=window.setInterval(update,60000);window.addEventListener('focus',update);return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);};},[]);
  useEffect(() => { if (editing) formRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus(); }, [editing]);
  const openedRecord = useRef('');
  useEffect(() => {
    if (!recordId || !section || openedRecord.current === recordId) return;
    const row = data[section]?.find(r => r.id === recordId);
    if (row) { setValues({ ...row }); setEditing(row); openedRecord.current = recordId; }
  }, [recordId, section, data]);
  const openedStaff=useRef('');
  useEffect(()=>{if(!initialStaffId||openedStaff.current===initialStaffId)return;const person=data.profiles?.find(row=>row.id===initialStaffId);if(person){setSelectedStaff(person);openedStaff.current=initialStaffId;}},[initialStaffId,data.profiles]);
  const rows = section ? data[section] || [] : [];
  const peopleOptions = (role: string) => (data.profiles || []).filter(p => p.role === role).map(p => ({ value: p.id, label: `${p.full_name} · ${p.access_status}` }));
  const managerRows=()=>((data as Record<string,Row[]>).facility_managers||[]);
  const facilityManagerRows=(facilityId:string)=>managerRows().filter(item=>item.facility_id===facilityId&&item.active);
  const options = (key: Section, label: string) => (data[key] || []).filter(p => !p.archived).map(p => ({ value: p.id, label: p[label] }));
  const choice = (key: string, label: string, items: string[]): Input => ({ key, label, required: true, options: items.map(value => ({ value, label: value.replace(/_/g, ' ') })) });
  const schemas: Record<Section, Input[]> = {
    profiles: [{ key: 'full_name', label: 'Full name', required: true }, { key: 'phone', label: 'Phone', type: 'tel' }, { key: 'city', label: 'City', required: true }, { key: 'title_badge', label: 'Professional title' }, { key: 'is_w2_verified', label: 'W-2 employment reviewed', type: 'checkbox' }],
    clients: [{ key: 'client_name', label: 'Client name', required: true }, { key: 'care_recipient_profile_id', label: 'Care recipient login · optional', options: peopleOptions('family') }, { key: 'guardian_id', label: 'Responsible family member', options: peopleOptions('family') }, { key: 'address', label: 'Street address', required: true }, { key: 'city', label: 'City', required: true }, { key: 'state', label: 'State', required: true }, { key: 'postal_code', label: 'ZIP code', required: true }, { key: 'service_tier', label: 'Service tier', required: true, options: clientOptions.service_tiers }, { key: 'payer_type', label: 'Payer type', required: true, options: clientOptions.payer_types }, { key: 'hourly_bill_rate', label: 'Contracted hourly bill rate ($) · admin only', type: 'number', required: true }, { key: 'agency_fee_percent', label: 'Agency fee (%)', type: 'number', required: true }, { key: 'supervising_rn_id', label: 'Supervising RN', required: true, options: clientOptions.supervising_rns }, { key: 'next_rn_supervisory_visit', label: 'Next RN visit', type: 'date' }, { key: 'care_plan_summary', label: 'Care plan summary and instructions', type: 'textarea', required: true }, { key: 'care_plan_tasks', label: 'Required care plan tasks · one task per line', type: 'task-list', required: true }, { key: 'home_safety_passed', label: 'Home safety assessment passed', type: 'checkbox' }, { key: 'archived', label: 'Archive client (preserves history)', type: 'checkbox' }],
    facilities: [{ key: 'facility_name', label: 'Facility name', required: true }, { key: 'don_user_id', label: 'Active facility DON / manager · primary', required: true, options: peopleOptions('facility_don').filter(option=>(data.profiles||[]).some(person=>person.id===option.value&&person.access_status==='ACTIVE')) }, { key: 'facility_type', label: 'Facility type', required: true }, { key: 'address', label: 'Street address', required: true }, { key: 'city', label: 'City', required: true }, { key: 'state', label: 'State', required: true }, { key: 'postal_code', label: 'ZIP code', required: true }, { key: 'net_terms', label: 'Payment terms', required: true }, ...['rn','lpn','cna'].map(r => ({ key: `${r}_bill_rate`, label: `${r.toUpperCase()} contracted bill rate ($) · admin only`, type: 'number', required: true })), { key: 'agency_fee_percent', label: 'Agency fee (%)', type: 'number', required: true }, { key: 'archived', label: 'Archive facility (preserves history)', type: 'checkbox' }],
    shifts: [choice('care_setting','Care setting',['FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE']), { key: 'client_id', label: 'Private home-care client', options: options('clients','client_name') }, { key: 'facility_id', label: 'Facility, hospital, or group-home partner', options: options('facilities','facility_name') }, choice('shift_type','Schedule type',dispatchMode==='DIRECT_ASSIGN'?['ONE_TIME','RECURRING','PERMANENT']:['ONE_TIME','RECURRING']), { key:'schedule_weekdays',label:'Working days',type:'weekday-list',required:true }, { key:'schedule_off_dates',label:'Planned off-dates',type:'date-list' }, { key: 'recurrence_end_date', label: 'Schedule end date · inclusive', type: 'date', required: true }, { key: 'urgent_callout', label: 'Urgent call-out shift', type: 'checkbox' }, choice('role_required','Required credential role',['RN','CNA','GNA']), { key: 'unit_or_care_type', label: 'Unit / care service', required: true }, { key: 'shift_date', label: 'Schedule starts', type: 'date', required: true }, { key: 'start_time', label: 'Shift starts · Eastern', type: 'time', required: true }, { key: 'end_time', label: 'Shift ends · Eastern (overnight supported)', type: 'time', required: true }, { key: 'urgent_bonus', label: 'Urgent incentive paid fully to staff ($/hour)', type: 'number', required: true }, { key: 'assigned_staff_id', label: 'Primary assigned clinician', options: (data.profiles || []).filter(p => p.access_status === 'ACTIVE' && p.role === (values.role_required === 'RN' ? 'clinician_rn' : 'caregiver_cna')).map(p => ({ value: p.id, label: p.full_name })) }, choice('status','Shift status',['OPEN','CONFIRMED','CANCELLED']), { key: 'floating_staff_id', label: 'Floating caregiver / clinician · optional', options: (data.profiles || []).filter(p => p.id!==values.assigned_staff_id&&p.access_status === 'ACTIVE' && p.role === (values.role_required === 'RN' ? 'clinician_rn' : 'caregiver_cna')).map(p => ({ value: p.id, label: p.full_name })) }],
    credentials: [choice('status','Review decision',['PENDING_REVIEW','VERIFIED','REJECTED'])],
    agency_content: [{ key: 'title', label: 'Heading', required: true }, { key: 'body', label: 'Message / page copy', type: 'textarea', required: true }, { key: 'phone', label: 'Public contact phone', type: 'tel' }, { key: 'email', label: 'Public contact email', type: 'email' }, { key: 'published', label: 'Publish publicly (never include patient information)', type: 'checkbox' }],
  };
  function open(row?: Row, mode: 'DIRECT_ASSIGN'|'LIVE_FEED' = 'LIVE_FEED', staffId = '') {
    if (!section) return;
    setError(''); setNotice('');setRecordConflict(false);
    const inferredMode=row?.assigned_staff_id?'DIRECT_ASSIGN':mode;
    const defaults: Row = section === 'clients' ? { hourly_bill_rate: 38, agency_fee_percent:33, home_safety_passed: false, archived: false, service_tier: '', payer_type: '', supervising_rn_id: '', state: 'MD', postal_code: '' } : section === 'facilities' ? { rn_bill_rate: 74, lpn_bill_rate: 53, cna_bill_rate: 33.5, agency_fee_percent:33, facility_type: 'Skilled Nursing (SNF)', net_terms: 'Net 15', archived: false, state: 'MD', postal_code: '' } : { care_setting:'FACILITY', shift_type: 'ONE_TIME', schedule_weekdays:[1,2,3,4,5],schedule_off_dates:[],urgent_callout: false, role_required:'RN',status:inferredMode==='DIRECT_ASSIGN'?'CONFIRMED':'OPEN',assigned_staff_id:staffId||null,urgent_bonus:0,floating_staff_id:null,shift_date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date()) };
    setDispatchMode(inferredMode);
    const managerAssignments=section==='facilities'&&row?.id?facilityManagerRows(row.id).map(item=>({profile_id:item.profile_id,manager_title:item.manager_title})):[];
    setServicePlaceId('');setOffDateDraft('');setValues(row ? { ...row, schedule_weekdays:row.schedule_weekdays||[1,2,3,4,5],schedule_off_dates:row.schedule_off_dates||[],manager_assignments:managerAssignments } : {...defaults,manager_assignments:[]}); setEditing(row || {});
  }
  function assignNewShift(staff:Row){
    setSection('shifts');setSelectedStaff(null);setDispatchMode('DIRECT_ASSIGN');setError('');setNotice('');
    setValues({care_setting:'FACILITY',shift_type:'ONE_TIME',schedule_weekdays:[1,2,3,4,5],schedule_off_dates:[],urgent_callout:false,role_required:staff.role==='clinician_rn'?'RN':'CNA',status:'CONFIRMED',assigned_staff_id:staff.id,urgent_bonus:0,floating_staff_id:null,shift_date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date())});
    setEditing({});setServicePlaceId('');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!section || !editing || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if(section==='shifts'&&values.shift_type!=='ONE_TIME'&&(!Array.isArray(values.schedule_weekdays)||!values.schedule_weekdays.length))throw new Error('Choose at least one working day.');
      if(section==='shifts'&&values.shift_type==='RECURRING'&&!values.recurrence_end_date)throw new Error('Choose an end date for this repeating schedule.');
      if(section==='shifts'&&values.shift_type==='PERMANENT'&&dispatchMode!=='DIRECT_ASSIGN')throw new Error('Permanent schedules must be directly assigned to one staff member.');
      const submittedFields=schemas[section].filter(f=>section!=='shifts'||(
        (f.key!=='recurrence_end_date'||values.shift_type==='RECURRING')
        &&(!['schedule_weekdays','schedule_off_dates'].includes(f.key)||values.shift_type!=='ONE_TIME')
        &&(f.key!=='client_id'||values.care_setting==='PRIVATE_HOME_CARE')
        &&(f.key!=='facility_id'||values.care_setting!=='PRIVATE_HOME_CARE')
      ));
      const payload:Row = Object.fromEntries(submittedFields.map(f => [f.key, f.type === 'checkbox' ? Boolean(values[f.key]) : f.type === 'number' ? Number(values[f.key]) : ['task-list','weekday-list','date-list'].includes(f.type||'') ? f.type==='task-list'?[...new Set((Array.isArray(values[f.key])?values[f.key]:String(values[f.key]||'').split('\n')).map((task:string)=>task.trim()).filter(Boolean))]:values[f.key]||[] : values[f.key] || (f.options || f.type === 'date' ? null : '')]));
      if(section==='shifts'){
        const account=values.care_setting==='PRIVATE_HOME_CARE'?(data.clients||[]).find(row=>row.id===values.client_id):(data.facilities||[]).find(row=>row.id===values.facility_id);
        const role=String(values.role_required||'').toLowerCase();
        const bill=values.care_setting==='PRIVATE_HOME_CARE'?Number(account?.hourly_bill_rate||0):Number(account?.[role==='gna'?'cna_bill_rate':`${role}_bill_rate`]||0);
        const fee=Number(account?.agency_fee_percent??33),bonus=Number(values.urgent_bonus||0);
        if(!account||bill<=0||fee<0||fee>=100)throw new Error('Select an account with a valid admin-managed contract and agency fee.');
        payload.bill_rate=Number((bill+bonus).toFixed(2));
        payload.pay_rate=Number((bill*(1-fee/100)+bonus).toFixed(2));
      }
      const result = section==='shifts'
        ? await supabase.rpc('orellis_admin_dispatch_shift', { target: editing.id || null, payload, expected_version: editing._version || null, dispatch_mode: dispatchMode })
        : section==='clients'||section==='facilities'
        ? await (async()=>{const session=await supabase.auth.getSession();const token=session.data.session?.access_token;if(!token)throw new Error('Sign in again before saving a service address.');const response=await fetch(`https://${projectId}.supabase.co/functions/v1/make-server-34b2ba1e/admin-service-location`,{method:'POST',headers:{'Content-Type':'application/json',apikey:publicAnonKey,Authorization:`Bearer ${token}`},body:JSON.stringify({entity:section,target:editing.id||null,payload,placeId:servicePlaceId||null,expectedVersion:editing._version||null}),signal:AbortSignal.timeout(15000)});const body=await response.json();return response.ok?{data:body.id,error:null}:{data:null,error:new Error(body.error||'Service address could not be verified.')};})()
        : await supabase.rpc('orellis_admin_save_operation', { entity: section, target: editing.id || null, payload, expected_version: editing._version || null });
      if (result.error) throw result.error;
      if(section==='facilities'){
        const facilityId=String(result.data||editing.id||'');
        const assignments:Array<{profile_id:string;manager_title:string}>=[...(Array.isArray(values.manager_assignments)?values.manager_assignments:[])];
        if(values.don_user_id&&!assignments.some(item=>item.profile_id===values.don_user_id)){
          const primary=(data.profiles||[]).find(item=>item.id===values.don_user_id);
          assignments.push({profile_id:values.don_user_id,manager_title:primary?.title_badge||'Director of Nursing'});
        }
        const assignmentResult=await supabase.rpc('orellis_admin_set_facility_managers',{target:facilityId,assignments});
        if(assignmentResult.error)throw assignmentResult.error;
      }
      setEditing(null); setNotice('Saved to Supabase. An audit entry was recorded.'); await load(); onChanged();
    } catch (e) {
      const detail=message(e),conflict=/Record changed\. Refresh before saving again\./i.test(detail);
      setRecordConflict(conflict);
      setError(conflict?'This record changed in Supabase after you opened it. Reload the latest record, review it, and then save again. Your current unsaved edits will be replaced.':detail);
    } finally { setBusy(false); }
  }
  async function reloadLatestRecord(){
    if(!section||!editing?.id||busy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await supabase.rpc('orellis_admin_operations');
      if(result.error)throw result.error;
      const latest=(result.data?.[section]||[]).find((row:Row)=>row.id===editing.id);
      setData(result.data||{});
      if(!latest){setEditing(null);setRecordConflict(false);setNotice('That record no longer exists. The list has been refreshed.');return;}
      setValues({...latest});setEditing(latest);setServicePlaceId('');setRecordConflict(false);
      setNotice('Latest record loaded from Supabase. Review all fields before saving.');
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  async function document(row: Row) {
    setBusy(true); setError('');
    try {
      if (!row.file_url || /(^https?:|^\s|^\/)/i.test(row.file_url)) throw new Error('No private document is available. Legacy public URLs require migration.');
      const result = await supabase.storage.from('staff-credentials').download(row.file_url);
      if (result.error) throw result.error;
      const url = URL.createObjectURL(result.data); const a = window.document.createElement('a'); a.href = url; a.download = `credential-${row.id}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch(e) { setError(message(e)); } finally { setBusy(false); }
  }
  async function reportCallout(e:React.FormEvent){
    e.preventDefault();if(!calloutShift||busy)return;setBusy(true);setError('');
    try{
      const result=await supabase.rpc('orellis_admin_report_callout',{target:calloutShift.id,reason:calloutReason,urgent_bonus:Number(calloutBonus||0)});
      if(result.error)throw result.error;
      setCalloutShift(null);setSelectedStaff(null);setSelectedClient(null);setShiftBoard('feed');
      setNotice('Call-out recorded. The shift is now OPEN at the top of the live shift feed.');await load();onChanged();
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  async function savePickupApproval(e:React.FormEvent){
    e.preventDefault();if(!selectedStaff||!pickupApproval||busy)return;setBusy(true);setPickupApprovalError('');
    try{
      const result=await supabase.rpc('orellis_admin_set_callout_pickup_approval',{staff:selectedStaff.id,callout_date:pickupApproval.date,approved:pickupApproval.approve,note:pickupApprovalNote.trim()});
      if(result.error)throw result.error;
      setPickupApproval(null);setPickupApprovalNote('');
      setNotice(pickupApproval.approve?'Same-day pickup approved. The original called-out shift remains blocked.':'Same-day pickup approval revoked.');
      await load();onChanged();
    }catch(error){setPickupApprovalError(message(error));}finally{setBusy(false);}
  }
  function openClient(row:Row){
    setSelectedClient(row);setCareDraft({care_plan_title:row.care_plan_title||`${row.client_name} care plan`,care_plan_tasks:row.care_plan_tasks||[],clinical_notes:row.clinical_notes||row.care_plan_summary||'',preferred_schedule:row.preferred_schedule||''});
  }
  async function saveCarePlan(e:React.FormEvent){
    e.preventDefault();if(!selectedClient||busy)return;setBusy(true);setError('');
    try{
      const tasks=[...new Set((Array.isArray(careDraft.care_plan_tasks)?careDraft.care_plan_tasks:String(careDraft.care_plan_tasks||'').split('\n')).map((task:string)=>task.trim()).filter(Boolean))];
      const result=await supabase.rpc('orellis_admin_save_care_plan',{target:selectedClient.id,plan_title:String(careDraft.care_plan_title||'').trim(),tasks,notes:String(careDraft.clinical_notes||'').trim(),schedule:String(careDraft.preferred_schedule||'').trim(),expected_version:selectedClient._version});
      if(result.error)throw result.error;
      setNotice('Care plan saved to the live client record.');setSelectedClient(null);await load();onChanged();
    }catch(error){setError(message(error));}finally{setBusy(false);}
  }
  function label(row: Row) { return row.full_name || row.client_name || row.facility_name || row.credential_type || row.title || `${row.role_required} · ${row.shift_date}`; }
  function linkedRelationship(row:Row){
    const profileId=section==='clients'?(row.guardian_id||row.care_recipient_profile_id):section==='facilities'?row.don_user_id:null;
    return profileId?(data.profiles||[]).find(profile=>profile.id===profileId):null;
  }
  function linkedRelationshipDetails(row:Row){
    const relationship=linkedRelationship(row);
    return relationship
      ? <><p className="mt-2 font-semibold">{relationship.full_name}</p><p className="mt-1 text-sm text-slate-600">{relationship.email} · {relationship.access_status}</p><button type="button" className={`${action} mt-3 w-full`} onClick={()=>onManageAccount?.(relationship.id)}>Review role, login & access</button></>
      : <p className="mt-2 text-sm leading-6 text-slate-600">{section==='clients'?'No family or responsible-party account is linked to this client yet.':'No DON or facility-manager account is linked to this provider partner yet.'}</p>;
  }
  function facilityRelationshipDetails(row:Row){
    const assignments=facilityManagerRows(row.id);
    const visible=assignments.length?assignments:[{profile_id:row.don_user_id,manager_title:'Primary facility manager',is_primary:true}];
    return <div className="mt-3 space-y-3">{visible.map(item=>{
      const person=(data.profiles||[]).find(profile=>profile.id===item.profile_id);
      if(!person)return null;
      return <div key={item.profile_id} className="rounded-lg border border-[#e1d4b0] bg-white p-3"><p className="font-semibold">{person.full_name}</p><p className="mt-1 text-sm text-slate-600">{item.manager_title} · Account role: Facility manager / DON{item.is_primary||item.profile_id===row.don_user_id?' · Primary':''}</p><p className="mt-1 break-all text-sm text-slate-600">{person.email} · {person.access_status}</p><button type="button" className={`${action} mt-2 w-full`} onClick={()=>onManageAccount?.(person.id)}>Review role, login & access</button></div>;
    })}{!visible.some(item=>(data.profiles||[]).some(person=>person.id===item.profile_id))&&<p className="text-sm leading-6 text-slate-600">No DON or facility-manager account is linked to this provider partner yet.</p>}</div>;
  }
  const filtered = rows.filter(r => (includeArchived || !r.archived) && JSON.stringify(r).toLowerCase().includes(search.toLowerCase()));
  const assignedShifts=(data.shifts||[]).filter(row=>!row.is_demo&&row.assigned_staff_id&&['CONFIRMED','IN_PROGRESS','COMPLETED','APPROVED'].includes(row.operational_status||row.status));
  const liveFeedShifts=(data.shifts||[]).filter(row=>!row.is_demo&&!row.assigned_staff_id&&row.is_posted_to_live_feed&&row.status==='OPEN'&&Date.parse(easternInstant(row.shift_date,row.start_time))>feedNow)
    .sort((a,b)=>Number(Boolean(b.call_out_reason))-Number(Boolean(a.call_out_reason))||String(a.shift_date).localeCompare(String(b.shift_date)));
  const assignedStaff=(data.profiles||[]).filter(person=>assignedShifts.some(shift=>shift.assigned_staff_id===person.id));
  const listedRows=section==='shifts'
    ? (shiftBoard==='assigned'
      ? assignedStaff.filter(person=>JSON.stringify([person,...assignedShifts.filter(shift=>shift.assigned_staff_id===person.id)]).toLowerCase().includes(search.toLowerCase()))
      : liveFeedShifts.filter(row=>JSON.stringify(row).toLowerCase().includes(search.toLowerCase())))
    : filtered;
  const staffShifts=selectedStaff?(data.shifts||[]).filter(row=>!row.is_demo&&row.assigned_staff_id===selectedStaff.id):[];
  const staffCalloutDates=selectedStaff?[...new Set((data.shifts||[]).filter(row=>!row.is_demo&&row.call_out_reported_by===selectedStaff.id&&row.call_out_reported_at).map(row=>String(row.shift_date)))].sort().map(date=>{const records=(data.shifts||[]).filter(row=>row.call_out_reported_by===selectedStaff.id&&row.shift_date===date&&row.call_out_reported_at);return{date,approved:records.length>0&&records.every(row=>Boolean(row.call_out_pickup_approved_at)),note:String(records.find(row=>row.call_out_pickup_approval_note)?.call_out_pickup_approval_note||'')};}):[];
  const clientShifts=selectedClient?(data.shifts||[]).filter(row=>!row.is_demo&&row.client_id===selectedClient.id):[];
  const profileName=(id:string)=>String((data.profiles||[]).find(person=>person.id===id)?.full_name||'Unassigned');
  const guardianName=(id:string)=>String((data.profiles||[]).find(person=>person.id===id)?.full_name||'Not linked');
  const canRepost=(row:Row)=>row.assigned_staff_id&&row.status==='CONFIRMED'&&(row.operational_status||row.status)==='CONFIRMED';
  const clientContractMismatch=section==='clients'&&/Unsupported client field/i.test(error);
  const clientLocationSetupMissing=section==='clients'&&/(automatic service-location migration|client service-location schema is incomplete)/i.test(error);
  const facilityContractMismatch=section==='facilities'&&/(Unsupported field|Unsupported facility field|facility service-location schema is incomplete)/i.test(error);
  const shiftFeedExpirationMissing=section==='shifts'&&/orellis_expire_started_shift_feed|Automatic started-shift feed cleanup is unavailable/i.test(error);
  return <section className="space-y-4" aria-label="Agency management">
    <div className="flex items-center justify-between gap-3"><h2 className="font-serif text-xl font-semibold">{section ? sections.find(s => s.key === section)?.title : 'Agency management'}</h2><button disabled={loading || busy} className={action} onClick={() => { void load(); }}>Refresh</button></div>
    {loading && <p role="status" className="text-sm">Loading agency records…</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{notice}</p>}
    {error && <div role="alert" className="space-y-3 rounded-xl bg-red-50 p-4 text-sm leading-6 text-red-800"><p>{shiftFeedExpirationMissing?'The started-shift feed expiration function is not available in the connected Supabase project. Existing records remain available and started shifts are still hidden from this board.':clientContractMismatch?'The deployed service-location function and database client-save contract do not match. The updated repair accepts the current care-plan fields and safely ignores the older display-only address label.':clientLocationSetupMissing?'The client service-location schema is incomplete. The latest repair now includes the required coordinate and clock-in radius columns instead of assuming an earlier EVV migration added them.':facilityContractMismatch?'The facility form and database save contract do not match. The current repair accepts the verified street, city, state, ZIP, coordinates, manager, rates, and payment terms.':error}</p>{recordConflict?<button type="button" disabled={busy} className={action} onClick={()=>{void reloadLatestRecord();}}>Reload latest record</button>:embedded&&['clients','facilities'].includes(section||'')?<p>Database repair files are kept in the dedicated SQL library, not in People &amp; access.</p>:<><button className={action} onClick={shiftFeedExpirationMissing?downloadStartedShiftFeedExpiration:()=>downloadSql(section||false)}>Download {shiftFeedExpirationMissing?'started-shift feed expiration':section==='shifts'?'shift save contract repair':section==='clients'?clientContractMismatch?'updated client save contract repair':clientLocationSetupMissing?'complete client service-location repair':'live client care-plan':section==='facilities'?'facility service-location repair':'operations'} SQL</button><p>{shiftFeedExpirationMissing?'Apply this exact file as postgres in the Supabase project connected to this app, then select Refresh. The file reloads the PostgREST schema cache; no Edge Function redeploy is required.':clientContractMismatch?'Apply this newly downloaded file once. If the same error remains afterward, redeploy make-server-34b2ba1e from Make settings because SQL cannot update deployed Edge Function code.':clientLocationSetupMissing?'Apply this newly downloaded file once as postgres, then retry the client save. It is safe to rerun and does not disable RLS or change table ownership.':facilityContractMismatch?'Apply this file once as postgres, then redeploy make-server-34b2ba1e from Make settings so facility saves use the current versioned RPC.':'Run after the earlier migrations in Supabase SQL Editor with Role set to postgres. Do not disable RLS or change table ownership.'}</p></>}</div>}
    {!section ? <div className="grid grid-cols-1 gap-3">{sections.filter(s => !allowedSections || allowedSections.includes(s.key)).map(s => <button key={s.key} className={`${action} flex items-center justify-between gap-3 p-4 text-left`} onClick={() => { setSection(s.key); setSearch(''); setNotice(''); }}><span><span className="block font-serif text-base">{s.title}</span><span className="mt-1 block text-sm font-normal text-slate-600">{s.description}</span></span><span aria-hidden="true">→</span></button>)}</div> : <>
      {!embedded && <button className={action} disabled={busy} onClick={() => { setSection(null); setEditing(null); setError(''); }}>← All management tools</button>}
      {section === 'profiles' && <p className="text-sm leading-6 text-slate-600">Maintain contact and employment details here. Roles and login access are managed on this person’s account card in People.</p>}
      {section === 'shifts' && <div className="rounded-xl border border-[#dfc77d] bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Live Dispatch Board</p><h3 className="mt-2 font-serif text-xl font-semibold">Assigned care and live coverage, clearly separated.</h3><p className="mt-2 text-sm leading-6 text-slate-700">Private assignments stay with their scheduled W-2 professional. Only explicitly posted OPEN shifts appear in the clinician pickup feed.</p></div>}
      {section === 'clients' && <div className="space-y-3 rounded-xl border border-[#e1d4b0] bg-[#fcf9ef] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-2xl text-sm leading-6 text-slate-700">Client intake, the assigned care plan, payer settings, and supervising RN are managed in Supabase. Live caregivers receive the current plan for their assigned client in real time.</p>{!embedded&&<div className="flex flex-wrap gap-2"><button type="button" className={action} onClick={()=>downloadSql('clients')}>Download live care-plan SQL</button><button type="button" className={action} onClick={downloadClientPhotoAccess}>Download provider photo access SQL</button><button type="button" className={action} onClick={()=>{const url=URL.createObjectURL(new Blob([clientIntakeOptionsSql],{type:'text/plain'}));const a=window.document.createElement('a');a.href=url;a.download='orellis-client-intake-options.sql';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Download intake options SQL</button></div>}</div>{clientOptionsError&&<p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">{clientOptionsError}</p>}</div>}
      {['clients','facilities'].includes(section) && <p className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6 text-blue-950">The service address is verified automatically with Google when you save. Staff clock-in is limited to within 300 feet of the verified location; latitude and longitude do not need to be entered manually.</p>}
      {section === 'agency_content' && <p className="text-sm leading-6 text-slate-600">The website record publishes the contact heading, message, phone, and email to <PublicWebsiteLink className="underline focus-visible:ring-2 focus-visible:ring-gold">the Orellis public website</PublicWebsiteLink>. Mobile content appears on the app sign-in screen. The website refreshes public details every minute and when visitors return to the tab. General service copy is maintained in the separate website folder. A separate domain and inquiry delivery are not configured.</p>}
      {section==='shifts'?<div className="grid gap-3 sm:grid-cols-2"><button disabled={loading||!data.shifts||busy} className={`${action} !border-navy !bg-navy !text-white`} onClick={()=>open(undefined,'DIRECT_ASSIGN')}>Direct Assign Shift</button><button disabled={loading||!data.shifts||busy} className={`${action} !border-[#C59B27] !bg-[#C59B27] !text-navy`} onClick={()=>open(undefined,'LIVE_FEED')}>Post to Live Shift Feed</button></div>:['clients','facilities'].includes(section)&&<button disabled={loading || !data[section] || busy || section==='clients'&&!!clientOptionsError} className={`${action} w-full !border-navy !bg-navy !text-white`} onClick={() => open()}>+ Add {section === 'clients' ? 'client' : 'facility'}</button>}
      {!editing && !recordId && <>
        {section==='shifts'&&<div role="tablist" aria-label="Live Dispatch Board" className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1"><button role="tab" aria-selected={shiftBoard==='assigned'} onClick={()=>setShiftBoard('assigned')} className={`${action} !border-0 ${shiftBoard==='assigned'?'!bg-navy !text-white':'!bg-transparent'}`}>Assigned Shifts <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5">{assignedShifts.length}</span></button><button role="tab" aria-selected={shiftBoard==='feed'} onClick={()=>setShiftBoard('feed')} className={`${action} !border-0 ${shiftBoard==='feed'?'!bg-navy !text-white':'!bg-transparent'}`}>Unassigned / Live Shift Feed <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5">{liveFeedShifts.length}</span></button></div>}
        <label className="block space-y-2 text-sm font-semibold">Search records<input className={control} value={search} onChange={e => setSearch(e.target.value)} /></label>
        {['clients','facilities'].includes(section) && <label className="flex min-h-11 items-center gap-3 text-sm"><input className="h-5 w-5 accent-navy focus-visible:ring-2 focus-visible:ring-gold" type="checkbox" checked={includeArchived} onChange={e => setIncludeArchived(e.target.checked)} />Include archived records</label>}
        <p className="text-sm text-slate-600">{listedRows.length} matching {section==='shifts'&&shiftBoard==='assigned'?'staff member':'record'}{listedRows.length === 1 ? '' : 's'}</p>
        {section==='shifts'&&shiftBoard==='assigned'?<div className="grid gap-3 sm:grid-cols-2">{listedRows.map(staff=>{const count=assignedShifts.filter(shift=>shift.assigned_staff_id===staff.id).length;return <button type="button" key={staff.id} onClick={()=>setSelectedStaff(staff)} className="flex min-h-24 items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-[#C59B27] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"><span className="min-w-0"><span className="block break-words font-serif text-lg font-semibold">{staff.full_name}</span><span className="mt-1 block text-sm text-slate-600">{staff.role==='clinician_rn'?'Registered nurse':'Care professional'} · {staff.city||'City not recorded'}</span></span><span className="shrink-0 rounded-full bg-[#f8f1dd] px-3 py-1 text-xs font-semibold text-[#795b0c]">{count} shift{count===1?'':'s'}</span></button>;})}</div>:listedRows.map(row => <article key={row.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">{section==='clients'?<button type="button" onClick={()=>openClient(row)} className="break-words text-left font-serif text-base font-semibold underline decoration-[#C59B27] underline-offset-4">{label(row)}</button>:<h3 className="break-words font-serif text-base font-semibold">{label(row)}</h3>}<p className="break-words text-sm leading-6 text-slate-600">{section === 'shifts' ? `${String(row.care_setting||'FACILITY').replace(/_/g,' ')} · ${row.shift_type==='PERMANENT'?`Permanent assignment · ${scheduleDayNames(row.schedule_weekdays)} · from ${row.shift_date}`:row.shift_type==='RECURRING'?`Repeating · ${scheduleDayNames(row.schedule_weekdays)} · ${row.shift_date} through ${row.recurrence_end_date}`:`One-time · ${row.shift_date}`} · ${row.urgent_callout?'Urgent call-out':'Standard'} · ${row.start_time} – ${row.end_time} ET · ${row.operational_status||row.status}${row.floating_staff_id?` · Float: ${profileName(row.floating_staff_id)}`:''}` : section === 'credentials' ? `${profileName(row.staff_id)} · ${row.status} · Expires ${row.expires_at || 'not recorded'}` : section === 'agency_content' ? `${row.channel === 'website' ? 'Public website' : 'Mobile welcome'} · ${row.published ? 'Published' : 'Unpublished'}` : `${row.city || ''}${row.archived ? ' · Archived' : ''}${row.role ? ` · ${row.role}` : ''}`}</p>
          {section==='clients'&&<section className="rounded-xl border border-[#e1d4b0] bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]">Responsible-party account</p>{linkedRelationshipDetails(row)}{!linkedRelationship(row)&&<button type="button" className={`${action} mt-3 w-full`} onClick={()=>onOnboard?.('family',row.client_name||'this client')}>Onboard responsible party for {row.client_name}</button>}</section>}
          {section==='facilities'&&<section className="rounded-xl border border-[#e1d4b0] bg-[#fcf9ef] p-4"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#795b0c]">Assigned account managers / DONs</p><p className="mt-2 text-sm leading-6 text-slate-600">Facility: {row.facility_name} · Type: {row.facility_type}. Manager names, titles, and account roles are listed separately.</p><p className="mt-2 text-sm leading-6 text-slate-600">Facility contact: {row.contact_phone||'Not recorded'} · Website: {row.website||'Not recorded'} · Logo: {row.logo_path?'Private logo stored':'Not uploaded'}</p>{facilityRelationshipDetails(row)}{!linkedRelationship(row)&&<button type="button" className={`${action} mt-3 w-full`} onClick={()=>onOnboard?.('facility_don',row.facility_name||'this provider partner')}>Onboard Facility DON / account manager for {row.facility_name}</button>}</section>}
          {section==='shifts'&&row.call_out_reason&&<span className="inline-flex rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-800">Urgent Call-Out Coverage · +${Number(row.urgent_bonus||0).toFixed(2)}/hr</span>}
          {section==='shifts'&&row.assigned_staff_id&&<button type="button" className="min-h-11 text-left text-sm font-semibold underline decoration-[#C59B27] underline-offset-4" onClick={()=>setSelectedStaff((data.profiles||[]).find(person=>person.id===row.assigned_staff_id)||null)}>{profileName(row.assigned_staff_id)} · Open staff schedule</button>}
          {section==='credentials'&&<button type="button" className="min-h-11 text-left text-sm font-semibold underline decoration-[#C59B27] underline-offset-4" onClick={()=>setSelectedStaff((data.profiles||[]).find(person=>person.id===row.staff_id)||null)}>{profileName(row.staff_id)} · Open staff profile</button>}
          {section === 'credentials' && <button disabled={busy} className={action} onClick={() => { void document(row); }}>Download private document</button>}
          {section==='clients'&&<button type="button" className={action} onClick={()=>openClient(row)}>Open care recipient profile & care plan</button>}
          {section==='shifts'&&canRepost(row)&&<button type="button" className={`${action} !border-red-200 !text-red-800`} onClick={()=>setCalloutShift(row)}>Report Call-Out / Re-Post to Live Feed</button>}
          {!(section === 'profiles' && row.role === 'admin') && <button className={action} disabled={busy || loading} onClick={() => open(row)}>Manage {section === 'credentials' ? 'review' : 'record'}</button>}
        </article>)}
      </>}
      {editing&&section==='clients'&&editing.id&&<ClientProfile clientId={editing.id} onChanged={()=>{void load();onChanged();}}/>}
      {editing && <form ref={formRef} onSubmit={save} className="space-y-4 rounded-2xl border border-[#dfc77d] bg-white p-4">
        <h3 className="font-serif text-lg font-semibold">{editing.id ? 'Edit record' : 'Create record'}</h3>
        {section === 'credentials' && <p className="text-sm leading-6 text-slate-600">Review the private document and primary source before choosing VERIFIED. This records a human review, not an automated license check.</p>}
        {section === 'shifts' && <div className={`rounded-xl border p-4 ${dispatchMode==='DIRECT_ASSIGN'?'border-blue-200 bg-blue-50':'border-[#dfc77d] bg-[#fcf9ef]'}`}><p className="font-serif text-lg font-semibold">{dispatchMode==='DIRECT_ASSIGN'?'Direct Assign Shift':'Post to Live Shift Feed'}</p><p className="mt-2 text-sm leading-6">{dispatchMode==='DIRECT_ASSIGN'?'Choose the specific W-2 care professional. This private assignment will not appear in the pickup marketplace.':'Leave staff unassigned. This OPEN shift will be visible to eligible clinicians in the mobile live shift feed.'}</p></div>}
        {section === 'shifts' && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">Staff base pay is locked to the selected account’s admin contract after the agency fee. Any urgent incentive is added in full to staff compensation. The database recalculates both rates when this shift is saved.</p>}
        {section==='shifts'&&values.shift_type!=='ONE_TIME'&&<section className="rounded-2xl border border-blue-200 bg-blue-50 p-4"><p className="text-xs font-semibold uppercase tracking-[.14em] text-blue-900">{values.shift_type==='PERMANENT'?'Permanent direct assignment':'Repeating schedule'}</p><p className="mt-2 text-sm leading-6 text-blue-950">{values.shift_type==='PERMANENT'?'Creates an ongoing assigned schedule and materializes two years of precise dated shifts. Reopen the template before that horizon to extend it.':'Creates only the selected working days through the inclusive end date.'} Planned off-dates are skipped and never posted as shifts.</p></section>}
        {schemas[section].filter(f=>(f.key!=='recurrence_end_date'||values.shift_type==='RECURRING')&&(!['schedule_weekdays','schedule_off_dates'].includes(f.key)||values.shift_type!=='ONE_TIME')&&(!['city','state','postal_code'].includes(f.key)||!['clients','facilities'].includes(section))&&(section!=='shifts'||f.key!=='client_id'||values.care_setting==='PRIVATE_HOME_CARE')&&(section!=='shifts'||f.key!=='facility_id'||values.care_setting!=='PRIVATE_HOME_CARE')&&(section!=='shifts'||f.key!=='status')&&(section!=='shifts'||f.key!=='assigned_staff_id'||dispatchMode==='DIRECT_ASSIGN')&&(section!=='shifts'||f.key!=='floating_staff_id'||dispatchMode==='DIRECT_ASSIGN'&&Boolean(values.assigned_staff_id))).map(f => f.key==='address'&&['clients','facilities'].includes(section)?<AddressSuggestor key={f.key} value={{address:values.address||'',city:values.city||'',state:values.state||'MD',postal_code:values.postal_code||''}} onChange={(address,placeId)=>{setValues(v=>({...v,...address}));setServicePlaceId(placeId);}}/>:f.type==='weekday-list'?<fieldset key={f.key} className="space-y-3 rounded-xl border border-slate-200 p-4"><legend className="px-1 text-sm font-semibold">Working days</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{scheduleDays.map(day=>{const selected=(values.schedule_weekdays||[]).map(Number).includes(day.value);return <label key={day.value} className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-sm ${selected?'border-navy bg-navy text-white':'border-slate-200 bg-white'}`}><input type="checkbox" className="h-5 w-5 accent-gold" checked={selected} onChange={()=>setValues(current=>{const days=(current.schedule_weekdays||[]).map(Number);return{...current,schedule_weekdays:selected?days.filter((value:number)=>value!==day.value):[...days,day.value].sort()};})}/>{day.label}</label>;})}</div><p className="text-xs leading-5 text-slate-600">Regular off-days: {scheduleDays.filter(day=>!(values.schedule_weekdays||[]).map(Number).includes(day.value)).map(day=>day.label).join(', ')||'None'}</p></fieldset>:f.type==='date-list'?<fieldset key={f.key} className="space-y-3 rounded-xl border border-slate-200 p-4"><legend className="px-1 text-sm font-semibold">Planned off-dates</legend><div className="flex flex-col gap-2 sm:flex-row"><input aria-label="Add planned off-date" type="date" min={values.shift_date||undefined} max={values.shift_type==='RECURRING'?values.recurrence_end_date||undefined:undefined} className={control} value={offDateDraft} onChange={event=>setOffDateDraft(event.target.value)}/><button type="button" className={action} disabled={!offDateDraft} onClick={()=>{setValues(current=>({...current,schedule_off_dates:[...new Set([...(current.schedule_off_dates||[]),offDateDraft])].sort()}));setOffDateDraft('');}}>Add off-date</button></div><div className="flex flex-wrap gap-2">{(values.schedule_off_dates||[]).map((date:string)=><button type="button" key={date} className="rounded-full border border-slate-300 bg-white px-3 py-2 text-xs font-semibold" aria-label={`Remove off-date ${date}`} onClick={()=>setValues(current=>({...current,schedule_off_dates:(current.schedule_off_dates||[]).filter((item:string)=>item!==date)}))}>{date} ×</button>)}</div><p className="text-xs leading-5 text-slate-600">Use this for approved leave, holidays, or other specific dates the assigned staff member will not work.</p></fieldset>:<label key={f.key} className={`text-sm font-semibold ${f.type === 'checkbox' ? 'flex min-h-11 items-center gap-3' : 'block space-y-2'}`}>
          {f.type === 'checkbox' ? <><input type="checkbox" checked={!!values[f.key]} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.checked }))} className="h-5 w-5 shrink-0 accent-navy focus-visible:ring-2 focus-visible:ring-gold" /><span>{f.label}</span></> : <><span>{f.label}</span>{f.options ? <select required={f.required} className={control} value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value, ...(f.key==='shift_type'&&e.target.value==='ONE_TIME'?{recurrence_end_date:null,schedule_weekdays:[],schedule_off_dates:[]}:f.key==='shift_type'?{schedule_weekdays:v.schedule_weekdays?.length?v.schedule_weekdays:[1,2,3,4,5]}:{}) ,...(f.key==='care_setting'?e.target.value==='PRIVATE_HOME_CARE'?{facility_id:null}:{client_id:null}:{}),...(f.key==='status'&&e.target.value!=='CONFIRMED'?{assigned_staff_id:null,floating_staff_id:null}:{}),...(f.key==='assigned_staff_id'&&e.target.value===v.floating_staff_id?{floating_staff_id:null}:{}) }))}><option value="">{f.required?'Not selected':'None'}</option>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : f.type === 'textarea' ? <textarea required={f.required} rows={6} maxLength={5000} className={control} value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} /> : f.type === 'task-list' ? <><textarea required={f.required} rows={8} maxLength={6000} className={control} value={(Array.isArray(values[f.key])?values[f.key]:[]).join('\n')} placeholder={'Bathing assistance\nMeal preparation and hydration\nHome safety check'} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value.split('\n')}))}/><span className="block text-xs font-normal leading-5 text-slate-600">Enter 1–30 specific authorized tasks. Caregivers must complete every listed task before sign-off.</span></> : <input required={f.required} type={f.type || 'text'} min={f.key==='recurrence_end_date'?values.shift_date:f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? '0.01' : undefined} maxLength={f.key === 'title' ? 150 : 254} className={control} value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} />}</>}
        </label>)}
        {section==='facilities'&&<fieldset className="space-y-3 rounded-xl border border-[#dfc77d] bg-[#fcf9ef] p-4"><legend className="px-1 font-serif text-base font-semibold">Additional manager / DON assignments</legend><p className="text-sm leading-6 text-slate-600">One account may be assigned to multiple facilities. The primary manager above remains the compatibility link; add other active managers and record each person’s facility-specific title.</p>{(data.profiles||[]).filter(person=>person.role==='facility_don'&&person.access_status==='ACTIVE').map(person=>{const assignments:Array<{profile_id:string;manager_title:string}>=Array.isArray(values.manager_assignments)?values.manager_assignments:[];const current=assignments.find(item=>item.profile_id===person.id);const primary=values.don_user_id===person.id;const checked=primary||Boolean(current);return <div key={person.id} className="space-y-2 rounded-xl border border-[#e1d4b0] bg-white p-3"><label className="flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-navy" checked={checked} disabled={primary} onChange={event=>setValues(value=>{const list:Array<{profile_id:string;manager_title:string}>=Array.isArray(value.manager_assignments)?value.manager_assignments:[];return{...value,manager_assignments:event.target.checked?[...list.filter(item=>item.profile_id!==person.id),{profile_id:person.id,manager_title:person.title_badge||'Facility manager'}]:list.filter(item=>item.profile_id!==person.id)};})}/><span>{person.full_name}{primary?' · Primary manager':''}</span></label>{checked&&<label className="grid gap-2 text-sm font-semibold">Manager title at this facility<input className={control} minLength={2} maxLength={100} required value={current?.manager_title||person.title_badge||'Director of Nursing'} onChange={event=>setValues(value=>{const list:Array<{profile_id:string;manager_title:string}>=Array.isArray(value.manager_assignments)?value.manager_assignments:[];return{...value,manager_assignments:[...list.filter(item=>item.profile_id!==person.id),{profile_id:person.id,manager_title:event.target.value}]};})}/></label>}</div>;})}</fieldset>}
        <label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input required type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-navy focus-visible:ring-2 focus-visible:ring-gold" />I reviewed and authorize this administrative change.</label>
        {error && <div role="alert" className="space-y-3 text-sm leading-6 text-red-800"><p>{error}</p>{recordConflict&&<button type="button" disabled={busy} className={action} onClick={()=>{void reloadLatestRecord();}}>Reload latest record</button>}</div>}
        <button disabled={busy} className={`${action} w-full !border-navy !bg-navy !text-white`} type="submit">{busy ? 'Saving…' : section==='shifts'?dispatchMode==='DIRECT_ASSIGN'?'Save Direct Assignment':'Publish OPEN Shift to Live Feed':'Save to agency database'}</button>
        <button type="button" disabled={busy} className={`${action} w-full`} onClick={() => { setEditing(null); setError(''); }}>Cancel editing</button>
      </form>}
    </>}
    {selectedStaff&&<CommandDrawer title="Staff Schedule & Profile" onClose={()=>setSelectedStaff(null)}>
      <section className="rounded-2xl bg-navy p-5 text-white"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#e8cd7f]">Staff compliance profile</p><h3 className="mt-2 font-serif text-2xl font-semibold">{selectedStaff.full_name}</h3><p className="mt-2 text-sm text-slate-300">{selectedStaff.title_badge||(selectedStaff.role==='clinician_rn'?'BSN, RN':'CNA / HHA')} · {selectedStaff.city||'City not recorded'}</p><p className="mt-1 text-sm text-slate-300">{selectedStaff.phone||'Phone not recorded'}</p><div className="mt-4 flex flex-wrap gap-2"><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">{selectedStaff.is_w2_verified?'Employment classification reviewed':'Employment review pending'}</span><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">COMAR 10.07.03 / 10.07.05</span></div><p className="mt-3 text-xs leading-5 text-slate-300">Employment review does not mean a W-2 has been issued or a professional license has been primary-source verified.</p></section>
      <button type="button" className={`${action} w-full !border-[#C59B27] !bg-[#C59B27] !text-navy`} onClick={()=>assignNewShift(selectedStaff)}>Assign New Shift to {selectedStaff.full_name}</button>
      <section><h3 className="font-serif text-lg font-semibold">My Assigned Shifts</h3><p className="mt-1 text-sm leading-6 text-slate-600">Strictly filtered by assigned_staff_id. Unassigned marketplace shifts are not included.</p><div className="mt-4 space-y-3">{staffShifts.map(shift=><article key={shift.id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{shift.shift_date} · {shift.start_time}–{shift.end_time} ET</p><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{shift.operational_status||shift.status}</span></div><p className="mt-2 text-sm text-slate-600">{shift.unit_or_care_type} · {String(shift.care_setting||shift.division).replace(/_/g,' ')}</p>{canRepost(shift)&&<button type="button" className={`${action} mt-3 !border-red-200 !text-red-800`} onClick={()=>setCalloutShift(shift)}>Report Call-Out / Re-Post to Live Feed</button>}</article>)}{!staffShifts.length&&<p className="rounded-xl bg-white p-4 text-sm text-slate-600">No live assigned shifts for this staff member.</p>}</div></section>
      <section><h3 className="font-serif text-lg font-semibold">Call-out pickup controls</h3><p className="mt-1 text-sm leading-6 text-slate-600">A staff member cannot reclaim the original called-out shift. Another shift on that date requires documented administrator approval.</p><div className="mt-3 space-y-3">{staffCalloutDates.map(item=><article key={item.date} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{item.date}</p><span className={`rounded-full px-3 py-1 text-xs font-semibold ${item.approved?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-900'}`}>{item.approved?'Same-day pickup approved':'Pickup restricted'}</span></div>{item.note&&<p className="mt-2 text-sm leading-6 text-slate-600">{item.note}</p>}<button type="button" className={`${action} mt-3 ${item.approved?'!border-red-200 !text-red-800':'!border-[#C59B27] !text-[#795b0c]'}`} onClick={()=>{setPickupApproval({date:item.date,approve:!item.approved});setPickupApprovalNote('');setPickupApprovalError('');}}>{item.approved?'Revoke same-day approval':'Approve same-day pickup'}</button><p className="mt-2 text-xs leading-5 text-slate-600">Original called-out shift remains blocked.</p></article>)}{!staffCalloutDates.length&&<p className="rounded-xl bg-white p-4 text-sm text-slate-600">No staff-reported call-out dates require review.</p>}</div></section>
      <section><h3 className="font-serif text-lg font-semibold">Credential summary</h3><div className="mt-3 space-y-2">{(data.credentials||[]).filter(item=>item.staff_id===selectedStaff.id).map(item=><p key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">{item.credential_type} · {item.status}<br/><span className="text-slate-600">Expires {item.expires_at||'not recorded'}</span></p>)}{!(data.credentials||[]).some(item=>item.staff_id===selectedStaff.id)&&<p className="text-sm text-slate-600">No credential records are visible.</p>}</div></section>
    </CommandDrawer>}
    {selectedClient&&<CommandDrawer title="Care Recipient Profile & Care Plan" onClose={()=>setSelectedClient(null)}>
      <section className="rounded-2xl bg-navy p-5 text-white"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#e8cd7f]">Client Intake & Care Recipients</p><h3 className="mt-2 font-serif text-2xl font-semibold">{selectedClient.client_name}</h3><p className="mt-3 text-sm leading-6 text-slate-300">{selectedClient.address}, {selectedClient.city}, {selectedClient.state||'MD'} {selectedClient.postal_code||''}</p><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-slate-300">Payer</dt><dd className="font-semibold">{String(selectedClient.payer_type||'Not recorded').replace(/_/g,' ')}</dd></div><div><dt className="text-slate-300">Guardian</dt><dd className="font-semibold">{guardianName(selectedClient.guardian_id)}</dd></div><div><dt className="text-slate-300">Supervising RN</dt><dd className="font-semibold">{(data.profiles||[]).find(person=>person.id===selectedClient.supervising_rn_id)?.full_name||selectedClient.supervising_rn_name||'Not assigned'}</dd></div><div><dt className="text-slate-300">Next 45/120-day RN visit</dt><dd className="font-semibold">{selectedClient.next_rn_supervisory_visit||'Not scheduled'}</dd></div></dl></section>
      <form className="space-y-4 rounded-2xl border border-[#dfc77d] bg-white p-4" onSubmit={saveCarePlan}><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Dedicated editable care plan</p><h3 className="mt-2 font-serif text-xl font-semibold">Clinical instructions & ADLs</h3></div><label className="grid gap-2 text-sm font-semibold">Care plan title<input required minLength={2} maxLength={150} className={control} value={careDraft.care_plan_title||''} onChange={event=>setCareDraft(value=>({...value,care_plan_title:event.target.value}))}/></label><fieldset className="space-y-2"><legend className="text-sm font-semibold">ADL & clinical care tasks</legend>{['Bathing','Gait-Belt Mobility','Medication Reminder','Vitals Check'].map(task=><label key={task} className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-navy" checked={(careDraft.care_plan_tasks||[]).includes(task)} onChange={()=>setCareDraft(value=>{const tasks:string[]=Array.isArray(value.care_plan_tasks)?value.care_plan_tasks:[];return{...value,care_plan_tasks:tasks.includes(task)?tasks.filter(item=>item!==task):[...tasks,task]};})}/>{task}</label>)}</fieldset><label className="grid gap-2 text-sm font-semibold">Additional tasks · one per line<textarea rows={5} className={control} value={(careDraft.care_plan_tasks||[]).filter((task:string)=>!['Bathing','Gait-Belt Mobility','Medication Reminder','Vitals Check'].includes(task)).join('\n')} onChange={event=>{const presets=(careDraft.care_plan_tasks||[]).filter((task:string)=>['Bathing','Gait-Belt Mobility','Medication Reminder','Vitals Check'].includes(task));setCareDraft(value=>({...value,care_plan_tasks:[...presets,...event.target.value.split('\n')]}));}}/></label><label className="grid gap-2 text-sm font-semibold">Clinical instructions<textarea rows={6} maxLength={5000} className={control} value={careDraft.clinical_notes||''} onChange={event=>setCareDraft(value=>({...value,clinical_notes:event.target.value}))}/></label><label className="grid gap-2 text-sm font-semibold">Preferred schedule<textarea rows={3} maxLength={1000} className={control} value={careDraft.preferred_schedule||''} onChange={event=>setCareDraft(value=>({...value,preferred_schedule:event.target.value}))}/></label><button disabled={busy} className={`${action} w-full !border-navy !bg-navy !text-white`}>{busy?'Saving care plan…':'Save Care Plan'}</button></form>
      <section><h3 className="font-serif text-lg font-semibold">Recipient’s Scheduled Shifts</h3><div className="mt-3 space-y-3">{clientShifts.map(shift=><article key={shift.id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{shift.shift_date} · {shift.start_time}–{shift.end_time} ET</p><span className="text-xs font-semibold">{shift.operational_status||shift.status}</span></div><p className="mt-2 text-sm text-slate-600">{shift.assigned_staff_id?profileName(shift.assigned_staff_id):shift.is_posted_to_live_feed?'Unassigned · Live Shift Feed':'Unassigned'}</p>{canRepost(shift)&&<button type="button" className={`${action} mt-3 !border-red-200 !text-red-800`} onClick={()=>setCalloutShift(shift)}>Report Call-Out / Re-Post to Live Feed</button>}</article>)}{!clientShifts.length&&<p className="rounded-xl bg-white p-4 text-sm text-slate-600">No live shifts are linked to this recipient.</p>}</div></section>
    </CommandDrawer>}
    {calloutShift&&<div className="fixed inset-0 z-[110] grid place-items-center bg-navy/50 p-4" role="presentation"><form role="dialog" aria-modal="true" aria-label="Report call-out and broadcast shift" onSubmit={reportCallout} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-red-700">Urgent coverage escalation</p><h2 className="mt-2 font-serif text-xl font-semibold">Report Call-Out / Re-Post to Live Feed</h2><p className="mt-2 text-sm leading-6 text-slate-600">{calloutShift.shift_date} · {calloutShift.start_time}–{calloutShift.end_time} ET · {profileName(calloutShift.assigned_staff_id)}</p></div><label className="grid gap-2 text-sm font-semibold">Call-Out Reason<select className={control} value={calloutReason} onChange={event=>setCalloutReason(event.target.value)}><option value="SICK_MEDICAL">Sick / Medical</option><option value="EMERGENCY">Emergency</option><option value="SCHEDULE_CONFLICT">Schedule Conflict</option><option value="NO_SHOW">No-Show</option></select></label><label className="grid gap-2 text-sm font-semibold">Urgent pickup bonus · $/hour<input className={control} type="number" min="0" max="25" step=".5" value={calloutBonus} onChange={event=>setCalloutBonus(event.target.value)}/></label><p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">This removes the current staff assignment, preserves the previous staff ID for audit, and broadcasts the OPEN shift to eligible clinicians.</p>{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}<button disabled={busy} className={`${action} w-full !border-red-700 !bg-red-700 !text-white`}>{busy?'Broadcasting…':'Confirm & Broadcast to Live Feed'}</button><button type="button" disabled={busy} className={`${action} w-full`} onClick={()=>setCalloutShift(null)}>Cancel</button></form></div>}
    {pickupApproval&&selectedStaff&&<div className="fixed inset-0 z-[120] grid place-items-center bg-navy/50 p-4" role="presentation"><form role="dialog" aria-modal="true" aria-label="Call-out date pickup approval" onSubmit={savePickupApproval} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#795b0c]">Administrator decision</p><h2 className="mt-2 font-serif text-xl font-semibold">{pickupApproval.approve?'Approve same-day pickup':'Revoke same-day approval'}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{selectedStaff.full_name} · {pickupApproval.date}</p></div><p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">This decision controls other live-feed shifts on the call-out date. The original called-out shift remains blocked.</p><label className="grid gap-2 text-sm font-semibold">Decision note<textarea required minLength={5} maxLength={500} rows={4} className={control} value={pickupApprovalNote} onChange={event=>setPickupApprovalNote(event.target.value)} placeholder="Document the supervisor review and reason."/></label>{pickupApprovalError&&<p role="alert" className="text-sm leading-6 text-red-800">{pickupApprovalError}</p>}<button disabled={busy} className={`${action} w-full !border-navy !bg-navy !text-white`}>{busy?'Saving decision…':pickupApproval.approve?'Approve pickup eligibility':'Revoke approval'}</button><button type="button" disabled={busy} className={`${action} w-full`} onClick={()=>setPickupApproval(null)}>Cancel</button></form></div>}
    <p className="text-sm leading-6 text-slate-600">Changes are administrator-only and audited. Archiving preserves care history. Publishing makes only the designated content publicly readable.</p>
  </section>;
}

type Published = { channel: string; title: string; body: string; phone: string; email: string };
function usePublished() {
  const [content, setContent] = useState<Published[]>([]), [state, setState] = useState('loading');
  useEffect(() => {
    let active = true,requestVersion=0;
    async function load() {
      const request=++requestVersion;
      try{
        const { data, error } = await supabase.rpc('orellis_public_content');
        if (active&&request===requestVersion) { setContent(error ? [] : data || []); setState(error ? 'unavailable' : 'ready'); }
      }catch{if(active&&request===requestVersion){setContent([]);setState('unavailable');}}
    }
    const visibleLoad=()=>{if(!document.hidden)void load();};
    void load(); window.addEventListener('focus', visibleLoad);window.addEventListener('orellis-public-content-updated',visibleLoad);document.addEventListener('visibilitychange',visibleLoad);
    const timer=window.setInterval(visibleLoad,60000);
    return () => { active = false; window.clearInterval(timer);window.removeEventListener('focus', visibleLoad);window.removeEventListener('orellis-public-content-updated',visibleLoad);document.removeEventListener('visibilitychange',visibleLoad); };
  }, []);
  return { content, state };
}
export function AgencyDispatchContact() {
  const { content, state } = usePublished();
  const [requested, setRequested] = useState(false);
  const item = [content.find(c => c.channel === 'mobile'), content.find(c => c.channel === 'website')].find(c => dispatchPhone(c?.phone));
  const phone = dispatchPhone(item?.phone);
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-navy">
    <h3 className="font-serif text-xl font-semibold">Call agency support</h3>
    <p className="text-sm leading-7 text-slate-600">For non-emergency staffing and dispatch assistance. Calling opens your device’s phone app; this app cannot confirm connection, response time, or coverage.</p>
    {state === 'loading' ? <p role="status" className="text-sm">Loading published agency contact…</p> : phone ? <>
      <p className="break-words text-base font-semibold">{item?.phone}</p>
      <a href={`tel:${phone}`} onClick={() => setRequested(true)} className={primaryLink}>Open phone app to call agency</a>
      <p className="text-sm leading-7 text-slate-600">Number from agency-published contact information. If your device cannot place calls, dial the number above on a phone. No patient information is included in this link.</p>
    </> : <p role="status" className="text-sm leading-7 text-amber-950">{state === 'unavailable' ? 'Agency contact could not be loaded. Retry by reopening support or use your care or employment agreement.' : 'No valid agency phone number is published. Ask an administrator to publish the authorized support number under Website & mobile app. Until then, use your care or employment agreement.'}</p>}
    {requested && <p role="status" className="text-sm leading-7">Phone app requested—not confirmation of a connected call. If no dialer opened, dial the displayed number manually.</p>}
    <p className="text-sm leading-7 text-slate-600">Incident reports and coverage messages are not submitted here. For a medical emergency, call 911 and follow your emergency protocol.</p>
  </section>;
}
export function MobileWelcome() {
  const { content } = usePublished(); const item = content.find(c => c.channel === 'mobile');
  const cms=usePublicCms(),welcome=cms.documents['app.welcome']&&cmsSection(cms.documents['app.welcome'],'welcome');
  const title=welcome?.fields.title||item?.title;
  if (/^care rooted in community[.!]?\s*$/i.test(title?.trim()??'')) return null;
  const href=welcome?.fields.cta_href||'/workspace', cta=welcome?.fields.cta_label||'Open your workspace';
  const sitePath=/^\/website(?:[/?#]|$)/i.test(href) ? href : href==='#contact' ? '/website#contact' : undefined;
  return item||welcome ? <aside className="my-4 space-y-2 rounded-xl border border-[#e3d4a8] bg-[#fcf9ef] p-4"><h2 className="font-serif text-base font-semibold">{title}</h2><p className="whitespace-pre-wrap break-words text-sm leading-6">{welcome?.fields.body||item?.body}</p>{welcome&&(sitePath?<PublicWebsiteLink sitePath={sitePath} className={primaryLink}>{cta}</PublicWebsiteLink>:<a href={href} className={primaryLink}>{cta}</a>)}{item?.phone && <p className="break-words text-sm">{item.phone}</p>}{item?.email && <p className="break-all text-sm">{item.email}</p>}</aside> : null;
}
