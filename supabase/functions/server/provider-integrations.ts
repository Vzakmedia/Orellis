import { Hono } from "npm:hono";
import { bodyLimit } from "npm:hono/body-limit";
import { createClient } from "npm:@supabase/supabase-js@2";
import { integrationCatalog, isIntegrationId, parseIntegrationCredentials } from "../_shared/provider-integration-catalog.ts";
import { integrationClientOptions, providerServiceClient, storedProviderKey } from "./provider-credentials.ts";

export const providerIntegrations = new Hono();
const existingKeys = {
  checkr: () => Boolean(Deno.env.get("CHECKR_API_KEY")),
  resend: () => Boolean(Deno.env.get("RESEND_API_KEY")),
  stripe_test: () => (Deno.env.get("STRIPE_SECRET_KEY")||"").startsWith("sk_test_"),
  gusto_sandbox: () => Boolean(Deno.env.get("GUSTO_CLIENT_ID") && Deno.env.get("GUSTO_CLIENT_SECRET")),
  gusto_production: () => Boolean(Deno.env.get("GUSTO_CLIENT_ID") && Deno.env.get("GUSTO_CLIENT_SECRET")),
};

async function checkProvider(provider: 'checkr' | 'resend' | 'stripe_test', key: string) {
  const url = {
    checkr: "https://api.checkr.com/v1/account",
    resend: "https://api.resend.com/domains",
    stripe_test: "https://api.stripe.com/v1/account",
  }[provider];
  const response = await fetch(url,{
    headers:{Accept:"application/json",Authorization:provider==="checkr"?`Basic ${btoa(`${key}:`)}`:`Bearer ${key}`},
    redirect:"error",signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    return false;
  }
  const result = await response.json();
  if (provider==="resend") return Array.isArray(result?.data) && result.data.some((domain: {name?:string;status?:string}) => domain?.name==="orellis.org" && domain.status==="verified");
  if (provider==="stripe_test") return result?.object==="account";
  return typeof result?.id==="string" && result.id.length>0;
}

providerIntegrations.post("/provider-integrations",bodyLimit({
  maxSize:4096,onError:c=>c.json({error:"Request too large."},413),
}),async c=>{
  c.header("Cache-Control","no-store");
  try {
    const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY");
    if(!url||!anon)return c.json({error:"Integration setup is not available."},503);
    const bearer=c.req.header("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if(!bearer)return c.json({error:"Sign in with a Platform Administrator account."},401);
    const caller=createClient(url,anon,{...integrationClientOptions,global:{headers:{Authorization:`Bearer ${bearer}`}}});
    const {data:identity,error}=await caller.auth.getUser(bearer);
    if(error||!identity.user)return c.json({error:"Sign in with a Platform Administrator account."},401);
    const permission=await caller.rpc("orellis_has_admin_permission",{requested_capability:"platform.full_access"});
    const claims=await caller.auth.getClaims(bearer);
    const now=Date.now()/1000;
    const amr=claims.data?.claims.amr;
    const recent=Array.isArray(amr) && amr.some(method=>method!==null&&typeof method==="object"&&["totp","mfa/phone"].includes(method.method) &&
      Number.isFinite(method.timestamp) && method.timestamp<=now+30 && now-method.timestamp<=900);
    if(permission.error||permission.data!==true||claims.error||claims.data?.claims.aal!=="aal2"||!recent)
      return c.json({error:"Platform Administrator access and an authenticator check within 15 minutes are required."},403);
    const raw=await c.req.json().catch(()=>null);
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return c.json({error:"Invalid integration request."},400);
    const input=raw as Record<string,unknown>;
    const db=providerServiceClient();
    if(input.action==="status"){
      const result=await db.from("orellis_provider_integrations").select("provider,created_at");
      if(result.error)return c.json({error:"Apply the Admin provider integrations SQL migration first."},503);
      return c.json({providers:Object.keys(integrationCatalog).filter(isIntegrationId).map(id=>{
        const saved=result.data.find(row=>row.provider===id);
        return {id,source:saved?"vault":existingKeys[id]()?"server":"none",savedAt:saved?.created_at||null};
      })});
    }
    if(!isIntegrationId(input.provider))return c.json({error:"Choose a supported provider."},400);
    const provider=input.provider;
    if(input.action==="check"&&provider==="checkr"){
      const apiKey=Deno.env.get("CHECKR_API_KEY")||await storedProviderKey("checkr");
      if(!apiKey||!await checkProvider("checkr",apiKey))return c.json({error:"Checkr account access could not be confirmed."},422);
      return c.json({message:"Checkr account access verified. No screening records were read or changed."});
    }
    if(input.action!=="save")return c.json({error:"Unsupported provider action."},400);
    const credentials=parseIntegrationCredentials(provider,input.credentials);
    if(!credentials)return c.json({error:"Check the credential format and environment."},400);
    const configured=await db.from("orellis_provider_integrations").select("provider").eq("provider",provider).maybeSingle();
    if(configured.error)return c.json({error:"Apply the Admin provider integrations SQL migration first."},503);
    if(configured.data||existingKeys[provider]())return c.json({error:"This integration already has credentials. This screen does not replace existing credentials."},409);
    if("apiKey" in credentials){
      if(provider!=="checkr"&&provider!=="resend"&&provider!=="stripe_test")return c.json({error:"Invalid provider credential type."},400);
      if(!await checkProvider(provider,credentials.apiKey))return c.json({error:provider==="resend"?"Resend could not verify access to the orellis.org sending domain. No credential was saved.":"The provider could not verify account access. No credential was saved."},422);
    } else {
      const environment=provider==="gusto_production"?"production":"sandbox";
      const connection=await db.from("gusto_connections").select("id").eq("environment",environment).maybeSingle();
      if(connection.error)return c.json({error:"Apply the Gusto connection SQL migration first."},503);
      if(connection.data)return c.json({error:"An authorized Gusto company already uses this environment."},409);
    }
    const storedCredentials="clientId" in credentials
      ? {...credentials,tokenKey:Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,"0")).join("")}
      : credentials;
    const result=await db.rpc("orellis_store_provider_credentials",{provider_id:provider,credentials:storedCredentials,actor_id:identity.user.id});
    if(result.error)return c.json({error:result.error.code==="23505"?"Another administrator already configured this provider.":"Credentials could not be saved securely."},result.error.code==="23505"?409:503);
    return c.json({message:"apiKey" in credentials?"Credential verified and saved in Vault.":"OAuth credentials saved in Vault. Authorize the company from Payroll to finish connecting Gusto."});
  }catch{
    // Do not expose or log provider responses, database errors, or submitted input.
    return c.json({error:"Integration request failed. Check setup and connectivity, then retry."},503);
  }
});
