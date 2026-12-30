import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const roles=readFileSync(new URL('../supabase/migrations/20270129000000_administrative_role_foundation.sql',import.meta.url),'utf8');
const email=readFileSync(new URL('../supabase/migrations/20270130000000_production_email_automation.sql',import.meta.url),'utf8');
const roleUi=readFileSync(new URL('../src/AdminAccessRoles.tsx',import.meta.url),'utf8');
const roleManagement=readFileSync(new URL('../supabase/migrations/20270201000000_administrator_onboarding_and_role_management.sql',import.meta.url),'utf8');
const companyStaff=readFileSync(new URL('../supabase/migrations/20270202000000_administrators_as_company_staff.sql',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const backend=readFileSync(new URL('../src/lib/backend.tsx',import.meta.url),'utf8');
const security=readFileSync(new URL('../src/AdminSecurity.tsx',import.meta.url),'utf8');
const emailUi=readFileSync(new URL('../src/EmailGovernanceAdmin.tsx',import.meta.url),'utf8');

test('administrative matrix is explicit, audited, and fails closed for legacy RPCs',()=>{
 for(const role of ['platform_admin','operations_admin','clinical_compliance_admin','finance_admin','communications_admin'])assert.match(roles,new RegExp(role));
 for(const capability of ['platform\\.full_access','operations\\.manage','clinical_compliance\\.manage','finance\\.manage','communications\\.manage'])assert.match(roles,new RegExp(capability));
 assert.match(roles,/create or replace function public\.orellis_has_admin_permission/);
 assert.match(roles,/select public\.orellis_has_admin_permission\('platform\.full_access'\)/);
 assert.match(roles,/At least one Platform Administrator is required/);
 assert.match(roles,/ADMIN_ROLE_ASSIGNMENT/);
 assert.match(roleUi,/dedicated administrator accounts/i);
 assert.match(roleUi,/legacy full-console access/);
 assert.match(roleUi,/Create profile & send invitation/);
 assert.match(roleUi,/Assign or remove a role/);
 assert.match(roleUi,/Send replacement setup link/);
 assert.match(roleManagement,/orellis_platform_onboard_admin/);
 assert.match(roleManagement,/Role activation requires the matching confirmed Auth identity and a verified authenticator/);
 assert.match(roleManagement,/You cannot remove your own Platform Administrator role/);
 assert.match(roleManagement,/At least one Platform Administrator is required/);
 assert.match(companyStaff,/vzakmedia@gmail\.com/);
 assert.match(companyStaff,/Super Administrator/);
 assert.match(companyStaff,/role in\('caregiver_cna','clinician_rn','admin'\)/);
 assert.match(app,/active status alone does not grant the administration dashboard/i);
 assert.match(app,/Administrative role management/);
 assert.match(backend,/document\.addEventListener\('visibilitychange', visible\)/);
 assert.match(backend,/setInterval\(retry, 30000\)/);
 assert.match(security,/Only the Super Administrator can inspect or remove another person’s lost MFA factor/);
 assert.doesNotMatch(security,/people\.filter\(p => p\.role !== 'admin'\)/);
});

test('email automation retries safely and exposes scheduler health without SMS delivery',()=>{
 assert.match(email,/next_attempt_at timestamptz not null default now\(\)/);
 assert.match(email,/STALE_SEND_LEASE/);
 assert.match(email,/interval '20 minutes'/);
 assert.match(email,/attempts<5/);
 assert.match(email,/orellis_email_due_batch/);
 assert.match(email,/orellis_begin_automation_run/);
 assert.match(email,/orellis_finish_automation_run/);
 assert.match(email,/orellis_admin_retry_email/);
 assert.match(email,/communications\.manage/);
 assert.match(emailUi,/Automatic retry after/);
 assert.match(emailUi,/Last scheduler run/);
 assert.match(emailUi,/stop after five attempts/);
});
