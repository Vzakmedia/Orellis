import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const page=fs.readFileSync(new URL('../src/website/SmsConsentPage.tsx',import.meta.url),'utf8');
const legal=fs.readFileSync(new URL('../src/website/LegalPage.tsx',import.meta.url),'utf8');
const routes=fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
const sql=fs.readFileSync(new URL('../supabase/migrations/20261217000000_sms_self_service_consent.sql',import.meta.url),'utf8');

test('public SMS proof page contains carrier consent disclosures and policy links',()=>{
 for(const copy of ['Orellis Care Partners account and schedule notifications','Message frequency varies','Message and data rates may apply','Reply STOP','Reply HELP','Consent is not a condition','Call 911','No diagnoses, medications'])assert.match(page,new RegExp(copy,'i'));
 assert.match(page,/\/website\/privacy/);
 assert.match(page,/\/website\/terms/);
 assert.match(legal,/organizational legal or privacy review/);
 assert.match(legal,/Terms & Conditions/);
 assert.match(legal,/does not send SMS notifications/);
 assert.doesNotMatch(legal,/optional SMS notification program|\/website\/sms-consent/);
});

test('old SMS consent links land on privacy without mounting an SMS form',()=>{
 for(const route of ['sms-consent','privacy','terms'])assert.match(routes,new RegExp(`website\\\\/${route}`));
 assert.match(routes,/replaceState\(window\.history\.state, '', '\/website\/privacy'\)/);
 assert.doesNotMatch(routes,/<SmsConsentPage/);
});

test('self-service consent is authenticated and can only target the current profile',()=>{
 assert.match(sql,/actor uuid:=public\.orellis_v2_me\(\)/);
 assert.match(sql,/profile_id=actor/);
 assert.match(sql,/grant execute.*to authenticated/s);
 assert.match(sql,/revoke all.*anon/s);
 assert.match(sql,/orellis_self_save_sms_consent\(consent_purpose text,granted boolean\)/);
 assert.doesNotMatch(sql,/orellis_self_save_sms_consent\([^)]*target/i);
 assert.doesNotMatch(page,/name="phone"/);
});

test('self-service grants never clear STOP carrier or manual suppressions',()=>{
 assert.match(sql,/delete from public\.orellis_sms_suppressions where phone_e164=normalized and reason='CONSENT_REVOKED'/);
 assert.match(sql,/where public\.orellis_sms_suppressions\.reason='CONSENT_REVOKED'/);
 assert.doesNotMatch(sql,/delete from public\.orellis_sms_suppressions where phone_e164=normalized;/);
});
