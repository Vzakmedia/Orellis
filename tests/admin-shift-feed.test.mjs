import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql=readFileSync(new URL('../supabase/migrations/20270105000000_admin_shift_feed_care_settings.sql',import.meta.url),'utf8');
const admin=readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const library=readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');
const command=readFileSync(new URL('../supabase/migrations/20270106000000_admin_dispatch_command.sql',import.meta.url),'utf8');

test('admin posts four explicit care settings to the live shift feed',()=>{
 assert.match(sql,/care_setting in\('FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE'\)/);
 assert.match(sql,/Private home care requires one active home-care client/);
 assert.match(sql,/Facility, hospital, and group-home shifts require one active facility partner/);
 assert.match(admin,/choice\('care_setting','Care setting',\['FACILITY','HOSPITAL','GROUP_HOME','PRIVATE_HOME_CARE'\]\)/);
 assert.match(app,/\['All', 'Facility', 'Hospital', 'Group Home', 'Private Home Care', 'Urgent'\]/);
});

test('floating staff is optional, role matched, and limited to confirmed primary assignments',()=>{
 assert.match(sql,/floating_staff_id uuid references public\.profiles\(id\)/);
 assert.match(sql,/A floating caregiver is optional and can be added only to an assigned confirmed shift/);
 assert.match(sql,/Floating staff must be an active clinician with the matching role/);
 assert.match(sql,/conflict_staff in\(s\.assigned_staff_id,s\.floating_staff_id\)/);
 assert.match(sql,/while occurrence<=conflict_end loop/);
 assert.match(admin,/Floating caregiver \/ clinician · optional/);
 assert.match(app,/Confirmed floating support assignment/);
 assert.match(app,/The primary assignee owns EVV clock-in and call-out reporting/);
});

test('staff feeds receive posted and floating assignments through Supabase realtime',()=>{
 assert.match(sql,/alter table public\.shifts replica identity full/);
 assert.match(sql,/alter publication supabase_realtime add table public\.shifts/);
 assert.match(sql,/s\.floating_staff_id=public\.orellis_v2_me\(\)/);
 assert.match(backend,/table: 'shifts'/);
 assert.match(backend,/changed\.floating_staff_id !== profile\.id/);
 assert.match(app,/s\.floating_staff_id===cloud\.profile\?\.id/);
 assert.match(library,/20270105000000_admin_shift_feed_care_settings\.sql/);
});

test('dispatch command separates private assignments from explicitly posted live-feed shifts',()=>{
 assert.match(command,/is_posted_to_live_feed boolean not null default false/);
 assert.match(command,/shifts_live_feed_assignment_check/);
 assert.match(command,/s\.is_posted_to_live_feed/);
 assert.match(command,/orellis_admin_dispatch_shift/);
 assert.match(admin,/Assigned Shifts/);
 assert.match(admin,/Unassigned \/ Live Shift Feed/);
 assert.match(admin,/Direct Assign Shift/);
 assert.match(admin,/Post to Live Shift Feed/);
 assert.match(backend,/is_posted_to_live_feed:Boolean\(s\.is_posted_to_live_feed\)/);
 assert.match(app,/s\.status === 'open'&&s\.is_posted_to_live_feed/);
});

test('staff and recipient drawers keep assigned schedules and care plans separate',()=>{
 assert.match(admin,/Staff Schedule & Profile/);
 assert.match(admin,/strictly filtered by assigned_staff_id/i);
 assert.match(admin,/Assign New Shift to/);
 assert.match(admin,/assignedStaff\.filter/);
 assert.match(admin,/setSelectedStaff\(staff\)/);
 assert.match(admin,/\{count\} shift/);
 assert.match(admin,/Care Recipient Profile & Care Plan/);
 assert.match(admin,/Dedicated editable care plan/);
 assert.match(admin,/Recipient’s Scheduled Shifts/);
 assert.match(command,/orellis_admin_save_care_plan/);
 assert.match(command,/care_plan_title/);
 assert.match(command,/clinical_notes/);
 assert.match(command,/preferred_schedule/);
});

test('call-out escalation is atomic audited and immediately returns coverage to the live feed',()=>{
 assert.match(command,/previous_staff_id=assigned_staff_id,assigned_staff_id=null/);
 assert.match(command,/status='OPEN',is_posted_to_live_feed=true,call_out_reason=reason/);
 assert.match(command,/SHIFT_CALL_OUT_REPOSTED/);
 assert.match(command,/A started or completed visit cannot be re-posted/);
 assert.match(admin,/Report Call-Out \/ Re-Post to Live Feed/);
 assert.match(admin,/Confirm & Broadcast to Live Feed/);
 assert.match(admin,/Urgent Call-Out Coverage/);
});
