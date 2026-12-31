import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=fs.readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const sql=fs.readFileSync(new URL('../supabase/migrations/20261226000000_family_live_dashboard.sql',import.meta.url),'utf8');

test('live family metrics use linked recipient assignments and signed EVV time',()=>{
 assert.match(app,/find\(item=>item\.guardian_id===cloud\.profile\?\.id\|\|item\.care_recipient_profile_id===cloud\.profile\?\.id\)/);
 assert.doesNotMatch(app,/find\(item=>item\.guardian_id===cloud\.profile\?\.id\)\|\|cloud\.recipients\[0\]/);
 assert.match(app,/upcomingVisits=visits\.filter\(v=>v\.date\.getTime\(\)>liveNow/);
 assert.match(app,/state\.end-state\.start-log!\.meal_break_minutes\*60000/);
 assert.match(app,/Boolean\(log\?\.ended_at&&state\.signature\)/);
 assert.match(app,/liveCareTeam\.length/);
 assert.doesNotMatch(app,/String\(familyTeam\.length\), 'Care team'/);
});

test('live family records expose verified geofence and auto-close state without demo fallbacks',()=>{
 assert.match(backend,/location_verified: e\.clock_in_distance_m != null/);
 assert.match(backend,/auto_clocked_out: Boolean\(e\.auto_clocked_out\)/);
 assert.match(app,/Server-verified service geofence/);
 assert.match(app,/System clock-out; departure not GPS-verified\. Supervisor review required\./);
 assert.doesNotMatch(app,/live \\? 'Recorded visit times · Geofence verification unavailable'/);
 assert.doesNotMatch(app,/live \\? 'Care records synced from Supabase\. Arrival times are recorded, not GPS-verified\.'/);
});

test('family home status is derived from today shift and its exact EVV log',()=>{
 assert.match(app,/todayComplete=live\?todayVisit\?\.status==='Completed'/);
 assert.match(app,/todayActive=live\?todayVisit\?\.status==='Active'/);
 assert.match(app,/todayLocationVerified=live\?Boolean\(todayLog\?\.location_verified\)/);
 assert.match(app,/todayActive\?'Care is happening now':todayCoveragePending\?'Coverage is being arranged':'Care scheduled today'/);
 assert.match(app,/todayCoveragePending\?'Primary caregiver called out · Coverage pending on live shift feed'/);
 assert.match(app,/Geofence-verified arrival/);
 assert.match(app,/Clock-in recorded · location not verified/);
 assert.match(app,/Care updates available/);
 assert.match(app,/No caregiver currently clocked in/);
 assert.doesNotMatch(app,/Completed & recorded today/);
 assert.doesNotMatch(app,/verified by Supabase/);
 assert.doesNotMatch(app,/Caregiver On-Site • Recorded arrival/);
});

test('family date and care times stay synchronized to Maryland time',()=>{
 assert.match(app,/const liveNow = useLiveClock\(\)/);
 assert.match(app,/const today = marylandCalendarDate\(new Date\(liveNow\)\)/);
 assert.match(app,/timeZone: marylandTimeZone/);
 assert.match(app,/visibilitychange/);
 assert.match(app,/\{marylandTime\(new Date\(liveNow\)\)\} ET/);
});

test('supervising RN identity flows through the backend and family RLS',()=>{
 assert.match(backend,/supervising_rn_id: c\.supervising_rn_id/);
 assert.match(backend,/care_recipient_profile_id:c\.care_recipient_profile_id/);
 assert.doesNotMatch(backend,/hourly_bill_rate:Number\(c\.hourly_bill_rate\|\|0\)/);
 assert.match(sql,/c\.supervising_rn_id=target/);
 assert.match(sql,/c\.guardian_id,c\.care_recipient_profile_id/);
 assert.match(app,/s\.status==='confirmed'\|\|Boolean\(s\.call_out_reported_at\|\|s\.call_out_reason\)\|\|cloud\.logs\.some\(log=>log\.shift_id===s\.id\)/);
 assert.match(app,/Supervising RN for care-plan oversight\. This does not mean this RN is scheduled for a care visit\./);
 assert.match(app,/todayCaregiverIsSupervisor/);
});

test('live family requests and messages use linked names and locations without exposing rates',()=>{
 assert.match(app,/recipientName=\{live\?recipient\?\.preferred_name\|\|recipient\?\.full_name/);
 assert.doesNotMatch(app,/hourlyRate=/);
 assert.match(app,/live\?cloud\.profile\?\.full_name\|\|'Family account':'Eleanor'/);
 assert.match(app,/live\?'Orellis care coordination inbox':'Bowie HQ/);
 assert.match(app,/placeholder=\{live\?'Share only information needed for care coordination/);
 assert.match(app,/Client rates and payment details are not shown/);
 assert.match(app,/await cloud\.sendMessage\(recipient\.id, attempt\.id, messageKind, body\)/);
 assert.match(app,/live\?\(cloud\.team\.find\(member=>member\.id===selected\.staffId\)\?\.full_name\|\|'Assigned clinician'\)/);
 assert.doesNotMatch(app,/recipient\?\.hourly_bill_rate/);
 assert.doesNotMatch(app,/Hourly care rate:/);
 assert.match(app,/<CareCoordinatorInbox recipientId=\{recipient\.id\}/);
 assert.match(app,/\} else \{\s*setData\(s => \(\{ \.\.\.s, requests:/);
});
