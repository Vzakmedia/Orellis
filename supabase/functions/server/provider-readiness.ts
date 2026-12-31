import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { storedProviderKey } from "./provider-credentials.ts";

export const providerReadiness=new Hono();
const options={auth:{persistSession:false,autoRefreshToken:false}};

async function authorize(bearer:string,capability:string){
 const url=Deno.env.get("SUPABASE_URL")||"",anon=Deno.env.get("SUPABASE_ANON_KEY")||"";
 if(!url||!anon)return {error:"Supabase server configuration is incomplete.",status:503 as const};
 const caller=createClient(url,anon,{...options,global:{headers:{Authorization:`Bearer ${bearer}`}}});
 const identity=await caller.auth.getUser(bearer);
 if(identity.error||!identity.data.user)return {error:"A valid signed-in session is required.",status:401 as const};
 const allowed=await caller.rpc("orellis_has_admin_permission",{requested_capability:capability});
 if(allowed.error||allowed.data!==true)return {error:"The matching delegated administrator capability is required.",status:403 as const};
 let claims:{aal?:string;amr?:{method:string;timestamp:number}[]};
 try{const part=bearer.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));}catch{return {error:"Invalid session claims.",status:401 as const};}
 const verified=Math.max(0,...(claims.amr||[]).filter(item=>["totp","mfa/phone"].includes(item.method)).map(item=>item.timestamp));
 if(claims.aal!=="aal2"||Date.now()/1000-verified>900)return {error:"Complete a recent administrator authenticator challenge.",status:403 as const};
 return {user:identity.data.user};
}

providerReadiness.post("/provider-readiness",async c=>{
 c.header("Cache-Control","no-store");
 let input:{provider?:unknown};
 try{const raw=await c.req.text();if(raw.length>256)throw new Error();input=JSON.parse(raw);}catch{return c.json({error:"Choose a supported provider diagnostic."},400);}
 const provider=String(input.provider||"");
 if(!["resend","stripe"].includes(provider))return c.json({error:"Choose Resend or Stripe."},400);
 const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"";
 const auth=await authorize(bearer,provider==="resend"?"communications.manage":"finance.manage");
 if("error" in auth)return c.json({error:auth.error},auth.status);
 try{
  if(provider==="resend"){
   const key=Deno.env.get("RESEND_API_KEY")||await storedProviderKey("resend");
   if(key.length<16)throw new Error("Resend is not configured.");
   const response=await fetch("https://api.resend.com/domains",{headers:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(12000)});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(`Resend rejected the configuration check (HTTP ${response.status}).`);
   const domains=Array.isArray(body.data)?body.data:[];
   const configured=domains.find((item:any)=>String(item.name||"").toLowerCase()==="orellis.org");
   return c.json({provider:"Resend",connected:true,mode:"API configuration",detail:configured?.status==="verified"?"orellis.org is verified. No email was sent.":"API key authenticated, but orellis.org is not reported as verified. No email was sent."});
  }
  const serverKey=Deno.env.get("STRIPE_SECRET_KEY")||"";
  const key=serverKey.startsWith("sk_test_")?serverKey:await storedProviderKey("stripe_test");
  if(!key.startsWith("sk_test_"))throw new Error("Stripe diagnostics require a test-mode secret.");
  const response=await fetch("https://api.stripe.com/v1/account",{headers:{Authorization:`Bearer ${key}`,"Stripe-Version":"2024-06-20"},signal:AbortSignal.timeout(12000)});
  const account=await response.json().catch(()=>({}));
  if(!response.ok||account.object!=="account")throw new Error(`Stripe rejected the test configuration check (HTTP ${response.status}).`);
  return c.json({provider:"Stripe",connected:true,mode:"test",detail:"Test account authenticated. No customer, invoice, charge, or payment was created."});
 }catch(error){return c.json({error:error instanceof Error?error.message:"Provider diagnostic failed."},503);}
});
