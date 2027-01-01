import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { inquirySubject, parseInquiryReply, parsePublicInquiry, safeHeader, signedInquiryReply, type InquiryKind } from "./email-rules.ts";
import { resendEventTypes, validResendSignature } from "./resend-webhook.ts";
import { storedProviderKey } from "./provider-credentials.ts";

export const resendEmail=new Hono();
const encoder=new TextEncoder();
async function configuration(){
 const apiKey=Deno.env.get("RESEND_API_KEY")||await storedProviderKey("resend"),sender="admin@orellis.org";
 if(apiKey.length<16)throw new Error("Resend email configuration is incomplete.");
 return {apiKey,sender};
}
const emailPattern=/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}$/i;
export async function sendResendMail(input:{to:string;subject:string;text:string;html?:string;messageId:string;replyTo?:string}){
 if(!emailPattern.test(input.to)||input.to.length>254||input.subject.length<3||input.subject.length>150||input.text.length<10||input.text.length>10000
  ||!/^<[A-Za-z0-9._@-]+>$/.test(input.messageId)||input.replyTo&&(!emailPattern.test(input.replyTo)||input.replyTo.length>254))throw new Error("Invalid outbound email.");
 const config=await configuration(),response=await fetch("https://api.resend.com/emails",{
  method:"POST",headers:{Authorization:`Bearer ${config.apiKey}`,"Content-Type":"application/json","Idempotency-Key":input.messageId.slice(1,-1)},
  body:JSON.stringify({from:`Orellis Care Partners <${config.sender}>`,to:[input.to],subject:input.subject,text:input.text,...(input.html?{html:input.html}:{}),...(input.replyTo?{reply_to:safeHeader(input.replyTo)}:{})}),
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
function staffAlert(category:InquiryKind,origin:string){
 return {subject:inquirySubject(category),text:`A new website enquiry was saved in the Orellis admin inbox.\n\nCategory: ${category.replaceAll("_"," ")}\nSign in to review it: ${new URL("/admin?view=messages",origin).href}\n\nNo visitor details are included in this email.`};
}
async function deliverInquiryEmail(db:any,inquiryId:string,dispatchId:string,staffOrigin:string,
 reply?:{actor:string;message:string}){
 const reserved=await db.rpc("orellis_reserve_inquiry_email",{target:inquiryId,dispatch:dispatchId,email_kind:reply?"REPLY":"ALERT",
  sender_user:reply?.actor??null,reply_body:reply?.message??null});
 if(reserved.error||!reserved.data)throw new Error("Email reservation unavailable");
 const work=reserved.data;
 if(work.state!=="READY")return String(work.state);
 const record=async (status:"ACCEPTED"|"FAILED",providerId:string|null)=>{
  const result=await db.from("orellis_inquiry_outbound_email")
   .update({status,provider_id:providerId,updated_at:new Date().toISOString()})
   .eq("id",dispatchId).eq("status","PENDING").eq("attempts",work.attempt).select("id").single();
  if(result.error)throw new Error("Email result could not be recorded");
 };
 let sent:{providerId:string};
 try{
  const mail=reply?{to:work.recipient,subject:"Re: Your Orellis enquiry",...signedInquiryReply(work.body),replyTo:"admin@orellis.org"}
   :{to:"admin@orellis.org",...staffAlert(work.category,staffOrigin)};
  sent=await sendResendMail({...mail,messageId:`<${dispatchId}@orellis-inquiries>`});
 }catch{
  await record("FAILED",null);
  return "FAILED";
 }
 await record("ACCEPTED",sent.providerId);
 return "ACCEPTED";
}
export async function retryInquiryStaffAlerts(db:any){
 const origin=new URL(Deno.env.get("ORELLIS_APP_URL")||"");
 if(origin.protocol!=="https:")throw new Error("Trusted website origin is not configured");
 const now=Date.now();
 const due=await db.from("orellis_inquiry_outbound_email").select("id,inquiry_id")
  .eq("kind","ALERT").in("status",["FAILED","PENDING"]).lt("attempts",5)
  .gte("created_at",new Date(now-23*60*60000).toISOString()).lt("updated_at",new Date(now-5*60000).toISOString())
  .order("updated_at").limit(3);
 if(due.error)throw new Error("Enquiry alert retry queue unavailable");
 let accepted=0;
 for(const row of due.data||[]){
  try{if(await deliverInquiryEmail(db,row.inquiry_id,row.id,origin.origin)==="ACCEPTED")accepted++;}
  catch{console.error("Enquiry staff alert retry unavailable",{dispatchId:row.id});}
 }
 return {checked:due.data?.length||0,accepted};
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

// Both paths save first. Only a newly inserted enquiry can trigger a staff alert.
resendEmail.on("POST",["/inquiries","/email/contact"],async c=>{
 c.header("Cache-Control","no-store");
 try{
  const trusted=Deno.env.get("ORELLIS_APP_URL")||"",origin=c.req.header("Origin")||"";
  let allowed:URL;try{allowed=new URL(trusted);if(allowed.protocol!=="https:")throw new Error();}catch{return c.json({error:"Trusted website origin is not configured."},503);}
  if(origin!==allowed.origin)return c.json({error:"This inquiry must be submitted from the Orellis website."},403);
  const raw=await c.req.text();if(encoder.encode(raw).length>4096)return c.json({error:"Inquiry is too large."},413);
  let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return c.json({error:"Invalid inquiry."},400);}
  const input=parsePublicInquiry(parsed);if(!input)return c.json({error:"Complete every field and keep the message between 20 and 1,500 characters."},400);
  const confirmation={message:"Thank you. Your enquiry was received for review by Orellis.",reference:input.requestId};
  if(input.website)return c.json(confirmation);
  const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key)return c.json({error:"Inquiry storage is not configured."},503);
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),requestFingerprint=await fingerprint(c);
  const existing=await db.from("orellis_website_inquiries").select("id").eq("request_id",input.requestId).maybeSingle();
  if(existing.error){
   logInquiryStorageFailure("lookup",input.requestId,existing.error);
   return c.json({error:"We could not check whether your inquiry was already saved. Please use the published phone or email.",reference:input.requestId},503);
  }
  if(existing.data)return c.json(confirmation);
  const since=new Date(Date.now()-60*60*1000).toISOString();
  const recent=await db.from("orellis_website_inquiries").select("id",{count:"exact",head:true}).eq("request_fingerprint",requestFingerprint).gte("created_at",since);
  if(recent.error){
   logInquiryStorageFailure("rate_check",input.requestId,recent.error);
   return c.json({error:"Inquiry protection is unavailable. Please use the published phone or email.",reference:input.requestId},503);
  }
  if((recent.count||0)>=3)return c.json({error:"Too many recent inquiries. Please wait before trying again or use the published contact information."},429);
  const stored=await db.from("orellis_website_inquiries").upsert({request_id:input.requestId,name:input.name,email:input.email,inquiry_kind:input.kind,message:input.message,request_fingerprint:requestFingerprint,source_pathway:input.pathway||"general"},{onConflict:"request_id",ignoreDuplicates:true}).select("id").maybeSingle();
  if(stored.error){
   logInquiryStorageFailure("insert",input.requestId,stored.error);
   return c.json({error:"Your inquiry could not be saved.",reference:input.requestId},503);
  }
  if(stored.data){
   const id=stored.data.id;
   const alert=deliverInquiryEmail(db,id,id,allowed.origin).then(state=>{
    if(state!=="ACCEPTED")console.error("Enquiry staff alert not confirmed",{reference:input.requestId,state});
   }).catch(()=>{console.error("Enquiry staff alert unavailable",{reference:input.requestId});});
   const runtime=(globalThis as typeof globalThis & {EdgeRuntime?:{waitUntil:(task:Promise<void>)=>void}}).EdgeRuntime;
   if(runtime?.waitUntil)runtime.waitUntil(alert);
   else await alert;
  }
  return c.json(confirmation);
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
 return {db:createClient(url,service,options),userId:identity.data.user.id};
}
resendEmail.post("/inquiries/reply",async c=>{
 c.header("Cache-Control","no-store");
 try{
  const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"",auth=await administrator(bearer);
  if("error" in auth)return c.json({error:auth.error},auth.status);
  const raw=await c.req.text();if(encoder.encode(raw).length>14000)return c.json({error:"Reply is too large."},413);
  let parsed:unknown;try{parsed=JSON.parse(raw);}catch{return c.json({error:"Invalid reply."},400);}
  const input=parseInquiryReply(parsed);if(!input)return c.json({error:"Enter a reply between 20 and 2,000 characters."},400);
  const state=await deliverInquiryEmail(auth.db,input.inquiryId,input.replyId,"",{actor:auth.userId,message:input.message});
  if(state==="ACCEPTED")return c.json({accepted:true});
  if(state==="NOT_FOUND")return c.json({error:"Enquiry not found."},404);
  if(state==="CONFLICT"||state==="EXPIRED")return c.json({error:"This attempt can’t be retried. Check Resend before sending a new reply."},409);
  if(state==="PENDING")return c.json({error:"This send is still being checked. Wait a minute and retry the same reply."},409);
  return c.json({error:"Resend acceptance couldn’t be confirmed. Retry the same reply or check Resend before starting another."},503);
 }catch{return c.json({error:"The reply service couldn’t confirm this send. Retry the same reply or check Resend."},503);}
});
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
