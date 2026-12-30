import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { deliverQueuedEmail, retryInquiryStaffAlerts } from "./resend-email.ts";

export const notificationScheduler=new Hono();
const options={auth:{persistSession:false,autoRefreshToken:false}};
function sameSecret(left:string,right:string){
 if(!left||left.length!==right.length)return false;
 let result=0;for(let index=0;index<left.length;index++)result|=left.charCodeAt(index)^right.charCodeAt(index);
 return result===0;
}

notificationScheduler.post("/notifications/run",async c=>{
 c.header("Cache-Control","no-store");
 const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"";
 if(service.length<32||!sameSecret(bearer,service))return c.json({error:"Service authorization required."},401);
 const url=Deno.env.get("SUPABASE_URL");if(!url)return c.json({error:"Scheduler database configuration is incomplete."},503);
 const db=createClient(url,service,options);
 const started=await db.rpc("orellis_begin_automation_run",{component_name:"NOTIFICATION_EMAIL_SCHEDULER"});
 if(started.error)return c.json({error:"Automation health tracking is unavailable."},503);
 const runId=String(started.data);
 try{
  const autoClosed=await db.rpc("orellis_auto_clockout_overdue_visits");
  if(autoClosed.error)throw new Error("Overdue visit enforcement is unavailable.");
  const inquiryAlerts=await retryInquiryStaffAlerts(db).catch(()=>({checked:0,accepted:0,unavailable:true}));
  const shiftStarts=await db.rpc("orellis_generate_shift_start_notifications");
  if(shiftStarts.error)throw new Error("Shift-start notification generation is unavailable.");
  const scheduled=await db.rpc("orellis_run_notification_scheduler");
  if(scheduled.error)throw new Error("Notification scheduler database contract is unavailable.");
  const due=await db.rpc("orellis_email_due_batch",{maximum:100});
  if(due.error)throw new Error("Email retry queue is unavailable.");
  const emailIds=[...new Set((Array.isArray(due.data)?due.data:[]).map(String))].slice(0,100);
  let emailSent=0,failed=0,deferred=0;
  for(const id of emailIds)try{const result=await deliverQueuedEmail(db,id);result.sent?emailSent++:deferred++;}catch{failed++;}
  const detail={autoClosed:Number(autoClosed.data)||0,shiftStarts:Number(shiftStarts.data)||0,emailQueued:emailIds.length,emailSent,deferred,failed,inquiryAlerts};
  const finished=await db.rpc("orellis_finish_automation_run",{run_id:runId,run_status:failed?"FAILED":"SUCCEEDED",run_detail:detail});
  if(finished.error)return c.json({error:"Automation completed, but its health record was not finalized.",...detail},500);
  return c.json({generated:true,...detail,smsDeferred:true});
 }catch(error){
  const message=error instanceof Error?error.message:"Notification email automation failed.";
  await db.rpc("orellis_finish_automation_run",{run_id:runId,run_status:"FAILED",run_detail:{error:message}});
  return c.json({error:message},503);
 }
});
