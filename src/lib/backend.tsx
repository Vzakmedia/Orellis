import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { projectId, publicAnonKey } from '../../utils/supabase/info';
import migration from '../../supabase/migrations/20261202000000_orellis.sql?raw';
import adminMigration from '../../supabase/migrations/20261203000000_admin.sql?raw';
import familyFacilityOnboardingMigration from '../../supabase/migrations/20270123000000_admin_family_facility_onboarding_repair.sql?raw';
import adminRoleMigration from '../../supabase/migrations/20270129000000_administrative_role_foundation.sql?raw';
import delegatedAdminMigration from '../../supabase/migrations/20270131000000_delegated_admin_rpc_conversion.sql?raw';
import administratorRoleManagementMigration from '../../supabase/migrations/20270201000000_administrator_onboarding_and_role_management.sql?raw';
import administratorCompanyStaffMigration from '../../supabase/migrations/20270202000000_administrators_as_company_staff.sql?raw';
import { credentialFile, credentialTypeForSubmission, submitCredential } from './credential-submission';

export const supabase = createClient(`https://${projectId}.supabase.co`, publicAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'orellis-auth-session' },
});
export type AccountRole = 'family' | 'caregiver_cna' | 'clinician_rn' | 'facility_don';
export const seededAccounts: Record<AccountRole, { id: string; name: string }> = {
  family: { id: '22222222-2222-2222-2222-222222222222', name: 'Eleanor Vance' },
  facility_don: { id: '33333333-3333-3333-3333-333333333333', name: 'Marcus Sterling, BSN, RN' },
  caregiver_cna: { id: '44444444-4444-4444-4444-444444444444', name: 'Amara Okafor, CNA' },
  clinician_rn: { id: '55555555-5555-5555-5555-555555555555', name: 'David Mensah, BSN, RN' },
};
export const ARTHUR_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
export const FACILITY_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const persistedDemoProfileIds=new Set(Object.values(seededAccounts).map(account=>account.id));
function persistedDemoShift(row:Raw,restoredLegacyFacility=false){return Boolean(row.is_demo)||row.client_id===ARTHUR_ID||(row.facility_id===FACILITY_ID&&!restoredLegacyFacility)||persistedDemoProfileIds.has(row.assigned_staff_id)||persistedDemoProfileIds.has(row.floating_staff_id);}
export type AdminCapability='platform.full_access'|'operations.manage'|'clinical_compliance.manage'|'finance.manage'|'communications.manage';
const adminCapabilityKeys:AdminCapability[]=['platform.full_access','operations.manage','clinical_compliance.manage','finance.manage','communications.manage'];
export type Profile = { id: string; auth_user_id: string | null; full_name: string; email?: string; role: AccountRole | 'admin'; city: string; w2_verified: boolean; avatar_url?: string; avatar_path?: string; phone?: string; title_badge?: string; bio?: string; access_status?: string };
export type Facility = { id: string; facility_name: string; don_user_id: string; facility_type: string; address?: string; city: string; state?: string; postal_code?: string; contact_phone?: string; website?: string; logo_path?: string | null; logo_url?: string; profile_revision?: number; net_terms: string; rn_bill_rate: number; lpn_bill_rate: number; cna_bill_rate: number; agency_fee_percent?: number; service_latitude?: number | null; service_longitude?: number | null; geofence_radius_m?: number | null };
export type FacilityManager = { facility_id: string; profile_id: string; manager_title: string; active: boolean; is_primary: boolean };
export type ShiftRow = { id: string; recipient_id: string | null; facility_id: string | null; division: string; care_setting: 'FACILITY'|'HOSPITAL'|'GROUP_HOME'|'PRIVATE_HOME_CARE'; title: string; city: string; unit: string; role_required: string; required_role: AccountRole; starts_at: string; ends_at: string; shift_date: string; recurrence_end_date?: string|null; recurrence_pattern?: 'DAILY'|'WEEKLY'|'WEEKDAYS'|null; schedule_weekdays?:number[]|null; schedule_off_dates?:string[]; permanent_assignment?:boolean; start_time: string; end_time: string; pay_rate: number; bill_rate: number; shift_type?: 'ONE_TIME'|'RECURRING'|'PERMANENT'; urgent_callout?: boolean; urgent: boolean; assignee_id: string | null; floating_staff_id: string | null; is_posted_to_live_feed?: boolean; previous_staff_id?:string|null; call_out_reason?:string|null; call_out_reported_at?:string|null; call_out_reported_by?:string|null; call_out_coverage_source?:'PENDING'|'FLOATING'|'LIVE_FEED'|null; call_out_notice_minutes?:number|null; call_out_late_notice?:boolean|null; call_out_pickup_approved_at?:string|null; call_out_pickup_approved_by?:string|null; call_out_pickup_approval_note?:string|null; status: string; approved_at?: string; approval_note?: string; is_demo?: boolean; care_plan_tasks: string[]; care_plan_summary: string; care_plan_adjustment_note?: string|null; care_plan_adjusted_at?: string|null };
export type CareState = { start: number; end: number; tasks: string[]; note: string; meal: boolean; signature: string; signatureImage?: string; [key: string]: unknown };
export type EvvRow = { id: string; shift_id: string; recipient_id: string; clinician_id: string; started_at: string; ended_at: string | null; care_state: CareState; revision: number; meal_break_minutes: number; location_verified: boolean; clock_in_latitude: number | null; clock_in_longitude: number | null; clock_in_accuracy_m: number | null; clock_in_distance_m: number | null; clock_out_location_verified: boolean; clock_out_latitude: number | null; clock_out_longitude: number | null; clock_out_accuracy_m: number | null; clock_out_distance_m: number | null; auto_clocked_out: boolean; auto_payable_seconds?: number; auto_meal_minutes?: number; family_ack: { name: string; image: string; at: string } | null };
export type Credential = { id: string; staff_id: string; kind: string; file_name: string; file_path: string; expires_on: string; status: string; created_at: string; license_number: string | null; verified_by: string | null };
export type CareMessage = { id: string; sender_id: string; recipient_id: string; body: string; kind: string; created_at: string };
export type Recipient = { id: string; full_name: string; preferred_name?: string; about_me?: string; avatar_url?: string; guardian_id?: string|null; care_recipient_profile_id?: string|null; address?: string; city: string; state?: string; postal_code?: string; agency_fee_percent?: number; service_latitude?: number | null; service_longitude?: number | null; geofence_radius_m?: number | null; supervising_rn: string | null; supervising_rn_id?: string|null; next_rn_visit: string | null; care_plan: { summary: string; tasks: string[] }; safety_checks: { label: string; complete: boolean }[] };
type Raw = Record<string, any>;
const blankVisit = (): CareState => ({ start: 0, end: 0, tasks: [], note: '', meal: false, signature: '' });
export function visitFromRow(row?: EvvRow): CareState {
  return row ? { ...blankVisit(), ...row.care_state, start: Date.parse(row.started_at), end: row.ended_at ? Date.parse(row.ended_at) : 0 } : blankVisit();
}
export function timecardHours(row: EvvRow, shift: ShiftRow) {
  if (!row.ended_at) return 0;
  const start = Date.parse(row.started_at), end = Date.parse(row.ended_at);
  if (!row.auto_clocked_out) return Math.max(0, (end - start - row.meal_break_minutes * 60000) / 3600000);
  if (row.auto_payable_seconds != null) return row.auto_payable_seconds / 3600;
  const from = Math.max(start, Date.parse(shift.starts_at)), through = Math.min(end, Date.parse(shift.ends_at));
  const mealIn = Number(row.care_state.mealStartedAt || 0), mealOut = Number(row.care_state.mealEndedAt || 0);
  const meal = mealIn ? mealOut ? Math.max(0, Math.min(through,mealOut)-Math.max(from,mealIn)) : 0 : row.meal_break_minutes * 60000;
  return Math.min(24, Math.max(0, (through - from - meal) / 3600000));
}
function message(error: unknown) { return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Unable to reach the secure care service. Please retry.'; }
function announce(title: string, detail: string) { window.dispatchEvent(new CustomEvent('orellis-toast', { detail: { title, detail } })); }
function sameJson(left: unknown, right: unknown) { return JSON.stringify(left) === JSON.stringify(right); }
function replaceIfChanged<T>(next: T) { return (previous: T) => sameJson(previous, next) ? previous : next; }
export function prioritizedStaffShift(shifts: ShiftRow[], profileId?: string, selectedShiftId?: string | null, now = Date.now()) {
  if (!profileId) return undefined;
  const assigned = (shift: ShiftRow) => shift.assignee_id === profileId || shift.floating_staff_id === profileId;
  const chronological = (left: ShiftRow, right: ShiftRow) => Date.parse(left.starts_at) - Date.parse(right.starts_at) || left.id.localeCompare(right.id);
  return shifts.filter(shift => assigned(shift) && shift.status === 'active').sort(chronological)[0]
    || shifts.filter(shift => assigned(shift) && shift.status === 'confirmed' && Date.parse(shift.ends_at) > now).sort(chronological)[0]
    || shifts.find(shift => shift.id === selectedShiftId && assigned(shift) && !['cancelled', 'completed', 'approved'].includes(shift.status))
    || shifts.filter(shift => assigned(shift) && ['completed', 'approved'].includes(shift.status)).sort(chronological).at(-1);
}
function normalizeProfile(p: Raw): Profile {
  return { ...p, avatar_url: 'avatar_path' in p ? '' : p.avatar_url || p.photo_url || p.profile_image_url || p.image_url || '', w2_verified: Boolean(p.is_w2_verified) } as Profile;
}
const photoCache = new Map<string, { url: string; expires: number }>();
async function profileWithPhoto(raw: Raw): Promise<Profile> {
  const profile = normalizeProfile(raw);
  if (!profile.avatar_path) return profile;
  const cached = photoCache.get(profile.avatar_path);
  if (cached && cached.expires > Date.now()) return { ...profile, avatar_url: cached.url };
  const { data, error } = await supabase.storage.from('profile-photos').createSignedUrl(profile.avatar_path, 3600);
  if (!error && data) { photoCache.set(profile.avatar_path, { url: data.signedUrl, expires: Date.now() + 3300000 }); profile.avatar_url = data.signedUrl; }
  return profile;
}
async function clientWithPhoto(raw: Raw): Promise<Raw> {
  if (!raw.avatar_path) return { ...raw, avatar_url: '' };
  const cached = photoCache.get(raw.avatar_path);
  if (cached && cached.expires > Date.now()) return { ...raw, avatar_url: cached.url };
  const { data, error } = await supabase.storage.from('profile-photos').createSignedUrl(raw.avatar_path, 3600);
  if (error || !data) return { ...raw, avatar_url: '' };
  photoCache.set(raw.avatar_path, { url: data.signedUrl, expires: Date.now() + 3300000 });
  return { ...raw, avatar_url: data.signedUrl };
}
async function facilityWithLogo(raw: Raw): Promise<Facility> {
  const facility = { ...raw, logo_url: '' } as Facility;
  if (!facility.logo_path) return facility;
  const cached = photoCache.get(facility.logo_path);
  if (cached && cached.expires > Date.now()) return { ...facility, logo_url: cached.url };
  const { data, error } = await supabase.storage.from('facility-logos').createSignedUrl(facility.logo_path, 3600);
  if (!error && data) {
    photoCache.set(facility.logo_path, { url: data.signedUrl, expires: Date.now() + 3300000 });
    facility.logo_url = data.signedUrl;
  }
  return facility;
}
// Compatibility adapter: UI names stay stable; every database query uses the supplied schema.
export function easternInstant(date: string, time: string, nextDay = false) {
  const parsed = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(time.trim());
  if (!parsed) throw new Error(`Unrecognized shift time "${time}". Use HH:MM or h:mm AM/PM.`);
  let hour = Number(parsed[1]); if (parsed[3]) hour = hour % 12 + (parsed[3].toUpperCase() === 'PM' ? 12 : 0);
  const target = new Date(`${date}T00:00:00Z`); target.setUTCDate(target.getUTCDate() + Number(nextDay)); target.setUTCHours(hour, Number(parsed[2]));
  let guess = target.getTime();
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
    const represented = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    guess += target.getTime() - represented;
  }
  return new Date(guess).toISOString();
}
function normalizeShift(s: Raw, clients: Raw[], facilities: Raw[], evv: Raw[]): ShiftRow {
  const client = clients.find(c => c.id === s.client_id), facility = facilities.find(f => f.id === s.facility_id);
  const baselineTasks=Array.isArray(client?.care_plan_tasks)?client.care_plan_tasks.filter((task:unknown):task is string=>typeof task==='string'):[];
  const overrideTasks=Array.isArray(s.care_plan_tasks_override)?s.care_plan_tasks_override.filter((task:unknown):task is string=>typeof task==='string'&&baselineTasks.includes(task)):null;
  const log = evv.find(e => e.shift_id === s.id);
  const start = easternInstant(s.shift_date, s.start_time);
  let end = easternInstant(s.shift_date, s.end_time);
  if (end <= start) end = easternInstant(s.shift_date, s.end_time, true);
  const status = String(s.status).toLowerCase();
  return { ...s, id: s.id, division: s.division, shift_date: s.shift_date, start_time: s.start_time, end_time: s.end_time,
    pay_rate: Number(s.pay_rate), bill_rate: Number(s.bill_rate),
    recipient_id: s.client_id, assignee_id: s.assigned_staff_id, floating_staff_id:s.floating_staff_id||null, care_setting:s.care_setting||(s.client_id?'PRIVATE_HOME_CARE':'FACILITY'), title: client?.client_name || facility?.facility_name || s.unit_or_care_type,
    facility_id: s.facility_id, city: client?.city || facility?.city || '', unit: s.unit_or_care_type,
    role_required: s.role_required, required_role: s.role_required.toUpperCase() === 'RN' ? 'clinician_rn' : 'caregiver_cna',
    starts_at: start, ends_at: end, shift_type: s.shift_type||'ONE_TIME', recurrence_pattern:s.recurrence_pattern||null, urgent_callout: Boolean(s.urgent_callout), urgent: Boolean(s.urgent_callout)||Number(s.urgent_bonus) > 0, is_posted_to_live_feed:Boolean(s.is_posted_to_live_feed),previous_staff_id:s.previous_staff_id||null,call_out_reason:s.call_out_reason||null,call_out_reported_at:s.call_out_reported_at||null,call_out_reported_by:s.call_out_reported_by||null,call_out_coverage_source:s.call_out_coverage_source||null,call_out_notice_minutes:s.call_out_notice_minutes==null?null:Number(s.call_out_notice_minutes),call_out_late_notice:s.call_out_late_notice==null?null:Boolean(s.call_out_late_notice),call_out_pickup_approved_at:s.call_out_pickup_approved_at||null,call_out_pickup_approved_by:s.call_out_pickup_approved_by||null,call_out_pickup_approval_note:s.call_out_pickup_approval_note||null,is_demo:Boolean(s.is_demo),
    status: log?.clock_in_at && !log.clock_out_at && status === 'confirmed' ? 'active' : status,
    care_plan_tasks:overrideTasks||baselineTasks,care_plan_summary:String(client?.care_plan_summary||''),care_plan_adjustment_note:s.care_plan_adjustment_note||null,care_plan_adjusted_at:s.care_plan_adjusted_at||null,
  };
}
function normalizeLog(e: Raw, shifts: ShiftRow[]): EvvRow {
  const shift = shifts.find(s => s.id === e.shift_id);
  return { id: e.id, shift_id: e.shift_id, recipient_id: shift?.recipient_id || '', clinician_id: shift?.assignee_id || '',
    started_at: e.clock_in_at, ended_at: e.clock_out_at, revision: e.revision || 0, family_ack: e.family_ack || null,
    meal_break_minutes: Number(e.meal_break_minutes || 0), location_verified: e.clock_in_distance_m != null,
    clock_in_latitude: e.clock_in_latitude == null ? null : Number(e.clock_in_latitude), clock_in_longitude: e.clock_in_longitude == null ? null : Number(e.clock_in_longitude),
    clock_in_accuracy_m: e.clock_in_accuracy_m == null ? null : Number(e.clock_in_accuracy_m), clock_in_distance_m: e.clock_in_distance_m == null ? null : Number(e.clock_in_distance_m),
    clock_out_location_verified:e.clock_out_distance_m!=null,
    clock_out_latitude:e.clock_out_latitude==null?null:Number(e.clock_out_latitude),clock_out_longitude:e.clock_out_longitude==null?null:Number(e.clock_out_longitude),
    clock_out_accuracy_m:e.clock_out_accuracy_m==null?null:Number(e.clock_out_accuracy_m),clock_out_distance_m:e.clock_out_distance_m==null?null:Number(e.clock_out_distance_m),
    auto_clocked_out: Boolean(e.auto_clocked_out),
    auto_payable_seconds:e.auto_payable_seconds==null?undefined:Number(e.auto_payable_seconds),
    auto_meal_minutes:e.auto_meal_minutes==null?undefined:Number(e.auto_meal_minutes),
    care_state: { ...blankVisit(), tasks: Array.isArray(e.tasks_completed) ? e.tasks_completed : [], note: e.progress_note || '',
      signature: e.signer_name || '', signatureImage: e.signature_image || '', vitals: e.vitals,
      meal: Number(e.meal_break_minutes) > 0 || Boolean(e.meal_started_at),
      mealStartedAt: e.meal_started_at ? Date.parse(e.meal_started_at) : 0,
      mealEndedAt: e.meal_ended_at ? Date.parse(e.meal_ended_at) : 0,
      recordedMealMinutes: Number(e.meal_break_minutes || 0) },
  };
}
let workspace: Record<string, unknown> | null = null;
export function liveWorkspaceActive() { return workspace !== null; }
export function readRemoteWorkspace<T>(key: string, fallback: T): T | undefined {
  if (!workspace) return undefined;
  if (!(key in workspace)) workspace[key] = fallback;
  return workspace[key] as T;
}
export function persistRemoteWorkspace(key: string, value: unknown) {
  if (!workspace) return false;
  if (JSON.stringify(workspace[key]) !== JSON.stringify(value)) {
    workspace[key] = value;
    announce('Session-only preference', 'This preference is available for this session only and is not saved across devices.');
  }
  return true; // Never fall through to patient-data localStorage in live mode.
}
type PostRequest = { role: string; unit: string; dates: string[]; start: string; end: string; urgent: boolean };
type Backend = {
  mode: 'signed-out' | 'demo' | 'live'; demoRole: AccountRole | null; profile: Profile | null; session: Session | null;
  adminCapabilities: AdminCapability[];
  loading: boolean; ready: boolean; setupNeeded: boolean; error: string; sync: string; realtime: boolean;
  selectedAccount: AccountRole | null; chooseAccount: (role: AccountRole | null) => Promise<void>;
  retryAccess: () => void;
  shifts: ShiftRow[]; logs: EvvRow[]; credentials: Credential[]; facilities: Facility[]; facilityManagers: FacilityManager[]; messages: CareMessage[]; recipients: Recipient[]; team: Profile[];
  currentShift: ShiftRow | undefined; visit: CareState; preferenceVersion: number;
  startDemo: (role: AccountRole) => Promise<void>; signOut: () => Promise<void>; refresh: () => Promise<void>;
  updateVisit: (value: object) => void; flushVisit: () => Promise<void>; discardDraft: () => void;
  claimShift: (id: string, cancel?: boolean) => Promise<void>; selectShift: (id: string) => void;
  reportCallout: (id:string,reason:string,lateNoticeAcknowledged:boolean) => Promise<{notice_minutes:number;late_notice:boolean}>;
  startVisit: (latitude:number,longitude:number,accuracy:number) => Promise<void>;
  finishVisit: (value:CareState,latitude:number,longitude:number,accuracy:number) => Promise<void>;
  postShifts: (request: PostRequest & { staff_needed: number }, facilityId: string) => Promise<void>; managePostedShift: (id:string,request:PostRequest|null) => Promise<void>; approveShift: (id: string, note: string) => Promise<void>;
  sendMessage: (clientId: string, requestId: string, kind: 'MESSAGE' | 'CARE_REQUEST', body: string) => Promise<void>;
  adjustShiftCarePlan: (id: string, tasks: string[], note: string) => Promise<void>;
  acknowledge: (id: string, name: string, image: string) => Promise<void>;
  uploadCredential: (kind: string, file: File, expiresOn: string, licenseNumber?: string) => Promise<{ id: string; reviewError: string }>;
  requestCredentialReview: (id: string) => Promise<void>; openCredential: (credential: Credential) => Promise<void>;
};
const Context = createContext<Backend | null>(null);
export function useBackend() { const value = useContext(Context); if (!value) throw new Error('Missing Orellis backend provider'); return value; }
export function BackendProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null), [profile, setProfile] = useState<Profile | null>(null);
  const [adminCapabilities,setAdminCapabilities]=useState<AdminCapability[]>([]);
  const [demoRole, setDemoRole] = useState<AccountRole | null>(() => {
    const requested = window.location.pathname === '/demo' ? new URLSearchParams(window.location.search).get('role') : null;
    if (requested && Object.prototype.hasOwnProperty.call(seededAccounts, requested)) {
      try { sessionStorage.setItem('orellis-demo-role', requested); } catch { /* In-memory demo still works. */ }
      return requested as AccountRole;
    }
    try { const role = sessionStorage.getItem('orellis-demo-role'); return role && Object.prototype.hasOwnProperty.call(seededAccounts, role) ? role as AccountRole : null; } catch { return null; }
  }), [selectedAccount, setSelectedAccount] = useState<AccountRole | null>(null);
  const demoIntent = useRef(Boolean(demoRole));
  const selectedRef = useRef(selectedAccount); selectedRef.current = selectedAccount;
  const [loading, setLoading] = useState(true), [ready, setReady] = useState(false), [setupNeeded, setSetupNeeded] = useState(false);
  const [error, setError] = useState(''), [sync, setSync] = useState('Connecting'), [realtime, setRealtime] = useState(false);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [shifts, setShifts] = useState<ShiftRow[]>([]), [logs, setLogs] = useState<EvvRow[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]), [recipients, setRecipients] = useState<Recipient[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]), [facilityManagers,setFacilityManagers]=useState<FacilityManager[]>([]), [team, setTeam] = useState<Profile[]>([]);
  const [visit, setVisit] = useState<CareState>(blankVisit), [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const identity = useRef<string | null>(null), pending = useRef<CareState | null>(null), draft = useRef<CareState>(blankVisit());
  const activeFlush = useRef<Promise<void> | null>(null), revision = useRef(0), lastError = useRef(''), uploading = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), refreshGeneration = useRef(0);
  const mode = demoRole ? 'demo' : profile ? 'live' : 'signed-out';
  const currentShift = prioritizedStaffShift(shifts, profile?.id, selectedShiftId);
  const current = useRef(currentShift); current.current = currentShift;
  const refresh = useCallback(async () => {
    const user = identity.current, generation = ++refreshGeneration.current;
    if (!user) return;
    const expiry = await supabase.rpc('orellis_expire_started_shift_feed');
    if (expiry.error) {
      console.warn('Started-shift feed cleanup is unavailable; continuing with filtered live reads.');
    }
    const [results,managerResult] = await Promise.all([Promise.all([
      supabase.from('shifts').select('*').order('shift_date').order('start_time').order('id'),
      supabase.from('evv_logs').select('*').order('clock_in_at', { ascending: false }),
      supabase.from('credentials').select('*').order('updated_at', { ascending: false }),
      supabase.from('clients').select('*'), supabase.from('facilities').select('*'),
      supabase.from('profiles').select('*'),
    ]),supabase.from('facility_managers').select('*').eq('active',true)]);
    if (identity.current !== user || generation !== refreshGeneration.current) return;
    const failure = results.find(r => r.error)?.error;
    if (failure) { setError(message(failure)); setSync('Sync failed'); throw failure; }
    const own = (results[5].data || []).find(p => p.auth_user_id === user);
    if (own?.access_status && own.access_status !== 'ACTIVE') {
      workspace = null; setProfile(null); setReady(false); setShifts([]); setLogs([]); setCredentials([]); setRecipients([]); setFacilities([]); setFacilityManagers([]); setTeam([]);
      setError('Your account access has been paused by the administrator. Contact your agency.'); return;
    }
    const liveProfileRows=(results[5].data||[]).filter(p=>Boolean(p.auth_user_id)||!persistedDemoProfileIds.has(p.id));
    const hydratedProfiles = await Promise.all(liveProfileRows.map(profileWithPhoto));
    if (identity.current !== user || generation !== refreshGeneration.current) return;
    const ownProfile = hydratedProfiles.find(p => p.auth_user_id === user);
    if (ownProfile) setProfile(replaceIfChanged<Profile | null>(ownProfile));
    const restoredLegacyFacility=(results[4].data||[]).some(f=>f.id===FACILITY_ID&&(results[5].data||[]).some(p=>p.id===f.don_user_id&&Boolean(p.auth_user_id)&&!persistedDemoProfileIds.has(p.id)));
    const rawShiftRows=(results[0].data||[]).filter(s=>!persistedDemoShift(s,restoredLegacyFacility));
    const liveShiftIds=new Set(rawShiftRows.map(s=>s.id));
    const rawLogs=(results[1].data||[]).filter(e=>liveShiftIds.has(e.shift_id));
    const clients=await Promise.all((results[3].data||[]).filter(c=>c.id!==ARTHUR_ID).map(clientWithPhoto));
    const rawFacilities=(results[4].data||[]).filter(f=>f.id!==FACILITY_ID||restoredLegacyFacility);
    const fs=await Promise.all(rawFacilities.map(facilityWithLogo));
    if (identity.current !== user || generation !== refreshGeneration.current) return;
    const normalizedShifts = rawShiftRows.map(s => normalizeShift(s, clients, fs, rawLogs))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));
    setShifts(replaceIfChanged(normalizedShifts)); setLogs(replaceIfChanged(rawLogs.map(e => normalizeLog(e, normalizedShifts))));
    const assignments:FacilityManager[]=managerResult.error
      ? rawFacilities.filter(f=>f.don_user_id===ownProfile?.id).map(f=>({facility_id:f.id,profile_id:f.don_user_id,manager_title:ownProfile?.title_badge||'Director of Nursing',active:true,is_primary:true}))
      : (managerResult.data||[]) as FacilityManager[];
    setFacilities(replaceIfChanged(fs));setFacilityManagers(replaceIfChanged(assignments)); setTeam(replaceIfChanged(hydratedProfiles));
    const normalizedRecipients: Recipient[] = clients.map(c => ({ id: c.id, full_name: c.client_name, preferred_name: c.preferred_name, about_me: c.about_me, avatar_url: c.avatar_url, guardian_id: c.guardian_id, care_recipient_profile_id:c.care_recipient_profile_id, address:c.address, city:c.city, state:c.state, postal_code:c.postal_code, agency_fee_percent:Number(c.agency_fee_percent??33), service_latitude:c.service_latitude==null?null:Number(c.service_latitude), service_longitude:c.service_longitude==null?null:Number(c.service_longitude), geofence_radius_m:c.geofence_radius_m==null?null:Number(c.geofence_radius_m), supervising_rn: c.supervising_rn_name, supervising_rn_id: c.supervising_rn_id,
      next_rn_visit: c.next_rn_supervisory_visit, care_plan: { summary:String(c.care_plan_summary||''),tasks:Array.isArray(c.care_plan_tasks)?c.care_plan_tasks.filter((task:unknown):task is string=>typeof task==='string'):[] }, safety_checks: [{ label: 'Agency home safety assessment', complete: Boolean(c.home_safety_passed) }] }));
    setRecipients(replaceIfChanged(normalizedRecipients));
    setCredentials(replaceIfChanged((results[2].data || []).filter(c=>c.staff_id===own?.id||!persistedDemoProfileIds.has(c.staff_id)).map(c => ({ id: c.id, staff_id: c.staff_id, kind: c.credential_type,
      file_name: c.file_url?.split('/').pop() || c.credential_type, file_path: c.file_url || '', expires_on: c.expires_at || '',
      status: String(c.status).toLowerCase(), created_at: c.updated_at, license_number: c.license_number, verified_by: c.verified_by }))));
    setReady(true);
    if (!lastError.current && !pending.current && !activeFlush.current) { setError(''); setSync('Up to date'); }
  }, []);
  useEffect(() => {
    let alive = true;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!alive || demoIntent.current) return;
      setSession(next); if (next) setDemoRole(null);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!alive || demoIntent.current) return;
      setSession(data.session); setLoading(Boolean(data.session)); if (error) setError(message(error));
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    let cancelled = false;
    identity.current = session?.user.id || null; ++refreshGeneration.current;
    workspace = null; setProfile(null); setAdminCapabilities([]); setReady(false); clearTimeout(timer.current); pending.current = null;
    lastError.current = ''; revision.current = 0; setVisit(blankVisit()); setShifts([]); setLogs([]); setCredentials([]); setRecipients([]); setFacilities([]); setFacilityManagers([]); setTeam([]);
    if (!session) { setLoading(false); return; }
    const user = session.user.id; setLoading(true); setSetupNeeded(false); setError('');
    void (async () => {
      try {
        const result = await supabase.from('profiles').select('*').eq('auth_user_id', user).maybeSingle();
        if (result.error) throw result.error;
        const p = result.data;
        if (!p || !(p.role in seededAccounts || p.role === 'admin')) throw new Error('No supported profile is linked to this Auth user. An administrator must set profiles.auth_user_id to your Authentication User UID.');
        if (p.access_status && p.access_status !== 'ACTIVE') throw new Error(p.access_status === 'SUSPENDED' ? 'This account is suspended. Contact your agency administrator.' : 'Your account is awaiting administrator approval.');
        if(p.role==='admin'){
          if(!session.user.email_confirmed_at)throw new Error('Confirm the administrator email before signing in.');
          const admin=await supabase.rpc('orellis_admin_session');
          if(admin.error){
            if(!['PGRST202','42883'].includes(admin.error.code))throw admin.error;
            // PostgREST can briefly retain its previous schema after a migration.
            // The established capability helper enforces the same active,
            // confirmed administrator assignment while the aggregate RPC reloads.
            const checks=await Promise.all(adminCapabilityKeys.map(requested_capability=>
              supabase.rpc('orellis_has_admin_permission',{requested_capability})
            ));
            const unavailable=checks.find(check=>check.error);
            if(unavailable?.error){
              // A database that still has the original administrator migration
              // exposes only this Platform-only compatibility helper. It is safe
              // to treat true as Platform Admin while directing the operator to
              // install the current delegated-role bundle.
              const legacy=await supabase.rpc('orellis_is_admin');
              if(legacy.error||legacy.data!==true){
                setSetupNeeded(true);
                throw new Error('The current administrator authorization functions are not available. Download and apply the administrator role repair, then choose Check setup again.');
              }
              setAdminCapabilities(['platform.full_access']);
              setSetupNeeded(true);
            }else{
              const capabilities=adminCapabilityKeys.filter((_,index)=>checks[index].data===true);
              if(!capabilities.length)throw new Error('This active administrator profile has no assigned administrative role.');
              setAdminCapabilities(capabilities);
            }
          }else{
            if(admin.data?.authorized!==true||!Array.isArray(admin.data.capabilities)||!admin.data.capabilities.length)throw new Error('This active administrator profile has no assigned administrative role.');
            setAdminCapabilities(admin.data.capabilities as AdminCapability[]);
          }
        }
        const selected = selectedRef.current;
        if (selected && p.id !== seededAccounts[selected].id) throw new Error(`This login is not linked to ${seededAccounts[selected].name}. Sign out and use that person's account, or clear the selected role.`);
        if (cancelled) return;
        workspace = {};
        const owner = await profileWithPhoto(p);
        if (cancelled) return;
        if (!owner.avatar_url && !('avatar_path' in p)) owner.avatar_url = session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '';
        setProfile(owner); setError('');
        if (owner.role === 'admin') { setReady(true); setSync('Administrator authenticated'); }
        else await refresh();
      } catch (cause) { if (!cancelled) { setError(message(cause)); setSync('Account linking or access required'); } }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; workspace = null; };
  }, [session?.user.id, refresh, accessAttempt]);
  useEffect(() => {
    if (!session || ready || !error) return;
    const retry = () => setAccessAttempt(value => value + 1);
    const visible = () => { if (document.visibilityState === 'visible') retry(); };
    const interval = window.setInterval(retry, 30000);
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [session?.user.id, ready, error]);
  useEffect(() => {
    if (mode !== 'live' || !profile || profile.role === 'admin') return;
    let debounce: ReturnType<typeof setTimeout>;
    const reload = () => { clearTimeout(debounce); debounce = setTimeout(() => { void refresh().catch(() => {}); }, 150); };
    const channel = supabase.channel(`orellis-live-${profile.id}`);
    for (const table of ['profiles', 'credentials', 'clients', 'facilities', 'facility_managers', 'evv_logs']) channel.on('postgres_changes', { event: '*', schema: 'public', table }, reload);
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, payload => {
      const changed = payload.new as Raw;
      if (profile.role === 'caregiver_cna' || profile.role === 'clinician_rn') {
        if (payload.eventType === 'DELETE' || changed.status && String(changed.status).toUpperCase() !== 'OPEN' && changed.assigned_staff_id !== profile.id && changed.floating_staff_id !== profile.id) {
          setShifts(previous => previous.filter(shift => shift.id !== (changed.id || (payload.old as Raw).id)));
        }
      }
      reload();
    });
    channel.subscribe(status => setRealtime(status === 'SUBSCRIBED'));
    const interval = setInterval(reload, 15000); window.addEventListener('focus', reload); window.addEventListener('online', reload);
    return () => { clearInterval(interval); clearTimeout(debounce); void supabase.removeChannel(channel); window.removeEventListener('focus', reload); window.removeEventListener('online', reload); setRealtime(false); };
  }, [mode, profile?.id, refresh]);
  useEffect(() => {
    if (mode !== 'live' || pending.current || activeFlush.current || lastError.current) return;
    const row = logs.find(l => l.shift_id === currentShift?.id);
    revision.current = row?.revision || 0; draft.current = visitFromRow(row); setVisit(draft.current);
  }, [logs, currentShift?.id, mode]);
  const flushVisit = useCallback((): Promise<void> => {
    clearTimeout(timer.current); if (activeFlush.current) return activeFlush.current;
    if (!pending.current) return Promise.resolve();
    const task = (async () => {
      const user = identity.current, shift = current.current;
      if (!user || !shift) throw new Error('A confirmed assigned shift is required.');
      try {
        while (pending.current) {
          const payload = pending.current; pending.current = null; setSync('Saving visit…');
          const autosavePayload = { ...payload, end: 0, signature: '', signatureImage: '' };
          const result = await supabase.rpc('orellis_v2_save_evv', { target: shift.id, payload: autosavePayload, expected_revision: revision.current });
          if (identity.current !== user) return;
          if (result.error) { pending.current = pending.current || payload; throw result.error; }
          const raw = Array.isArray(result.data) ? result.data[0] : result.data;
          if (!raw?.id) { pending.current = pending.current || payload; throw new Error('Unexpected visit response. Reload before retrying.'); }
          revision.current = raw.revision;
          const row = normalizeLog(raw, [shift]); setLogs(prev => [row, ...prev.filter(l => l.id !== row.id)]);
          if (!pending.current) { draft.current = visitFromRow(row); setVisit(draft.current); }
        }
        lastError.current = ''; setError(''); setSync('Visit saved'); await refresh();
        announce('Visit saved', 'Authorized family and facility accounts can now view the saved tasks, vitals, and timestamps.');
      } catch (cause) {
        lastError.current = message(cause); setError(lastError.current); setSync('Unsynced changes');
        announce('Visit not synced', `${lastError.current} Keep this tab open and retry.`); throw cause;
      }
    })();
    activeFlush.current = task;
    void task.then(() => {
      activeFlush.current = null;
      if (pending.current) timer.current = setTimeout(() => { void flushVisit().catch(() => {}); }, 0);
    }, () => { activeFlush.current = null; });
    return task;
  }, [refresh]);
  function updateVisit(value: object) {
    if (mode !== 'live') return;
    const next = value as CareState; draft.current = next; setVisit(next);
    if (!next.start) return;
    pending.current = next; setSync('Unsaved visit changes'); clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flushVisit().catch(() => {}); }, 500);
  }
  async function signOut() {
    if (uploading.current) throw new Error('Wait for the credential upload.');
    if (activeFlush.current) await activeFlush.current;
    if (pending.current) await flushVisit();
    if (lastError.current) throw new Error('Resolve unsynced visit changes before signing out.');
    if (session) { const { error } = await supabase.auth.signOut({ scope: 'local' }); if (error) throw error; }
    workspace = null; identity.current = null; demoIntent.current = false; photoCache.clear();
    setProfile(null); setAdminCapabilities([]); setSession(null); setDemoRole(null); setError(''); setLoading(false);
    selectedRef.current = null; setSelectedAccount(null);
    try { sessionStorage.removeItem('orellis-demo-role'); sessionStorage.removeItem('orellis-selected-account'); } catch { /* Optional session memory. */ }
  }
  async function chooseAccount(role: AccountRole | null) {
    if (!role || profile?.id !== seededAccounts[role].id) await signOut();
    selectedRef.current = role; setSelectedAccount(role);
    try { if (role) sessionStorage.setItem('orellis-selected-account', role); else sessionStorage.removeItem('orellis-selected-account'); } catch { /* Optional account selector memory. */ }
  }
  async function mutate(name: string, args: Record<string, unknown>) {
    if (mode !== 'live') throw new Error('Sign in with the authorized account first.');
    const result = await supabase.rpc(name, args);
    if (result.error) { if (result.error.code === 'PGRST202') setSetupNeeded(true); throw result.error; }
    await refresh();
  }
  async function claimShift(id: string, cancel = false) {
    if (pending.current) await flushVisit();
    if (mode !== 'live' || !profile) throw new Error('Sign in with the authorized account first.');
    const result = await supabase.rpc('orellis_v2_claim_shift', { target: id, cancel_claim: cancel });
    if (result.error) {
      if (result.error.code === 'PGRST202') setSetupNeeded(true);
      void refresh().catch(() => {});
      throw result.error;
    }
    setShifts(previous => previous.map(shift => shift.id === id
      ? { ...shift, assignee_id: cancel ? null : profile.id, status: cancel ? 'open' : 'confirmed' }
      : shift));
    setSelectedShiftId(cancel ? null : id); announce(cancel ? 'Shift cancelled' : 'Shift confirmed', 'Your schedule has been updated.');
    void refresh().catch(() => {});
  }
  async function reportCallout(id:string,reason:string,lateNoticeAcknowledged:boolean){
    if(pending.current)await flushVisit();
    if(mode!=='live'||!profile||!['caregiver_cna','clinician_rn'].includes(profile.role))throw new Error('Sign in with an authorized caregiver or RN account first.');
    const result=await supabase.rpc('orellis_staff_report_callout',{target:id,reason,late_notice_acknowledged:lateNoticeAcknowledged});
    if(result.error){if(result.error.code==='PGRST202')setSetupNeeded(true);await refresh().catch(()=>{});throw result.error;}
    const response=result.data as {notice_minutes:number;late_notice:boolean;coverage_source:'PENDING'|'FLOATING';replacement_staff_id:string|null};
    setShifts(previous=>previous.map(shift=>shift.id===id?{...shift,previous_staff_id:profile.id,assignee_id:response.replacement_staff_id,floating_staff_id:null,status:response.replacement_staff_id?'confirmed':'open',is_posted_to_live_feed:!response.replacement_staff_id,urgent_callout:!response.replacement_staff_id,urgent:!response.replacement_staff_id,call_out_reason:reason,call_out_reported_at:new Date().toISOString(),call_out_reported_by:profile.id,call_out_coverage_source:response.coverage_source,call_out_notice_minutes:response.notice_minutes,call_out_late_notice:response.late_notice}:shift));
    setSelectedShiftId(null);announce('Call-out recorded','Dispatch and the live shift feed have been updated.');
    await refresh();
    return response;
  }
  async function startVisit(latitude:number,longitude:number,accuracy:number){
    const shift=current.current;
    if(mode!=='live'||!profile||!shift)throw new Error('A confirmed assigned shift is required.');
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy))throw new Error('A valid device location is required.');
    const result=await supabase.rpc('orellis_v2_start_evv',{target:shift.id,device_latitude:latitude,device_longitude:longitude,device_accuracy:accuracy});
    if(result.error){if(result.error.code==='PGRST202')setSetupNeeded(true);throw result.error;}
    await refresh();
  }
  async function finishVisit(value:CareState,latitude:number,longitude:number,accuracy:number){
    if(mode!=='live'||!profile||!['caregiver_cna','clinician_rn'].includes(profile.role))throw new Error('Sign in with an authorized caregiver or RN account first.');
    if(activeFlush.current)await activeFlush.current;
    if(pending.current)await flushVisit();
    const shift=current.current;
    if(!shift)throw new Error('A confirmed assigned shift is required.');
    const result=await supabase.rpc('orellis_v2_finish_evv',{target:shift.id,payload:value,expected_revision:revision.current,device_latitude:latitude,device_longitude:longitude,device_accuracy:accuracy});
    if(result.error){if(result.error.code==='PGRST202')setSetupNeeded(true);throw result.error;}
    const raw=Array.isArray(result.data)?result.data[0]:result.data;
    if(!raw?.id)throw new Error('Unexpected clock-out response. Reload before retrying.');
    revision.current=raw.revision;
    const row=normalizeLog(raw,[shift]);pending.current=null;draft.current=visitFromRow(row);
    setLogs(previous=>[row,...previous.filter(log=>log.id!==row.id)]);setVisit(draft.current);
    setError('');setSync('Visit saved');await refresh();
    announce('Clock-out verified','The service geofence, signature, and visit record were saved.');
  }
  async function adjustShiftCarePlan(id:string,tasks:string[],note:string){
    if(mode!=='live'||profile?.role!=='family')throw new Error('A signed-in responsible family account is required.');
    const result=await supabase.rpc('orellis_family_adjust_shift_care_plan',{target:id,selected_tasks:tasks,reason:note});
    if(result.error){if(result.error.code==='PGRST202')setSetupNeeded(true);throw result.error;}
    await refresh();
  }
  function selectShift(id: string) {
    if (!shifts.some(s => s.id === id && s.assignee_id === profile?.id)) throw new Error('Select your own assigned shift.');
    if (current.current?.id === id) return;
    if (pending.current || activeFlush.current || draft.current.start && !draft.current.end) throw new Error('Finish your active visit before switching.');
    setSelectedShiftId(id);
  }
  async function requestCredentialReview(id: string) {
    const result = await supabase.rpc('orellis_request_verification', { request_kind: 'CREDENTIAL_REVIEW', credential: id });
    if (result.error?.code === 'PGRST202') throw new Error('Credential review is not configured. Ask your agency administrator to check the verification setup.');
    if (result.error) throw result.error;
  }
  async function uploadCredential(kind: string, file: File, expiresOn: string, licenseNumber?: string) {
    if (!session || !profile || !['caregiver_cna', 'clinician_rn'].includes(profile.role)) throw new Error('Sign in with your care provider account to submit credentials.');
    if (uploading.current) throw new Error('Wait for your current credential submission to finish.');
    const credentialType = credentialTypeForSubmission(kind, credentials.filter(item => item.staff_id === profile.id).map(item => item.kind));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || expiresOn <= new Date().toISOString().slice(0, 10)) throw new Error('Expiration must be in the future.');
    uploading.current = true;
    try {
      const { contentType, extension } = await credentialFile(file);
      if (typeof crypto.randomUUID !== 'function') throw new Error('Open Orellis over HTTPS or in the installed app to upload credentials.');
      const id = crypto.randomUUID();
      const path = `${session.user.id}/${id}.${extension}`;
      const storage = supabase.storage.from('staff-credentials');
      const values = { id, staff_id: profile.id, credential_type: credentialType, license_number: licenseNumber?.trim() || null, expires_at: expiresOn, file_url: path, status: 'PENDING_REVIEW', verified_by: null };
      const result = await submitCredential({
        upload: async () => {
          const upload = await storage.upload(path, file, { contentType });
          if (upload.error) throw upload.error;
        },
        save: async () => {
          const row = await supabase.from('credentials').insert(values);
          if (row.error) throw row.error;
          return id;
        },
        cleanup: () => storage.remove([path]),
        request: requestCredentialReview,
      });
      if (identity.current === session.user.id) {
        setCredentials(current => current.some(item => item.id === id) ? current : [{
          id, staff_id: profile.id, kind: credentialType, file_name: `${id}.${extension}`, file_path: path,
          expires_on: expiresOn, status: 'pending_review', created_at: new Date().toISOString(),
          license_number: values.license_number, verified_by: null,
        }, ...current]);
        void refresh().catch(() => {});
      }
      return result;
    } finally { uploading.current = false; }
  }
  async function openCredential(c: Credential) {
    if (!c.file_path) throw new Error('No document is attached to this credential.');
    if (/^https?:/i.test(c.file_path)) throw new Error('Legacy document URL requires agency migration into private staff-credentials storage. No public clinical URL will be opened.');
    const { data, error } = await supabase.storage.from('staff-credentials').download(c.file_path); if (error) throw error;
    const url = URL.createObjectURL(data), a = document.createElement('a'); a.href = url; a.download = c.file_name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const value: Backend = { mode, demoRole, profile, session, adminCapabilities, loading, ready, setupNeeded, error, sync, realtime, selectedAccount, chooseAccount,
    retryAccess: () => { setAccessAttempt(v => v + 1); },
    shifts, logs, credentials, facilities, facilityManagers, recipients, team, messages: [], preferenceVersion: 0, currentShift, visit,
    startDemo: async role => {
      await signOut();
      demoIntent.current = true; workspace = null; identity.current = null;
      setLoading(false); setReady(false); setError(''); setDemoRole(role);
      try { sessionStorage.setItem('orellis-demo-role', role); } catch { /* Demo remains usable without storage. */ }
    }, signOut, refresh, updateVisit, flushVisit, claimShift, reportCallout, selectShift, startVisit, finishVisit,
    discardDraft: () => { pending.current = null; clearTimeout(timer.current); lastError.current = ''; const row = logs.find(l => l.shift_id === currentShift?.id); revision.current = row?.revision || 0; draft.current = visitFromRow(row); setVisit(draft.current); setError(''); setSync('Reloaded saved visit'); },
    postShifts: async (request,facilityId) => {
      if(mode!=='live'||profile?.role!=='facility_don')throw new Error('A signed-in facility DON account is required.');
      const authorizedIds=new Set(facilityManagers.filter(item=>item.profile_id===profile.id&&item.active).map(item=>item.facility_id));
      const linkedFacility=facilities.find(facility=>facility.id===facilityId&&(authorizedIds.has(facility.id)||facility.don_user_id===profile.id));
      if(!linkedFacility)throw new Error('This facility DON account is not linked to an active provider partner.');
      const result=await supabase.rpc('orellis_facility_post_shift_openings',{facility:linkedFacility.id,request});
      if(result.error?.code==='PGRST202'){
        const {staff_needed,...legacyRequest}=request;
        if(staff_needed!==1||request.dates.length>7)throw new Error('Bulk posting is not enabled in the live database yet. Ask your administrator to apply the Facility multi-staff shift posting migration. No openings were posted.');
        await mutate('orellis_v2_post_shifts',{facility:linkedFacility.id,request:legacyRequest});
        return;
      }
      if(result.error)throw result.error;
      await refresh();
    },
    managePostedShift: async(id,request)=>{
      if(mode!=='live'||profile?.role!=='facility_don')throw new Error('A signed-in facility DON account is required.');
      await mutate('orellis_facility_manage_posted_shift',{target:id,payload:request||{},cancel_request:request===null});
    },
    approveShift: (id, note) => mutate('orellis_v2_approve_shift', { target: id, review_note: note }),
    sendMessage: async (clientId, requestId, kind, body) => {
      if (mode !== 'live' || profile?.role !== 'family') throw new Error('Sign in with your family account to send a care message.');
      const result = await supabase.rpc('orellis_send_care_coordinator_message', {
        target_client: clientId, request_key: requestId, message_kind: kind, message_body: body,
      });
      if (result.error?.code === 'PGRST202') throw new Error('The care inbox is not set up yet. Contact your agency directly.');
      if (result.error) throw result.error;
    },
    adjustShiftCarePlan,
    acknowledge: (id, name, image) => mutate('orellis_v2_acknowledge', { target: id, signer: name, image }),
    uploadCredential, requestCredentialReview, openCredential };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function downloadMigration() {
  const url = URL.createObjectURL(new Blob([migration], { type: 'text/plain' })), a = document.createElement('a');
  a.href = url; a.download = 'orellis-six-table-integration.sql'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadAdminMigration() {
  const bundle=[
    '-- Orellis current administrator authorization repair',
    '-- Apply the complete file as postgres. Existing records are preserved.',
    adminMigration,
    familyFacilityOnboardingMigration,
    adminRoleMigration,
    delegatedAdminMigration,
    administratorRoleManagementMigration,
    administratorCompanyStaffMigration,
  ].join('\n\n');
  const url = URL.createObjectURL(new Blob([bundle], { type: 'text/plain' })), a = document.createElement('a');
  a.href = url; a.download = 'orellis-current-administrator-role-repair.sql'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
