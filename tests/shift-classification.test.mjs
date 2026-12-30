import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const sql=fs.readFileSync(new URL('../supabase/migrations/20261212000000_shift_classification.sql',import.meta.url),'utf8');
const periodSql=fs.readFileSync(new URL('../supabase/migrations/20261213000000_recurring_shift_period.sql',import.meta.url),'utf8');
const enforcementSql=fs.readFileSync(new URL('../supabase/migrations/20261227000000_live_shift_evv_enforcement.sql',import.meta.url),'utf8');
const repairSql=fs.readFileSync(new URL('../supabase/migrations/20261230000000_shift_save_contract_repair.sql',import.meta.url),'utf8');
const standardSql=fs.readFileSync(new URL('../supabase/migrations/20270110000000_standard_staff_scheduling.sql',import.meta.url),'utf8');
const ui=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const setup=fs.readFileSync(new URL('../src/AdminSqlSetup.tsx',import.meta.url),'utf8');

test('shifts persist explicit schedule and urgent call-out classifications',()=>{
 assert.match(sql,/shift_type text not null default 'ONE_TIME'/);
 assert.match(sql,/urgent_callout boolean not null default false/);
 assert.match(sql,/shift_type in \('ONE_TIME','RECURRING'\)/);
 assert.match(sql,/urgent bonus requires an urgent call-out shift/i);
 assert.match(sql,/orellis_admin_save_operation\('shifts',target,base_payload,expected_version\)/);
});

test('shift editor presents one-time repeating and permanent schedule classifications',()=>{
 assert.match(ui,/dispatchMode==='DIRECT_ASSIGN'\?\['ONE_TIME','RECURRING','PERMANENT'\]:\['ONE_TIME','RECURRING'\]/);
 assert.match(ui,/key:'schedule_weekdays',label:'Working days',type:'weekday-list'/);
 assert.match(ui,/key:'schedule_off_dates',label:'Planned off-dates',type:'date-list'/);
 assert.match(ui,/key: 'urgent_callout'.*type: 'checkbox'/);
 assert.match(ui,/orellis_admin_dispatch_shift/);
 assert.match(ui,/const submittedFields=schemas\[section\]\.filter\(f=>section!=='shifts'\|\|\(/);
 assert.match(ui,/\(!\['schedule_weekdays','schedule_off_dates'\]\.includes\(f\.key\)\|\|values\.shift_type!=='ONE_TIME'\)/);
 assert.match(ui,/20270117000000_contract_pricing_and_client_rate_privacy\.sql\?raw/);
 assert.match(ui,/orellis-contract-pricing-and-client-rate-privacy\.sql/);
 assert.match(ui,/Record changed\\\. Refresh before saving again/);
 assert.match(ui,/Reload latest record/);
 assert.match(ui,/setValues\(\{\.\.\.latest\}\);setEditing\(latest\)/);
});

test('recurring shifts use the shift date and a bounded inclusive end date',()=>{
 assert.match(periodSql,/shift_type text not null default 'ONE_TIME'/);
 assert.match(periodSql,/urgent_callout boolean not null default false/);
 assert.match(periodSql,/recurrence_end_date date/);
 assert.match(periodSql,/recurrence_end_date>=shift_date/);
 assert.match(periodSql,/recurrence_end_date<=shift_date\+366/);
 assert.match(periodSql,/Recurring shifts require an end date from the first shift date through one year later/);
 assert.match(ui,/Schedule starts/);
 assert.match(ui,/Schedule end date · inclusive/);
 assert.match(ui,/f\.key!=='recurrence_end_date'\|\|values\.shift_type==='RECURRING'/);
 assert.match(enforcementSql,/while occurrence<=period_end loop/);
 assert.match(enforcementSql,/step_days:=case pattern when 'DAILY' then 1 else 7 end/);
 assert.match(repairSql,/create or replace function public\.orellis_admin_save_shift/);
 assert.match(repairSql,/'recurrence_end_date','recurrence_pattern'/);
 assert.match(repairSql,/while occurrence<=period_end loop/);
});

test('standard schedules select working days skip off-dates and bound permanent materialization',()=>{
 assert.match(standardSql,/schedule_weekdays smallint\[\]/);
 assert.match(standardSql,/schedule_off_dates date\[\]/);
 assert.match(standardSql,/shift_type in\('ONE_TIME','RECURRING','PERMANENT'\)/);
 assert.match(standardSql,/extract\(isodow from occurrence\)::integer=any\(weekdays\)/);
 assert.match(standardSql,/not occurrence=any\(off_dates\)/);
 assert.match(standardSql,/permanent then period_start\+730/);
 assert.match(standardSql,/Permanent schedules must be directly assigned to one staff member/);
 assert.match(standardSql,/recurrence_pattern='WEEKDAYS'/);
 const legacyConstraintDrop=standardSql.indexOf('drop constraint if exists shifts_recurrence_pattern_check');
 const weekdayNormalization=standardSql.indexOf("recurrence_pattern='WEEKDAYS'");
 const weekdayConstraint=standardSql.indexOf('add constraint shifts_recurrence_pattern_check');
 assert.ok(legacyConstraintDrop>0&&legacyConstraintDrop<weekdayNormalization&&weekdayNormalization<weekdayConstraint);
 assert.match(ui,/Regular off-days:/);
 assert.match(ui,/Add off-date/);
 assert.match(ui,/materializes two years of precise dated shifts/);
 assert.match(setup,/20270110000000_standard_staff_scheduling\.sql/);
});
