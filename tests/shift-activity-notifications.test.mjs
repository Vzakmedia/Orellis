import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration=readFileSync(new URL('../supabase/migrations/20270120000000_shift_activity_notifications.sql',import.meta.url),'utf8');
const scheduler=readFileSync(new URL('../supabase/functions/server/notification-scheduler.ts',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const preferences=readFileSync(new URL('../src/EmailNotificationPreferences.tsx',import.meta.url),'utf8');
const governance=readFileSync(new URL('../src/EmailGovernanceAdmin.tsx',import.meta.url),'utf8');

test('shift lifecycle rules cover posting through approved time',()=>{
 for(const key of [
  'NEW_SHIFT_POSTED','SHIFT_ASSIGNED','SHIFT_START','SHIFT_CALLOUT',
  'CLOCK_IN_RECORDED','CLOCK_OUT_RECORDED','TIMECARD_APPROVED',
 ])assert.match(migration,new RegExp(`'${key}'`));
 assert.match(migration,/create trigger orellis_shift_activity_notifications/);
 assert.match(migration,/create trigger orellis_evv_activity_notifications/);
 assert.match(migration,/new\.call_out_reported_at is not null/);
 assert.match(migration,/new\.clock_in_at is not null/);
 assert.match(migration,/new\.clock_out_at is not null/);
 assert.match(migration,/new\.status='APPROVED'/);
});

test('new live-feed shifts alert only eligible active staff',()=>{
 assert.match(migration,/new\.status='OPEN'.*new\.assigned_staff_id is null.*new\.is_posted_to_live_feed/s);
 assert.match(migration,/p\.access_status='ACTIVE'/);
 assert.match(migration,/p\.role='clinician_rn'.*p\.role='caregiver_cna'/s);
 const postedBranch=migration.match(/if posted_now[\s\S]*?then([\s\S]*?)end if;/)?.[1]??'';
 assert.match(postedBranch,/'NEW_SHIFT_POSTED'/);
 assert.doesNotMatch(postedBranch,/'SHIFT_CALLOUT'/);
});

test('activity notices remain generic and route to secure workspaces',()=>{
 for(const title of migration.matchAll(/'([^']*(?:shift|Clock|hours)[^']*)'/gi)){
  assert.doesNotMatch(title[1],/diagnos|medication|condition|patient|medical|clinical/i);
 }
 assert.match(migration,/'\/workspace'/);
 assert.match(migration,/'\/admin'/);
 assert.doesNotMatch(migration,/care_plan|clinical_notes|diagnosis|medication/i);
});

test('shift start generation is service-only and runs before delivery scheduling',()=>{
 assert.match(migration,/create or replace function public\.orellis_generate_shift_start_notifications/);
 assert.match(migration,/if auth\.role\(\)<>'service_role'/);
 assert.match(migration,/grant execute on function public\.orellis_generate_shift_start_notifications\(\) to service_role/);
 assert.match(migration,/public\.orellis_generate_shift_start_notifications\(\) from public,anon,authenticated/);
 assert.ok(
  scheduler.indexOf('orellis_generate_shift_start_notifications')<
  scheduler.indexOf('orellis_run_notification_scheduler'),
 );
});

test('due scheduled notices are visible in-app without consuming email delivery',()=>{
 assert.match(migration,/status in\('SCHEDULED','DELIVERED','READ'\)/);
 assert.match(migration,/'read',n\.read_at is not null/);
 assert.match(migration,/read_at=coalesce\(read_at,now\(\)\)/);
 assert.match(migration,/status=case when status='SCHEDULED' then 'SCHEDULED' else 'READ' end/);
});

test('all role frontends share the notification center',()=>{
 assert.match(app,/type SupportRole\s*=\s*Role\s*\|\s*'family'\s*\|\s*'facility'\s*\|\s*'admin'/);
 assert.match(app,/function NotificationCenter/);
 for(const audience of ['family','facility','admin']){
  assert.match(app,new RegExp(`audience=["']${audience}["']`));
 }
 assert.match(app,/audience=\{audience\}/);
});

test('email copy preserves preference and governance gates',()=>{
 assert.match(preferences,/new eligible shifts, assignments, reminders, shift starts, coverage changes, clock-ins, clock-outs, and approved hours/);
 assert.match(preferences,/Optional/);
 assert.match(governance,/automatic generic activity notices/);
 assert.match(governance,/granted the matching preference/);
});
