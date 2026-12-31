import { createClient } from "npm:@supabase/supabase-js@2";
import { parseIntegrationCredentials, type IntegrationId } from "../_shared/provider-integration-catalog.ts";

export const integrationClientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

export function providerServiceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Integration storage is unavailable.");
  return createClient(url,key,integrationClientOptions);
}
export async function readProviderCredentials(provider: IntegrationId, db = providerServiceClient()) {
  const result = await db.rpc("orellis_read_provider_credentials",{ provider_id: provider });
  if (result.error) throw new Error("Integration storage is unavailable. Apply the provider integrations migration.");
  if (result.data === null) return null;
  if ((provider==="gusto_sandbox"||provider==="gusto_production") && typeof result.data==="object" && !Array.isArray(result.data)) {
    const {tokenKey,...fields}=result.data;
    const credentials=parseIntegrationCredentials(provider,fields);
    if(credentials&&"clientId" in credentials&&typeof tokenKey==="string"&&/^[a-f0-9]{64}$/.test(tokenKey))
      return {...credentials,tokenKey};
    throw new Error("The saved Gusto configuration is invalid.");
  }
  const credentials = parseIntegrationCredentials(provider,result.data);
  if (!credentials) throw new Error("The saved provider configuration is invalid.");
  return credentials;
}
export async function storedProviderKey(provider: 'checkr' | 'resend' | 'stripe_test') {
  const credentials = await readProviderCredentials(provider);
  return credentials && 'apiKey' in credentials ? credentials.apiKey : '';
}
