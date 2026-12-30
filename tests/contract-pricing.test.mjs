import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const sql=fs.readFileSync(new URL('../supabase/migrations/20270117000000_contract_pricing_and_client_rate_privacy.sql',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const management=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');
const backend=fs.readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');

test('account contracts default to an editable 33 percent agency fee',()=>{
 assert.match(sql,/agency_fee_percent numeric not null default 33/g);
 assert.match(sql,/agency_fee_percent>=0 and agency_fee_percent<100/g);
 assert.match(management,/agency_fee_percent', label: 'Agency fee \(%\)'/);
 assert.match(management,/agency_fee_percent:33/g);
});

test('database derives base staff pay and preserves the full urgent incentive',()=>{
 assert.match(sql,/new\.bill_rate:=round\(contracted_rate\+coalesce\(new\.urgent_bonus,0\),2\)/);
 assert.match(sql,/new\.pay_rate:=round\(contracted_rate\*\(1-fee\/100\)\+coalesce\(new\.urgent_bonus,0\),2\)/);
 assert.match(sql,/create trigger orel_shift_contract_rates/);
 assert.match(sql,/before insert or update of facility_id,client_id,role_required,urgent_bonus,pay_rate,bill_rate/);
});

test('facility managers cannot submit or override pricing',()=>{
 assert.match(backend,/type PostRequest = \{ role: string; unit: string; dates: string\[\]; start: string; end: string; urgent: boolean \}/);
 assert.match(sql,/key not in\('role','unit','dates','start','end','urgent'\)/g);
 assert.doesNotMatch(app,/Agreed staff base pay/);
 assert.match(app,/Managers cannot enter or override staff pay, bill rates, or the agency fee/);
});

test('client care summaries exclude rates while authorized financial views use saved bill rates',()=>{
 assert.doesNotMatch(app,/recipient\?\.hourly_bill_rate/);
 assert.doesNotMatch(app,/Hourly care rate:/);
 assert.match(app,/Client rates and payment information are intentionally excluded/);
 assert.match(app,/familyFinancialEntries/);
 assert.match(app,/facilityFinancialEntries/);
 assert.match(app,/Staff pay and agency fees remain private/);
 assert.match(app,/\{live\?'Agency-managed rapid-fill incentive':/);
 assert.doesNotMatch(app,/billing: 'Your agreement, rates/);
});

test('live facility PDFs use authenticated facility context',()=>{
 assert.match(app,/facility\?\.facility_name\|\|'Authorized facility'/);
 assert.match(app,/The PDF uses the authenticated facility and visible database records/);
});
