import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui=readFileSync('src/PayrollExport.tsx','utf8');
const server=readFileSync('supabase/functions/server/gusto.ts','utf8');
const migration=readFileSync('supabase/migrations/20270124000000_gusto_oauth_connection.sql','utf8');
const index=readFileSync('supabase/functions/server/index.tsx','utf8');
const supabaseConfig=readFileSync('supabase/config.toml','utf8');
const callback=readFileSync('src/GustoCallback.tsx','utf8');
const main=readFileSync('src/main.tsx','utf8');
const mappingUi=readFileSync('src/GustoEmployeeMapping.tsx','utf8');
const mappingMigration=readFileSync('supabase/migrations/20270125000000_gusto_company_employee_mapping.sql','utf8');

test('Gusto connection is MFA-gated and keeps tokens server-side',()=>{
  assert.match(server,/claims\.aal!==\"aal2\"/);
  assert.match(server,/AES-GCM/);
  assert.match(server,/GUSTO_TOKEN_ENCRYPTION_KEY/);
  assert.doesNotMatch(ui,/GUSTO_CLIENT_SECRET|GUSTO_TOKEN_ENCRYPTION_KEY|encrypted_access_token|encrypted_refresh_token/);
});

test('OAuth state is one-time, expiring, and callback-mounted',()=>{
  assert.match(server,/\.is\(\"used_at\",null\)\.gt\(\"expires_at\"/);
  assert.match(server,/state_hash:await digest\(state\)/);
  assert.match(index,/app\.route\(\"\/make-server-34b2ba1e\", gusto\)/);
  assert.match(supabaseConfig,/\[functions\.make-server-34b2ba1e\][\s\S]*verify_jwt = false/);
  const entrypoint=supabaseConfig.match(/^entrypoint = "([^"]+)"$/m)?.[1];
  assert.ok(entrypoint,'the deployed function name needs an explicit source entrypoint');
  assert.equal(readFileSync(new URL(entrypoint,new URL('../supabase/config.toml',import.meta.url)),'utf8'),index);
  assert.match(main,/window\.location\.pathname === '\/gusto\/callback'/);
  assert.match(callback,/Authorization:`Bearer \$\{auth\.data\.session\.access_token\}`/);
  assert.doesNotMatch(server,/gusto\.get\("\/gusto\/callback"/);
  assert.match(server,/const redirectUri=callbackUri\(auth\.config\.site\.origin\+"\/",auth\.config\.site\)/);
  assert.match(callback,/exchangeRedirectUri=`\$\{window\.location\.origin\}\/gusto\/callback`/);
  assert.match(server,/\.eq\(\"actor_auth_id\",actor\)/);
});

test('database denies browser reads of encrypted provider tokens',()=>{
  assert.match(migration,/revoke all on public\.gusto_connections, public\.gusto_oauth_states from public, anon, authenticated/);
  assert.match(migration,/orellis_payroll_authorized\(\)/);
});

test('UI does not claim OAuth alone runs payroll or creates W-2s',()=>{
  assert.match(ui,/connecting does not submit payroll or create W-2s/i);
  assert.match(ui,/approved-hours submission, payroll calculation, tax filing, payment, and W-2 import are not enabled/i);
});

test('Gusto authorization opens outside the embedded Make preview',()=>{
  assert.match(ui,/Continue to Gusto in a new tab/);
  assert.match(ui,/target=\"_blank\"/);
  assert.match(ui,/rel=\"noopener noreferrer\"/);
  assert.doesNotMatch(ui,/window\\.location\\.assign\\(body\\.url\\)/);
});

test('company discovery and employee mapping remain review-only',()=>{
  assert.match(server,/\"\/v1\/token_info\"/);
  assert.match(server,/`\/v1\/companies\/\$\{companyUuid\}\/employees`/);
  assert.match(server,/\.eq\(\"actor_auth_id\",actor\)/);
  assert.match(mappingUi,/No match is inferred from names or email addresses/);
  assert.match(mappingUi,/does not create employees, change employment records, submit hours, run payroll, or retrieve tax forms/);
  assert.doesNotMatch(server,/payrolls.*submit|submit.*payrolls|calculate.*payroll/i);
  assert.match(server,/Gusto denied \$\{purpose\} access \(HTTP 403\)/);
  assert.match(server,/company details\"\)\.catch\(\(\)=>\(\{name:\"Authorized Gusto company\"\}\)\)/);
});

test('employee mappings are private and one-to-one',()=>{
  assert.match(mappingMigration,/unique\(company_uuid,employee_uuid\)/);
  assert.match(mappingMigration,/profile_id uuid primary key references public\.profiles/);
  assert.match(mappingMigration,/revoke all on public\.gusto_staff_mappings from public,anon,authenticated/);
});

test('active administrators are company staff eligible for provider-managed payroll mapping',()=>{
  const server=readFileSync('supabase/functions/server/gusto.ts','utf8');
  const ui=readFileSync('src/GustoEmployeeMapping.tsx','utf8');
  assert.match(server,/\["caregiver_cna","clinician_rn","admin"\]/);
  assert.match(ui,/Company administrator/);
  assert.match(ui,/compensation|employee matching/i);
});
