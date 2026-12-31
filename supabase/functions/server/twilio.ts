import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { e164, testMessage, twilioError, twilioSid } from "./twilio-rules.ts";
import { keyword, publicWebhookUrl, twiml, validTwilioSignature } from "./twilio-webhook.ts";

export const twilio = new Hono();
const options={auth:{persistSession:false,autoRefreshToken:false}};
function configuration(){
 const account=Deno.env.get("TWILIO_ACCOUNT_SID")||"",key=Deno.env.get("TWILIO_API_KEY_SID")||"";
 const secret=Deno.env.get("TWILIO_API_KEY_SECRET")||"",service=Deno.env.get("TWILIO_MESSAGING_SERVICE_SID")||"";
 if(!twilioSid.account.test(account)||!twilioSid.key.test(key)||secret.length<16||!twilioSid.service.test(service))
  throw new Error("Twilio server configuration is incomplete. Configure the Account SID, matching API Key SID and Secret, and Messaging Service SID, then redeploy the Edge Function.");
 return {account,key,secret,service,authorization:`Basic ${btoa(`${key}:${secret}`)}`};
}
async function administrator(bearer:string){
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)throw new Error("Supabase server configuration is incomplete.");
 const caller=createClient(url,anon,{...options,global:{headers:{Authorization:`Bearer ${bearer}`}}});
 const identity=await caller.auth.getUser(bearer);
 if(identity.error||!identity.data.user)return {error:"A valid signed-in session is required.",status:401 as const};
 const allowed=await caller.rpc("orellis_is_admin");
 if(allowed.error||allowed.data!==true)return {error:"Active administrator authorization is required.",status:403 as const};
 let claims:{aal?:string;amr?:{method:string;timestamp:number}[]};
 try{const part=bearer.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));}catch{return {error:"Invalid session claims.",status:401 as const};}
 const verified=Math.max(0,...(claims.amr||[]).filter(item=>["totp","mfa/phone"].includes(item.method)).map(item=>item.timestamp));
 if(claims.aal!=="aal2"||Date.now()/1000-verified>900)return {error:"Verify your administrator authenticator within the last 15 minutes before testing Twilio.",status:403 as const};
 return {user:identity.data.user,db:createClient(url,service,options)};
}
async function responseJson(response:Response){
 try{return await response.json();}catch{return {};}
}
function webhookConfiguration(){
 const base=Deno.env.get("SUPABASE_URL")||"",token=Deno.env.get("TWILIO_AUTH_TOKEN")||"";
 if(!/^https:\/\/[^/]+$/.test(base)||token.length<16)throw new Error("Twilio webhook verification is not configured.");
 return {base,token};
}
export async function deliverQueuedSms(db:any,messageId:string){
 const reserved=await db.rpc("orellis_sms_reserve_send",{target:messageId});
 if(reserved.error)throw new Error(reserved.error.message);
 if(reserved.data?.ready!==true)return {sent:false,reason:reserved.data?.reason||"not ready"};
 const config=configuration(),parameters=new URLSearchParams({To:reserved.data.phone,MessagingServiceSid:config.service,Body:reserved.data.body,
  StatusCallback:publicWebhookUrl(webhookConfiguration().base,"status")});
 const sent=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.account}/Messages.json`,{method:"POST",headers:{Authorization:config.authorization,
  "Content-Type":"application/x-www-form-urlencoded","Idempotency-Key":reserved.data.idempotency_key},body:parameters,signal:AbortSignal.timeout(15000)});
 const body=await responseJson(sent);
 if(!sent.ok){await db.rpc("orellis_sms_finish_send",{target:messageId,sid:null,new_status:"FAILED",error:String(body.code||"TWILIO_REJECTED")});throw new Error(twilioError(body.code));}
 const finished=await db.rpc("orellis_sms_finish_send",{target:messageId,sid:body.sid,new_status:"SUBMITTED",error:null});
 if(finished.error)throw new Error("Twilio accepted the message, but local status was not finalized.");
 return {sent:true,messageSid:body.sid,status:body.status};
}

twilio.post("/twilio",async c=>{
 c.header("Cache-Control","no-store");
 try{
  const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"";
  const auth=await administrator(bearer);
  if("error" in auth)return c.json({error:auth.error},auth.status);
  const raw=await c.req.text();if(new TextEncoder().encode(raw).length>2048)return c.json({error:"Request too large."},413);
  let input:{action?:string;phone?:unknown;messageSid?:unknown;trialRecipientVerified?:unknown};
  try{input=JSON.parse(raw);if(!input||typeof input!=="object"||Array.isArray(input))throw new Error();}catch{return c.json({error:"Invalid request."},400);}
  const config=configuration();
  if(input.action==="check"){
   const serviceResponse=await fetch(`https://messaging.twilio.com/v1/Services/${config.service}`,{headers:{Authorization:config.authorization},signal:AbortSignal.timeout(15000)});
   const serviceBody=await responseJson(serviceResponse);
   if(!serviceResponse.ok)return c.json({error:twilioError(serviceBody.code),twilioCode:Number(serviceBody.code)||undefined},400);
   if(serviceBody.sid!==config.service)return c.json({error:"Twilio returned a different Messaging Service than the configured Service SID."},409);
   if(typeof serviceBody.account_sid==="string"&&serviceBody.account_sid!==config.account)return c.json({error:"The authenticated Messaging Service belongs to a different Twilio account or subaccount."},409);
   return c.json({message:"Twilio authenticated the API key and Messaging Service.",serviceName:String(serviceBody.friendly_name||"Configured Messaging Service"),trialGuidance:"A trial account can send only to recipient numbers verified in Twilio. The fixed test message verifies send permission for the configured Account SID; this connection check does not send an SMS."});
  }
  if(input.action==="status"){
   if(typeof input.messageSid!=="string"||!twilioSid.message.test(input.messageSid))return c.json({error:"A valid Twilio message SID is required."},400);
   const status=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.account}/Messages/${input.messageSid}.json`,{headers:{Authorization:config.authorization},signal:AbortSignal.timeout(15000)});
   const body=await responseJson(status);
   if(!status.ok)return c.json({error:twilioError(body.code),twilioCode:Number(body.code)||undefined},400);
   return c.json({messageSid:body.sid,status:body.status,errorCode:body.error_code||null,detail:["delivered","read"].includes(body.status)?"Twilio reports delivery.":"Twilio has not reported delivery. Review the message log before relying on this channel."});
  }
  const phone=e164(input.phone);
  if(input.action!=="send-test"||!phone||input.trialRecipientVerified!==true)return c.json({error:"Use a verified trial recipient in full E.164 format and confirm permission before sending."},400);
  const actor=await auth.db.from("profiles").select("id").eq("auth_user_id",auth.user.id).eq("role","admin").single();
  if(actor.error||!actor.data)return c.json({error:"Administrator profile is unavailable for the outbound-message audit."},409);
  const audit=await auth.db.from("admin_audit").insert({actor_auth_id:auth.user.id,target_profile_id:actor.data.id,action:"TWILIO_TEST_SMS_APPROVED",before_state:{destination_last4:phone.slice(-4)},after_state:{purpose:"fixed_non_clinical_connection_test"}});
  if(audit.error)return c.json({error:"The outbound-message audit could not be recorded, so no SMS was submitted."},409);
  const parameters=new URLSearchParams({To:phone,MessagingServiceSid:config.service,Body:testMessage});
  parameters.set("StatusCallback",publicWebhookUrl(webhookConfiguration().base,"status"));
  const sent=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.account}/Messages.json`,{method:"POST",headers:{Authorization:config.authorization,"Content-Type":"application/x-www-form-urlencoded"},body:parameters,signal:AbortSignal.timeout(15000)});
  const body=await responseJson(sent);
  if(!sent.ok)return c.json({error:twilioError(body.code),twilioCode:Number(body.code)||undefined},400);
  return c.json({message:"Test SMS accepted by Twilio. Acceptance is not delivery confirmation.",messageSid:body.sid,status:body.status,trialGuidance:"Trial messages include Twilio branding and can be sent only to verified trial recipients."});
 }catch(error){
  return c.json({error:error instanceof Error?error.message:"Twilio diagnostic failed."},503);
 }
});

twilio.post("/twilio/send-approved",async c=>{
 c.header("Cache-Control","no-store");let messageId="";
 try{
  const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"",auth=await administrator(bearer);
  if("error" in auth)return c.json({error:auth.error},auth.status);
  const input=await c.req.json().catch(()=>null);
  messageId=input&&typeof input==="object"&&"messageId" in input&&typeof input.messageId==="string"?input.messageId:"";
  if(!/^[0-9a-f-]{36}$/i.test(messageId))return c.json({error:"Choose a queued message."},400);
  const result=await deliverQueuedSms(auth.db,messageId);
  if(!result.sent)return c.json({message:`Message not sent: ${result.reason}.`});
  return c.json({message:"Approved message accepted by Twilio. Delivery is pending.",messageSid:result.messageSid,status:result.status});
 }catch(error){return c.json({error:error instanceof Error?error.message:"Approved message could not be sent."},400);}
});

twilio.post("/twilio/inbound",async c=>{
 try{
  const config=webhookConfiguration(),raw=await c.req.text(),parameters=new URLSearchParams(raw);
  if(!await validTwilioSignature(publicWebhookUrl(config.base,"inbound"),parameters,c.req.header("X-Twilio-Signature")||"",config.token))
   return c.text("Invalid signature",403);
  const from=e164(parameters.get("From")),sid=parameters.get("MessageSid")||"",action=keyword(parameters.get("OptOutType")||parameters.get("Body"));
  if(!from||!twilioSid.message.test(sid))return c.text("Invalid webhook",400);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,options);
  const event=await db.from("orellis_sms_events").upsert({provider_sid:sid,event_type:`INBOUND_${action}`,sanitized_payload:{action}},{onConflict:"provider_sid,event_type",ignoreDuplicates:true});
  if(event.error)throw new Error("Inbound event could not be recorded.");
  if(action==="STOP"){
   const suppression=await db.from("orellis_sms_suppressions").upsert({phone_e164:from,reason:"STOP",source:"TWILIO_INBOUND"},{onConflict:"phone_e164"});
   if(suppression.error)throw new Error("STOP suppression could not be enforced.");
   const revoked=await db.from("orellis_sms_consents").update({status:"REVOKED",source:"TWILIO_STOP",evidence:"Inbound STOP keyword received by signed Twilio webhook.",revoked_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("phone_e164",from);
   if(revoked.error)throw new Error("Consent revocation could not be recorded.");
   return c.body(twiml("Orellis: You are unsubscribed. No more SMS will be sent. Reply START to resubscribe or contact Orellis support."),200,{"Content-Type":"application/xml"});
  }
  if(action==="START"){
   const existing=await db.from("orellis_sms_consents").select("id").eq("phone_e164",from).limit(1);
   if(existing.data?.length){
    const unsuppressed=await db.from("orellis_sms_suppressions").delete().eq("phone_e164",from).eq("reason","STOP");
    if(unsuppressed.error)throw new Error("START suppression update failed.");
    const restored=await db.from("orellis_sms_consents").update({status:"GRANTED",source:"TWILIO_START",evidence:"Inbound START keyword received by signed Twilio webhook.",consented_at:new Date().toISOString(),revoked_at:null,updated_at:new Date().toISOString()}).eq("phone_e164",from);
    if(restored.error)throw new Error("START consent update failed.");
    return c.body(twiml("Orellis: SMS messages are enabled again. Reply STOP to opt out, HELP for help."),200,{"Content-Type":"application/xml"});
   }
  }
  return c.body(twiml(action==="HELP"?"Orellis support: use the contact information in your secure account. Reply STOP to opt out. For emergencies, call 911.":"Orellis: This number is not monitored for care messages. Use your secure account or agency support. Reply HELP for help, STOP to opt out."),200,{"Content-Type":"application/xml"});
 }catch{return c.text("Webhook unavailable",503);}
});

twilio.post("/twilio/status",async c=>{
 try{
  const config=webhookConfiguration(),raw=await c.req.text(),parameters=new URLSearchParams(raw);
  if(!await validTwilioSignature(publicWebhookUrl(config.base,"status"),parameters,c.req.header("X-Twilio-Signature")||"",config.token))
   return c.text("Invalid signature",403);
  const sid=parameters.get("MessageSid")||"",status=String(parameters.get("MessageStatus")||"").toLowerCase();
  if(!twilioSid.message.test(sid)||!["queued","sending","sent","delivered","undelivered","failed","read"].includes(status))return c.text("Invalid webhook",400);
  const localStatus={queued:"SUBMITTED",sending:"SUBMITTED",sent:"SENT",delivered:"DELIVERED",undelivered:"UNDELIVERED",failed:"FAILED",read:"DELIVERED"}[status]!;
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,options),errorCode=parameters.get("ErrorCode")||null;
  const event=await db.from("orellis_sms_events").upsert({provider_sid:sid,event_type:`STATUS_${status.toUpperCase()}`,sanitized_payload:{status,error_code:errorCode}},{onConflict:"provider_sid,event_type",ignoreDuplicates:true});
  if(event.error)throw new Error("Delivery event could not be recorded.");
  const updated=await db.from("orellis_sms_messages").update({status:localStatus,error_code:errorCode,updated_at:new Date().toISOString()}).eq("provider_sid",sid);
  if(updated.error)throw new Error("Delivery status could not be applied.");
  return c.text("OK");
 }catch{return c.text("Webhook unavailable",503);}
});
