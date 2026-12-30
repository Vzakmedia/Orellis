import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const migration=read('supabase/migrations/20270131000000_delegated_admin_rpc_conversion.sql');
const backend=read('src/lib/backend.tsx');
const app=read('src/App.tsx');
const statements=read('src/FinancialStatements.tsx');
const locations=read('supabase/functions/server/locations.ts');
const gusto=read('supabase/functions/server/gusto.ts');
const resend=read('supabase/functions/server/resend-email.ts');
const invoices=read('supabase/functions/server/service-invoices.ts');
const provider=read('supabase/functions/server/provider-readiness.ts');

test('delegated RPC conversion maps domains without widening the compatibility helper',()=>{
 for(const capability of ['operations.manage','clinical_compliance.manage','finance.manage','communications.manage'])assert.match(migration,new RegExp(capability.replace('.','\\.')));
 assert.match(migration,/orellis_admin_session/);
 assert.match(migration,/orellis_admin_staff_directory/);
 assert.match(migration,/orellis_publish_general_update/);
 assert.match(migration,/orellis_billing_workspace/);
 assert.match(migration,/pg_get_functiondef/);
 assert.match(migration,/Compatibility wrappers may intentionally contain no guard/);
 assert.match(migration,/Client compatibility wrapper does not delegate to the guarded versioned RPC/);
 assert.doesNotMatch(migration,/Delegated conversion found no legacy guard/);
 assert.doesNotMatch(migration,/A required delegated RPC is missing/);
 assert.match(migration,/Optional historical/);
 assert.match(migration,/Broad compatibility helper was unexpectedly widened/);
 assert.doesNotMatch(backend,/ADMIN_EMAIL|vzakmedia@gmail\.com/);
 assert.match(backend,/adminCapabilityKeys\.map\(requested_capability/);
 assert.match(backend,/orellis_has_admin_permission/);
 assert.match(backend,/PostgREST can briefly retain its previous schema/);
 assert.match(backend,/const legacy=await supabase\.rpc\('orellis_is_admin'\)/);
 assert.match(backend,/orellis-current-administrator-role-repair\.sql/);
 assert.match(backend,/adminRoleMigration/);
 assert.match(backend,/delegatedAdminMigration/);
 assert.match(backend,/familyFacilityOnboardingMigration/);
});

test('edge endpoints enforce matching delegated capabilities while identity and SMS stay platform scoped',()=>{
 assert.match(locations,/requested_capability:'operations\.manage'/);
 assert.match(gusto,/requested_capability:"finance\.manage"/);
 assert.match(resend,/requested_capability:"communications\.manage"/);
 assert.match(invoices,/requested_capability:"finance\.manage"/);
});

test('employee earnings sources and statement boundary remove care-recipient and facility descriptors',()=>{
 assert.match(statements,/employeeSafeFinancialEntries/);
 assert.match(statements,/label:'Approved care shift',detail:'Recorded work time'/);
 assert.match(app,/label:'Approved care shift',detail:'Recorded work time'/);
 assert.doesNotMatch(app,/label:p\.client,detail:'Local demo earnings'/);
});

test('provider diagnostics are non-sending and constrained to sandbox or test contracts',()=>{
 assert.match(provider,/https:\/\/api\.resend\.com\/domains/);
 assert.match(provider,/https:\/\/api\.stripe\.com\/v1\/account/);
 assert.match(provider,/startsWith\("sk_test_"\)/);
 assert.doesNotMatch(provider,/\/emails|payment_intents|charges/);
});
