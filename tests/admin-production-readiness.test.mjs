import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const readiness=fs.readFileSync(new URL('../src/AdminReadiness.tsx',import.meta.url),'utf8');
const management=fs.readFileSync(new URL('../src/AgencyManagement.tsx',import.meta.url),'utf8');

test('administrator readiness checks every production workspace dependency',()=>{
 for(const rpc of [
  'orellis_password_setup_required',
  'orellis_auth_activity',
  'orellis_admin_operations',
  'orellis_admin_client_intake_options',
  'orellis_my_notifications',
  'orellis_verification_workspace',
  'orellis_tax_document_workspace',
  'orellis_billing_workspace',
  'orellis_payroll_workspace',
  'orellis_admin_publications',
  'orellis_admin_cms',
  'orellis_admin_email_workspace',
 ])assert.match(readiness,new RegExp(rpc));
 assert.match(readiness,/areas need.*attention before production use/);
 assert.match(readiness,/Still missing or externally dependent/);
 assert.match(readiness,/result\.error,result\.data/);
 assert.match(readiness,/data!==true/);
 assert.match(readiness,/20270123000000_admin_family_facility_onboarding_repair\.sql/);
 assert.match(readiness,/orellis-current-family-facility-onboarding-repair\.sql/);
 assert.match(readiness,/final migration reapplies least-privilege guards/);
 assert.match(readiness,/Complete a recent authenticator challenge/);
 assert.match(readiness,/Download family &amp; facility onboarding repair/);
 assert.match(readiness,/SMS is not part of launch readiness/);
 assert.match(readiness,/20270130000000_production_email_automation\.sql/);
});

test('optional intake configuration cannot take down unrelated agency operations',()=>{
 assert.match(management,/if \(result\.error\) setError/);
 assert.match(management,/else setData\(result\.data\)/);
 assert.match(management,/if \(intake\.error\)/);
 assert.match(management,/Client intake is paused until the intake-options migration is applied/);
 assert.match(management,/section==='clients'&&!!clientOptionsError/);
});
