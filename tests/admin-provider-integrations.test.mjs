import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isIntegrationId, parseIntegrationCredentials } from '../supabase/functions/_shared/provider-integration-catalog.ts';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20270218000000_admin_provider_integrations.sql');
const edge = read('supabase/functions/server/provider-integrations.ts');

test('only known providers accept bounded provider-specific credential sets', () => {
  const apiKey = 'test-credential-000000';
  assert.equal(isIntegrationId('__proto__'), false);
  assert.equal(isIntegrationId('arbitrary-service'), false);
  assert.deepEqual(parseIntegrationCredentials('checkr', { apiKey }), { apiKey });
  assert.equal(parseIntegrationCredentials('checkr', { apiKey: `${apiKey}\n` }), null);
  assert.equal(parseIntegrationCredentials('resend', { apiKey }), null);
  assert.equal(parseIntegrationCredentials('stripe_test', { apiKey: `sk_live_${apiKey}` }), null);
  assert.deepEqual(parseIntegrationCredentials('stripe_test', { apiKey: `sk_test_${apiKey}` }), { apiKey: `sk_test_${apiKey}` });
  assert.equal(parseIntegrationCredentials('gusto_sandbox', { apiKey }), null);
  assert.equal(parseIntegrationCredentials('gusto_sandbox', { clientId: 'client-id', clientSecret: apiKey, tokenKey: 'ignored' }), null);
  assert.deepEqual(parseIntegrationCredentials('gusto_production', { clientId: 'client-id', clientSecret: apiKey }), { clientId: 'client-id', clientSecret: apiKey });
});

test('Vault is service-only, create-once, and audits metadata rather than keys', () => {
  assert.match(sql, /enable row level security/);
  assert.match(sql, /vault\.create_secret\(credentials::text/);
  assert.match(sql, /join vault\.decrypted_secrets v on v\.id=i\.secret_id/);
  assert.match(sql, /from public,anon,authenticated,service_role;\s*grant execute[\s\S]*to service_role;/);
  assert.match(sql, /pg_advisory_xact_lock[\s\S]*if exists[\s\S]*23505/);
  assert.match(sql, /'PROVIDER_CREDENTIALS_ADDED','\{\}'::jsonb,jsonb_build_object\('provider',provider_id\)/);
});

test('the admin route requires verified identity, platform capability and recent MFA before handling credentials', () => {
  assert.ok(edge.indexOf('caller.auth.getUser(bearer)') < edge.indexOf('await c.req.json()'));
  assert.match(edge, /requested_capability:"platform\.full_access"/);
  assert.match(edge, /claims\.data\?\.claims\.aal!=="aal2"\|\|!recent/);
  assert.match(edge, /now-method\.timestamp<=900/);
  assert.match(edge, /select\("provider,created_at"\)/);
  assert.match(edge, /configured\.data\|\|existingKeys\[provider\]\(\)/);
  assert.match(edge, /redirect:"error"/);
  assert.doesNotMatch(edge, /console\.|c\.json\(.*(?:key:|clientSecret:|tokenKey:)/);
});

test('the approved runtime integrations resolve managed credentials without changing provider workflows', () => {
  const gusto=read('supabase/functions/server/gusto.ts');
  assert.match(gusto, /readProviderCredentials\(environment==="production"\?"gusto_production":"gusto_sandbox",config\.db\)/);
  assert.match(gusto, /encrypt\(token\.access_token,credentials\.encryptionSecret\)/);
  assert.match(gusto, /client_id:credentials\.clientId,client_secret:credentials\.clientSecret,refresh_token/);
  assert.match(read('supabase/functions/server/resend-email.ts'), /Deno\.env\.get\("RESEND_API_KEY"\)\|\|await storedProviderKey\("resend"\)/);
  assert.match(read('supabase/functions/server/provider-readiness.ts'), /await storedProviderKey\("stripe_test"\)/);
  assert.match(read('src/App.tsx'), /tab === 'Integrations' && platform && <AdminIntegrations/);
  assert.doesNotMatch(read('src/AdminIntegrations.tsx'), /localStorage|sessionStorage|orellis_read_provider_credentials/);
});
