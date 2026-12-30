import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { inquirySubject, parsePublicInquiry, safeHeader } from "./email-rules.ts";
import { resendEventTypes, validResendSignature } from "./resend-webhook.ts";

export const resendEmail=new Hono();
const encoder=new TextEncoder();
function configuration(){
 const apiKey=Deno.env.get("RESEND_API_KEY")||"",sender="admin@orellis.org";
 if(apiKey.length<16)throw new Error("Resend email configuration is incomplete.");
 return {apiKey,sender};
}
const emailPattern=/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i;
export async function sendResendMail(input:{to:string;subject:string;text:string;messageId:string;replyTo?:string}){
 if(!emailPattern.test(input.to)||input.to.length>254||input.subject.length<3||input.subject.length>150||input.text.length<10||input.text.length>10000
  ||!/^<[A-Za-z0-9._@-]+>$/.test(input.messageId)||input.replyTo&&(!emailPattern.test(input.replyTo)||input.replyTo.length>254))throw new Error("Invalid outbound email.");
 const config=configuration(),response=await fetch("https://api.resend.com/emails",{
  method:"POST",headers:{Authorization:`Bearer ${config.apiKey}`,"Content-Type":"application/json","Idempotency-Key":input.messageId.slice(1,-1)},
  body:JSON.stringify({from:`Orellis Care Partners <${config.sender}>`,to:[input.to],subject:input.subject,text:input.text,...(input.replyTo?{reply_to:safeHeader(input.replyTo)}:{})}),
  signal:AbortSignal.timeout(15000),
 });
 const body=await response.json().catch(()=>({}));
 if(!response.ok||typeof body.id!=="string")throw new Error(`Resend rejected the email (${response.status}).`);
 return {providerId:body.id as string};
}
export async function deliverQueuedEmail(db:any,messageId:string){
 const reserved=await db.rpc("orellis_email_reserve_send",{target:messageId});
 if(reserved.error)throw new Error(reserved.error.message);
 if(reserved.data?.ready!==true)return {sent:false,reason:reserved.data?.reason||"not ready"};
 try{
  const sent=await sendResendMail({to:reserved.data.email,subject:reserved.data.subject,text:reserved.data.body,messageId:`<${reserved.data.idempotency_key}@orellis-notifications>`});
  const finished=await db.rpc("orellis_email_finish_send",{target:messageId,new_status:"SUBMITTED",error:null,provider_message_id:sent.providerId});
  if(finished.error)throw new Error("Resend accepted the email, but local status was not finalized.");
  return {sent:true};
 }catch(error){
  await db.rpc("orellis_email_finish_send",{target:messageId,new_status:"FAILED",error:error instanceof Error?error.message.slice(0,200):"RESEND_FAILED"});
  throw error;
 }
}
async function sendInquiry(input:NonNullable<ReturnType<typeof parsePublicInquiry>>){
 const config=configuration();
 return await sendResendMail({
  to:config.sender,replyTo:input.email,subject:inquirySubject(input.kind),messageId:`<${input.requestId}@orellis-website>`,
  text:["New Orellis public website inquiry","",`Name: ${input.name}`,`Reply email: ${input.email}`,`Inquiry type: ${input.kind}`,`Reference: ${input.requestId}`,"","Message:",input.message,"","The visitor attested that this general inquiry contains no diagnoses, medical records, or other sensitive health information."].join("\n"),
 });
}
async function fingerprint(c:{req:{header:(name:string)=>string|undefined}}){
 const address=c.req.header("cf-connecting-ip")||c.req.header("x-forwarded-for")?.split(",")[0].trim()||"unknown";
 const agent=(c.req.header("user-agent")||"unknown").slice(0,300),day=new Date().toISOString().slice(0,10);
 const digest=await crypto.subtle.digest("SHA-256",encoder.encode(`${day}|${address}|${agent}`));
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

function logInquiryStorageFailure(operation:"rate_check"|"lookup"|"insert",reference:string,error:{code?:string}){
 const code=typeof error.code==="string"&&/^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(error.code)?error.code:"UNKNOWN";
 console.error("Website inquiry storage failed",{operation,reference,code});
}

resendEmail.post("/email/contact",async c=>{
 c.header("Cache-Control","no-store");
 try{
  const trusted=Deno.env.get("ORELLIS_APP_URL")||"",origin=c.req.header("Origin")||"";
  let allowed:URL;try{allowed=new URL(trusted);if(allowed.protocol!=="https:")throw new Error();}catch{return c.json({error:"Trusted website origin is not configured."},503);}
  if(origin!==allowed.origin)return c.json({error:"This inquiry must be submitted from the Orellis website."},403);
  const raw=await c.req.text();if(encoder.encode(raw).length>4096)return c.json({error:"Inquiry is too large."},413);
  let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return c.json({error:"Invalid inquiry."},400);}
  const input=parsePublicInquiry(parsed);if(!input)return c.json({error:"Complete every field and keep the message between 20 and 1,500 characters."},400);
  if(input.website)return c.json({message:"Your inquiry was accepted for review.",reference:input.requestId});
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return c.json({error:"Inquiry storage is not configured."},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),requestFingerprint=await fingerprint(c);
  const since=new Date(Date.now()-60*60*1000).toISOString();
  const recent=await db.from("orellis_website_inquiries").select("id",{count:"exact",head:true}).eq("request_fingerprint",requestFingerprint).gte("created_at",since);
  if(recent.error){
   logInquiryStorageFailure("rate_check",input.requestId,recent.error);
   return c.json({error:"Inquiry protection is unavailable. Please use the published phone or email.",reference:input.requestId},503);
  }
  if((recent.count||0)>=3)return c.json({error:"Too many recent inquiries. Please wait before trying again or use the published contact information."},429);
  const existing=await db.from("orellis_website_inquiries").select("id,status").eq("request_id",input.requestId).maybeSingle();
  if(existing.error){
   logInquiryStorageFailure("lookup",input.requestId,existing.error);
   return c.json({error:"We could not check whether your inquiry was already saved. No email was attempted this time. Please use the published phone or email.",reference:input.requestId},503);
  }
  if(existing.data?.status==="SUBMITTED")return c.json({message:"Your inquiry was already accepted by the email provider.",reference:input.requestId});
  if(!existing.data){
   const stored=await db.from("orellis_website_inquiries").insert({request_id:input.requestId,name:input.name,email:input.email,inquiry_kind:input.kind,message:input.message,request_fingerprint:requestFingerprint});
   if(stored.error){
    logInquiryStorageFailure("insert",input.requestId,stored.error);
    return c.json({error:"Your inquiry could not be saved. No email was attempted.",reference:input.requestId},503);
   }
  }
  try{
   const sent=await sendInquiry(input);
   const updated=await db.from("orellis_website_inquiries").update({status:"SUBMITTED",provider_id:sent.providerId,submitted_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:null}).eq("request_id",input.requestId);
   if(updated.error)return c.json({error:"The email provider accepted the inquiry, but local status was not finalized. Contact Orellis and provide the reference before retrying.",reference:input.requestId},500);
   return c.json({message:"Your inquiry was accepted by the email provider. Delivery and response time are not guaranteed.",reference:input.requestId});
  }catch(error){
   await db.from("orellis_website_inquiries").update({status:"FAILED",updated_at:new Date().toISOString(),last_error:error instanceof Error?error.message.slice(0,200):"RESEND_FAILED"}).eq("request_id",input.requestId);
   return c.json({error:"The inquiry was saved, but the email provider did not accept it. Use the published phone or email and provide the reference.",reference:input.requestId},503);
  }
 }catch{return c.json({error:"The inquiry service is temporarily unavailable. Use the published phone or email."},503);}
});

async function administrator(bearer:string){
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!service)throw new Error("Supabase server configuration is incomplete.");
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const caller=createClient(url,anon,{...options,global:{headers:{Authorization:`Bearer ${bearer}`}}});
 const identity=await caller.auth.getUser(bearer);
 if(identity.error||!identity.data.user)return {error:"A valid signed-in session is required.",status:401 as const};
 const allowed=await caller.rpc("orellis_has_admin_permission",{requested_capability:"communications.manage"});
 if(allowed.error||allowed.data!==true)return {error:"Communications Administrator authorization is required.",status:403 as const};
 let claims:{aal?:string;amr?:{method:string;timestamp:number}[]};
 try{const part=bearer.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));}catch{return {error:"Invalid session claims.",status:401 as const};}
 const verified=Math.max(0,...(claims.amr||[]).filter(item=>["totp","mfa/phone"].includes(item.method)).map(item=>item.timestamp));
 if(claims.aal!=="aal2"||Date.now()/1000-verified>900)return {error:"Verify your administrator authenticator within the last 15 minutes before sending email.",status:403 as const};
 return {db:createClient(url,service,options)};
}
resendEmail.post("/email/send-approved",async c=>{
 c.header("Cache-Control","no-store");let messageId="";
 try{
  const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"",auth=await administrator(bearer);
  if("error" in auth)return c.json({error:auth.error},auth.status);
  const raw=await c.req.text();if(encoder.encode(raw).length>1024)return c.json({error:"Request too large."},413);
  const input=JSON.parse(raw);messageId=String(input.messageId||"");
  if(!/^[0-9a-f-]{36}$/i.test(messageId))return c.json({error:"Choose a queued email."},400);
  try{
   const result=await deliverQueuedEmail(auth.db,messageId);
   if(!result.sent)return c.json({message:`Email not sent: ${result.reason}.`});
   return c.json({message:"Approved email accepted by Resend. Inbox delivery is not yet confirmed."});
  }catch(error){
   return c.json({error:"Resend did not accept the approved email."},503);
  }
 }catch(error){return c.json({error:error instanceof Error?error.message:"Approved email could not be sent."},400);}
});

resendEmail.post("/email/resend-webhook",async c=>{
 c.header("Cache-Control","no-store");
 const secret=Deno.env.get("RESEND_WEBHOOK_SECRET")||"",id=c.req.header("svix-id")||"",timestamp=c.req.header("svix-timestamp")||"",signature=c.req.header("svix-signature")||"";
 const raw=await c.req.text();if(encoder.encode(raw).length>65536)return c.json({error:"Webhook payload too large."},413);
 if(!await validResendSignature(raw,id,timestamp,signature,secret))return c.json({error:"Invalid webhook signature."},401);
 let event:{type?:unknown;created_at?:unknown;data?:{email_id?:unknown}};
 try{event=JSON.parse(raw);}catch{return c.json({error:"Invalid webhook payload."},400);}
 if(typeof event.type!=="string"||!resendEventTypes.has(event.type)||typeof event.data?.email_id!=="string"||!/^[A-Za-z0-9_-]{6,200}$/.test(event.data.email_id))return c.json({error:"Unsupported webhook event."},400);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return c.json({error:"Webhook storage is unavailable."},503);
 const digest=await crypto.subtle.digest("SHA-256",encoder.encode(raw)),payloadHash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
 const occurred=typeof event.created_at==="string"&&!Number.isNaN(Date.parse(event.created_at))?new Date(event.created_at).toISOString():new Date(Number(timestamp)*1000).toISOString();
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const stored=await db.rpc("orellis_process_resend_event",{webhook_id:id,event_name:event.type,provider_message_id:event.data.email_id,occurred,payload_hash:payloadHash});
 if(stored.error)return c.json({error:"Webhook event was not stored; retry delivery."},500);
 return c.json({received:true,duplicate:stored.data?.duplicate===true});
});
