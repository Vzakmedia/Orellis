import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { readProviderCredentials } from "./provider-credentials.ts";

export const gusto = new Hono();
const options={auth:{persistSession:false,autoRefreshToken:false}};
const encoder=new TextEncoder();

function base(environment:"sandbox"|"production"){
  return environment==="production"?"https://api.gusto.com":"https://api.gusto-demo.com";
}
function configuration(){
  const supabaseUrl=Deno.env.get("SUPABASE_URL")||"";
  const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
  const anonKey=Deno.env.get("SUPABASE_ANON_KEY")||"";
  const site=new URL(Deno.env.get("ORELLIS_APP_URL")||"");
  if(!/^https:\/\/[^/]+$/.test(supabaseUrl)||!serviceKey||!anonKey)throw new Error("Supabase server configuration is incomplete.");
  if(site.protocol!=="https:"||site.username||site.password)throw new Error("A trusted HTTPS ORELLIS_APP_URL is required.");
  const db=createClient(supabaseUrl,serviceKey,options);
  return {supabaseUrl,anonKey,site,db};
}
async function oauthCredentials(config:ReturnType<typeof configuration>,environment:"sandbox"|"production"){
  const clientId=Deno.env.get("GUSTO_CLIENT_ID")||"",clientSecret=Deno.env.get("GUSTO_CLIENT_SECRET")||"";
  const legacyKey=Deno.env.get("GUSTO_TOKEN_ENCRYPTION_KEY")||"";
  if(clientId&&clientSecret.length>=16&&legacyKey.length>=32)return {clientId,clientSecret,encryptionSecret:legacyKey};
  const stored=await readProviderCredentials(environment==="production"?"gusto_production":"gusto_sandbox",config.db);
  if(stored&&"clientId" in stored&&"tokenKey" in stored&&typeof stored.tokenKey==="string")
    return {clientId:stored.clientId,clientSecret:stored.clientSecret,encryptionSecret:stored.tokenKey};
  throw new Error("Add Gusto OAuth credentials for this environment in Admin → Integrations before authorizing.");
}
async function digest(value:string){
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(value)));
  return Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("");
}
function encode(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes));}
function decode(value:string){return Uint8Array.from(atob(value),character=>character.charCodeAt(0));}
async function encrypt(value:string,secret:string){
  const material=await crypto.subtle.digest("SHA-256",encoder.encode(secret));
  const key=await crypto.subtle.importKey("raw",material,{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(value)));
  return {value:encode(encrypted),iv:encode(iv)};
}
async function decrypt(value:string,iv:string,secret:string){
  const material=await crypto.subtle.digest("SHA-256",encoder.encode(secret));
  const key=await crypto.subtle.importKey("raw",material,{name:"AES-GCM"},false,["decrypt"]);
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(iv)},key,decode(value)));
}
async function administrator(bearer:string){
  const config=configuration();
  const caller=createClient(config.supabaseUrl,config.anonKey,{...options,global:{headers:{Authorization:`Bearer ${bearer}`}}});
  const identity=await caller.auth.getUser(bearer);
  if(identity.error||!identity.data.user)return {error:"A valid signed-in session is required.",status:401 as const};
  const allowed=await caller.rpc("orellis_has_admin_permission",{requested_capability:"finance.manage"});
  if(allowed.error||allowed.data!==true)return {error:"Finance Administrator authorization is required.",status:403 as const};
  let claims:{aal?:string;amr?:{method:string;timestamp:number}[]};
  try{const part=bearer.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));}catch{return {error:"Invalid session claims.",status:401 as const};}
  const verified=Math.max(0,...(claims.amr||[]).filter(item=>["totp","mfa/phone"].includes(item.method)).map(item=>item.timestamp));
  if(claims.aal!=="aal2"||Date.now()/1000-verified>900)return {error:"Verify your administrator authenticator within the last 15 minutes before managing Gusto.",status:403 as const};
  return {user:identity.data.user,config};
}
function callbackUri(origin:string,site:URL){
  let candidate:URL;
  try{candidate=new URL(origin);}catch{throw new Error("The Orellis callback origin is invalid.");}
  const trusted=candidate.origin===site.origin||candidate.protocol==="https:"&&candidate.hostname.endsWith(".figma.site");
  if(!trusted||candidate.username||candidate.password||candidate.pathname!=="/")throw new Error("Use the configured Orellis app or its secure Make preview to connect Gusto.");
  return new URL("/gusto/callback",candidate).toString();
}
async function exchange(config:ReturnType<typeof configuration>,actor:string,state:string,code:string,redirectUri:string){
  const hash=await digest(state);
  const reserved=await config.db.from("gusto_oauth_states").update({used_at:new Date().toISOString()}).eq("state_hash",hash).eq("actor_auth_id",actor).is("used_at",null).gt("expires_at",new Date().toISOString()).select("environment").single();
  if(reserved.error||!reserved.data)throw new Error("Authorization expired, belongs to another administrator, or was already used.");
  const environment=reserved.data.environment as "sandbox"|"production";
  const credentials=await oauthCredentials(config,environment);
  const tokenResponse=await fetch(`${base(environment)}/oauth/token`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},body:new URLSearchParams({
    client_id:credentials.clientId,client_secret:credentials.clientSecret,code,grant_type:"authorization_code",redirect_uri:redirectUri,
  }),signal:AbortSignal.timeout(15000)});
  const token=await tokenResponse.json().catch(()=>({}));
  if(!tokenResponse.ok||typeof token.access_token!=="string"||typeof token.refresh_token!=="string")throw new Error("Gusto did not return a usable authorization. Confirm the exact redirect URI is registered for this client.");
  const [access,refresh]=await Promise.all([encrypt(token.access_token,credentials.encryptionSecret),encrypt(token.refresh_token,credentials.encryptionSecret)]);
  const expires=Number(token.expires_in);
  const saved=await config.db.from("gusto_connections").upsert({
    id:true,environment,encrypted_access_token:access.value,access_token_iv:access.iv,
    encrypted_refresh_token:refresh.value,refresh_token_iv:refresh.iv,
    token_expires_at:Number.isFinite(expires)?new Date(Date.now()+expires*1000).toISOString():null,
    connected_by:actor,connected_at:new Date().toISOString(),updated_at:new Date().toISOString(),
  });
  if(saved.error)throw new Error("Gusto authorized Orellis, but the encrypted connection could not be saved.");
  return environment;
}
async function connectionToken(config:ReturnType<typeof configuration>){
  const result=await config.db.from("gusto_connections").select("*").eq("id",true).single();
  if(result.error||!result.data)throw new Error("Connect Gusto before loading company data.");
  const connection=result.data;
  const credentials=await oauthCredentials(config,connection.environment);
  if(connection.token_expires_at&&Date.parse(connection.token_expires_at)>Date.now()+60000)
    return {connection,token:await decrypt(connection.encrypted_access_token,connection.access_token_iv,credentials.encryptionSecret)};
  const refreshToken=await decrypt(connection.encrypted_refresh_token,connection.refresh_token_iv,credentials.encryptionSecret);
  const refreshed=await fetch(`${base(connection.environment)}/oauth/token`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},body:new URLSearchParams({
    client_id:credentials.clientId,client_secret:credentials.clientSecret,refresh_token:refreshToken,grant_type:"refresh_token",
  }),signal:AbortSignal.timeout(15000)});
  const body=await refreshed.json().catch(()=>({}));
  if(!refreshed.ok||typeof body.access_token!=="string"||typeof body.refresh_token!=="string")throw new Error("The Gusto authorization expired and could not be refreshed. Disconnect and authorize Gusto again.");
  const [access,refresh]=await Promise.all([encrypt(body.access_token,credentials.encryptionSecret),encrypt(body.refresh_token,credentials.encryptionSecret)]);
  const expires=Number(body.expires_in),updated=await config.db.from("gusto_connections").update({
    encrypted_access_token:access.value,access_token_iv:access.iv,encrypted_refresh_token:refresh.value,refresh_token_iv:refresh.iv,
    token_expires_at:Number.isFinite(expires)?new Date(Date.now()+expires*1000).toISOString():null,updated_at:new Date().toISOString(),
  }).eq("id",true);
  if(updated.error)throw new Error("Gusto refreshed access, but the encrypted credentials could not be rotated.");
  return {connection:{...connection,token_expires_at:Number.isFinite(expires)?new Date(Date.now()+expires*1000).toISOString():null},token:body.access_token};
}
async function gustoGet(environment:"sandbox"|"production",token:string,path:string,purpose:string,versioned=true){
  const response=await fetch(`${base(environment)}${path}`,{headers:{Authorization:`Bearer ${token}`,Accept:"application/json",...(versioned?{"X-Gusto-API-Version":"2024-04-01"}:{})},signal:AbortSignal.timeout(15000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok){
    if(response.status===401)throw new Error("Gusto rejected the saved authorization. Disconnect and authorize again.");
    if(response.status===403)throw new Error(`Gusto denied ${purpose} access (HTTP 403). Enable the matching read permission for this app in the Gusto Developer Portal, then disconnect and authorize again.`);
    if(response.status===404)throw new Error(`Gusto could not find ${purpose} for the authorized sandbox company (HTTP 404). Confirm the employee exists in this company and the app uses the matching sandbox credentials.`);
    throw new Error(`Gusto could not load ${purpose} (HTTP ${response.status}). Retry, then review the Gusto developer log if it continues.`);
  }
  return body;
}
async function mappingWorkspace(config:ReturnType<typeof configuration>){
  const {connection,token}=await connectionToken(config),environment=connection.environment as "sandbox"|"production";
  const tokenInfo=await gustoGet(environment,token,"/v1/token_info","authorized-company identity",false);
  const companyUuid=String(tokenInfo?.resource?.uuid||tokenInfo?.resource_uuid||"");
  if(!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(companyUuid)||String(tokenInfo?.resource?.type||tokenInfo?.resource_type||"").toLowerCase()!=="company")
    throw new Error("This Gusto authorization is not scoped to one company. Reauthorize and select the intended company.");
  if(connection.company_uuid&&connection.company_uuid!==companyUuid)throw new Error("The authorized Gusto company changed. Disconnect before replacing the company mapping.");
  const [company,employees,staff,mappings]=await Promise.all([
    gustoGet(environment,token,`/v1/companies/${companyUuid}`,"company details").catch(()=>({name:"Authorized Gusto company"})),
    gustoGet(environment,token,`/v1/companies/${companyUuid}/employees`,"employee-directory"),
    config.db.from("profiles").select("id,full_name,email,role,access_status,is_w2_verified").in("role",["caregiver_cna","clinician_rn","admin"]).eq("access_status","ACTIVE").order("full_name"),
    config.db.from("gusto_staff_mappings").select("profile_id,company_uuid,employee_uuid,mapped_at").eq("company_uuid",companyUuid),
  ]);
  if(staff.error||mappings.error)throw new Error("Apply the Gusto employee-mapping migration before loading this workspace.");
  const companyName=String(company?.name||company?.trade_name||"Authorized Gusto company").slice(0,200);
  const saved=await config.db.from("gusto_connections").update({company_uuid:companyUuid,company_name:companyName,updated_at:new Date().toISOString()}).eq("id",true);
  if(saved.error)throw new Error("The authorized Gusto company could not be recorded.");
  const employeeRows=Array.isArray(employees)?employees:[];
  return {
    company:{uuid:companyUuid,name:companyName,environment},
    staff:staff.data||[],
    employees:employeeRows.slice(0,500).map((employee:any)=>({
      uuid:String(employee.uuid||employee.id||""),
      full_name:[employee.first_name,employee.middle_initial,employee.last_name].filter(Boolean).join(" ").slice(0,200),
      email:typeof employee.email==="string"?employee.email.slice(0,320):"",
      status:String(employee.current_employment_status||employee.employment_status||employee.status||"").slice(0,50),
    })).filter((employee:any)=>/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(employee.uuid)&&employee.full_name),
    mappings:mappings.data||[],
  };
}

gusto.post("/gusto",async c=>{
  c.header("Cache-Control","no-store");
  try{
    const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"";
    const auth=await administrator(bearer);
    if("error" in auth)return c.json({error:auth.error},auth.status);
    const raw=await c.req.text();
    if(new TextEncoder().encode(raw).length>1024)return c.json({error:"Request too large."},413);
    let input:{action?:string;environment?:string};
    try{input=JSON.parse(raw);if(!input||typeof input!=="object"||Array.isArray(input))throw new Error();}catch{return c.json({error:"Invalid request."},400);}
    if(input.action==="callback"){
      const callback=input as typeof input&{state?:unknown;code?:unknown;redirectUri?:unknown};
      if(typeof callback.state!=="string"||callback.state.length<20||callback.state.length>200||typeof callback.code!=="string"||callback.code.length<5||callback.code.length>1000||typeof callback.redirectUri!=="string")
        return c.json({error:"The Gusto callback is incomplete."},400);
      const redirectUri=callbackUri(new URL(callback.redirectUri).origin+"/",auth.config.site);
      if(callback.redirectUri!==redirectUri)return c.json({error:"The Gusto callback URI does not match this page."},400);
      const environment=await exchange(auth.config,auth.user.id,callback.state,callback.code,redirectUri);
      return c.json({connected:true,environment,message:"Gusto authorization was encrypted and saved."});
    }
    if(input.action==="status"){
      const connection=await auth.config.db.from("gusto_connections").select("environment,connected_at,token_expires_at,company_uuid,company_name").eq("id",true).maybeSingle();
      if(connection.error)return c.json({error:"Apply the Gusto connection migration before using this tool."},503);
      return c.json(connection.data?{connected:true,...connection.data}:{connected:false});
    }
    if(input.action==="check"){
      const {connection,token}=await connectionToken(auth.config);
      const tokenInfo=await gustoGet(connection.environment,token,"/v1/token_info","sandbox connection identity",false);
      const resourceType=String(tokenInfo?.resource?.type||tokenInfo?.resource_type||"").toLowerCase();
      if(resourceType!=="company")throw new Error("Gusto authorization is not scoped to one company.");
      return c.json({connected:true,environment:connection.environment,message:`${connection.environment==="sandbox"?"Sandbox":"Production"} authorization authenticated. No employee, payroll, or tax record was changed.`});
    }
    if(input.action==="mapping-workspace")return c.json(await mappingWorkspace(auth.config));
    if(input.action==="save-mapping"||input.action==="remove-mapping"){
      const request=input as typeof input&{profileId?:unknown;employeeUuid?:unknown;companyUuid?:unknown};
      const uuid=/^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
      if(typeof request.profileId!=="string"||!uuid.test(request.profileId))return c.json({error:"Choose an Orellis staff profile."},400);
      const workspace=await mappingWorkspace(auth.config);
      if(request.companyUuid!==workspace.company.uuid)return c.json({error:"Reload the Gusto company workspace before changing mappings."},409);
      if(input.action==="remove-mapping"){
        const removed=await auth.config.db.from("gusto_staff_mappings").delete().eq("profile_id",request.profileId).eq("company_uuid",workspace.company.uuid);
        if(removed.error)throw new Error("The employee mapping could not be removed.");
        return c.json({...workspace,mappings:workspace.mappings.filter((mapping:any)=>mapping.profile_id!==request.profileId),message:"Employee mapping removed."});
      }
      if(typeof request.employeeUuid!=="string"||!uuid.test(request.employeeUuid)||!workspace.employees.some((employee:any)=>employee.uuid===request.employeeUuid))
        return c.json({error:"Choose an employee from the authorized Gusto company."},400);
      if(!workspace.staff.some((profile:any)=>profile.id===request.profileId))return c.json({error:"Choose an active Orellis company staff profile."},400);
      const conflict=workspace.mappings.find((mapping:any)=>mapping.employee_uuid===request.employeeUuid&&mapping.profile_id!==request.profileId);
      if(conflict)return c.json({error:"That Gusto employee is already mapped to another Orellis profile."},409);
      const saved=await auth.config.db.from("gusto_staff_mappings").upsert({
        profile_id:request.profileId,company_uuid:workspace.company.uuid,employee_uuid:request.employeeUuid,mapped_by:auth.user.id,updated_at:new Date().toISOString(),
      },{onConflict:"profile_id"});
      if(saved.error)throw new Error("The employee mapping could not be saved. Confirm the mapping migration is applied.");
      return c.json({...await mappingWorkspace(auth.config),message:"Employee mapping saved. No payroll was submitted."});
    }
    if(input.action==="disconnect"){
      const cleared=await auth.config.db.from("gusto_staff_mappings").delete().neq("profile_id","00000000-0000-0000-0000-000000000000");
      if(cleared.error&&!["42P01","PGRST205"].includes(cleared.error.code||""))return c.json({error:"Employee mappings could not be cleared, so Gusto was not disconnected."},409);
      const removed=await auth.config.db.from("gusto_connections").delete().eq("id",true);
      if(removed.error)return c.json({error:"The Gusto connection could not be removed."},409);
      return c.json({connected:false,message:"The local Gusto connection was removed. Revoke Orellis in Gusto as well if immediate provider-side revocation is required."});
    }
    if(input.action!=="connect"||!["sandbox","production"].includes(input.environment||""))return c.json({error:"Choose a supported Gusto environment."},400);
    const existing=await auth.config.db.from("gusto_connections").select("id").eq("id",true).maybeSingle();
    if(existing.error)return c.json({error:"Apply the Gusto connection migration before connecting."},503);
    if(existing.data)return c.json({error:"Disconnect the existing Gusto connection before authorizing another company."},409);
    const environment=input.environment as "sandbox"|"production";
    const credentials=await oauthCredentials(auth.config,environment);
    const redirectUri=callbackUri(auth.config.site.origin+"/",auth.config.site);
    const state=encode(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    const stored=await auth.config.db.from("gusto_oauth_states").insert({state_hash:await digest(state),actor_auth_id:auth.user.id,environment,expires_at:new Date(Date.now()+10*60*1000).toISOString()});
    if(stored.error)return c.json({error:"The one-time Gusto authorization could not be reserved."},409);
    const authorize=new URL(`${base(environment)}/oauth/authorize`);
    authorize.search=new URLSearchParams({client_id:credentials.clientId,redirect_uri:redirectUri,response_type:"code",state}).toString();
    return c.json({url:authorize.toString(),environment,redirectUri});
  }catch(error){return c.json({error:error instanceof Error?error.message:"Gusto connection is unavailable."},503);}
});
