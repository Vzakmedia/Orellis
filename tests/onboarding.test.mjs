import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const read=path=>fs.readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const compiled=ts.transpileModule(read('supabase/functions/server/onboarding-rules.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {validTemporaryPassword}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
test('temporary password validation enforces length and all required character classes',()=>{
 assert.equal(validTemporaryPassword('Temporary-Test-Password9!'),true);
 for(const value of [null,undefined,{},123,'shortA1!','onlylowercasepassword123!','ONLYUPPERCASEPASSWORD123!','NoNumbersInThisPassword!','NoSymbolsInThisPassword123','Has WhitespacePassword123!',`Aa1!${'x'.repeat(125)}`])assert.equal(validTemporaryPassword(value),false);
 assert.equal(validTemporaryPassword(`Aa1!${'x'.repeat(124)}`),true);
});
test('provisioning uses fresh MFA, protected onboarding state, and does not return passwords',()=>{
 const edge=read('supabase/functions/server/index.tsx');
 assert.match(edge,/claims\.aal !== "aal2"/);
 assert.match(edge,/mfaAt > 900/);
 assert.match(edge,/emailOwnershipVerified!==true/);
 assert.match(edge,/app_metadata:\{orellis_onboarding:true\}/);
 assert.match(edge,/orellis_password_onboarding/);
 assert.match(edge,/input\.temporaryPassword=undefined/);
 assert.doesNotMatch(edge,/console\.(log|error)\([^)]*(?:input|temporaryPassword)/);
});
test('administrator account email uses Supabase signed links delivered directly by Resend',()=>{
 const edge=read('supabase/functions/server/index.tsx');
 assert.match(edge,/auth\.admin\.generateLink\(\{type:"invite"/);
 assert.match(edge,/auth\.admin\.generateLink\(\{type:"recovery"/);
 assert.match(edge,/sendResendMail/);
 assert.match(edge,/properties\.hashed_token/);
 assert.match(edge,/token_hash=.*type=invite/);
 assert.doesNotMatch(edge,/inviteUserByEmail|resetPasswordForEmail/);
 assert.match(edge,/Inbox delivery is not yet confirmed|inbox delivery is not yet confirmed/);
 assert.match(edge,/pendingAdminSetup=p\.role==="admin"&&p\.access_status==="PENDING"&&input\.action==="password_reset"/);
 assert.match(edge,/adminMfaRecovery=p\.role==="admin"&&\["list_factors","remove_factor"\]\.includes\(input\.action\)/);
});
test('password callback explicitly verifies signed links before rendering the form',()=>{
 const security=read('src/AdminSecurity.tsx'),app=read('src/App.tsx');
 assert.match(security,/supabase\.auth\.verifyOtp\(\{token_hash:tokenHash,type\}\)/);
 assert.match(security,/exchangeCodeForSession/);
 assert.match(security,/setSession\(\{access_token:accessToken,refresh_token:refreshToken\}\)/);
 const callback=security.slice(security.indexOf('export function CompletePassword'));
 assert.ok(callback.indexOf("url.searchParams.get('token_hash')")<callback.indexOf('supabase.auth.getSession()'),'signed invitation tokens must replace any existing browser session before password setup');
 assert.match(app,/pathname === '\/auth\/complete' \? <CompletePassword \/> : <FirstSignInGate><AuthenticationGate>/);
});
test('password setup is followed by mandatory authenticator enrollment before app access',()=>{
 const security=read('src/AdminSecurity.tsx'),app=read('src/App.tsx');
 const sql=read('supabase/migrations/20261223000000_require_authenticator.sql');
 assert.match(app,/<FirstSignInGate><AuthenticationGate>/);
 assert.match(security,/listFactors\(\).*getAuthenticatorAssuranceLevel\(\)/s);
 assert.match(security,/!hasVerified\|\|result\.data\.currentLevel!=='aal2'/);
 assert.match(security,/Password setup and agency approval do not bypass this requirement/);
 assert.match(sql,/factor_type='totp' and status='verified'/);
 assert.match(sql,/auth\.jwt\(\)->>'aal','aal1'\)='aal2'/);
 assert.doesNotMatch(sql,/or not exists/);
});
test('password-change enforcement is backed by protected database state and auth trigger',()=>{
 const sql=read('supabase/migrations/20261209000000_admin_onboarding.sql');
 assert.match(sql,/revoke all on public\.orellis_password_onboarding from public,anon,authenticated/);
 assert.match(sql,/after update of encrypted_password on auth\.users/);
 assert.match(sql,/not public\.orellis_password_setup_required\(\) and/);
 assert.match(sql,/raw_app_meta_data/);
 assert.doesNotMatch(sql,/raw_user_meta_data/);
});
test('auth-action recovery safely upgrades temporary-password audit support',()=>{
 const sql=read('supabase/migrations/20261220000000_auth_action_reservation_recovery.sql');
 assert.match(sql,/create table if not exists public\.auth_admin_activity/);
 assert.match(sql,/drop constraint if exists auth_admin_activity_action_check/);
 assert.match(sql,/temporary_password/);
 assert.match(sql,/create table if not exists public\.orellis_password_onboarding/);
 assert.match(sql,/if not exists\(select 1 from pg_trigger/);
 assert.match(sql,/grant execute on function public\.orellis_reserve_auth_action.*to service_role/s);
 const edge=read('supabase/functions/server/index.tsx');
 assert.match(edge,/auth-action reservation recovery migration/);
});
test('publishing keeps private drafts separate and checks versions before modifying live content',()=>{
 const sql=read('supabase/migrations/20261209000000_admin_onboarding.sql');
 assert.match(sql,/if publish_now then\s+update public\.agency_content/);
 assert.match(sql,/Publication changed\. Reload before saving/);
 assert.match(sql,/revoke all on public\.orellis_publication_drafts from public,anon,authenticated/);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/CONTENT_DRAFT_SAVED/);
});
