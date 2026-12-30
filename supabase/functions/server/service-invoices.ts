import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { lineDescription, paymentState, validateForSend } from "./service-invoice-rules.ts";

export const serviceInvoices = new Hono();
const options = { auth:{persistSession:false,autoRefreshToken:false} };
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function backend() { return createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,options); }
async function stripe(path:string,parameters?:URLSearchParams,key?:string) {
 const secret=Deno.env.get("STRIPE_SECRET_KEY")||"";
 if(!secret.startsWith("sk_test_"))throw new Error("Service invoicing requires a Stripe test-mode secret key.");
 const response=await fetch(`https://api.stripe.com/v1/${path}`,{method:parameters?"POST":"GET",
  headers:{Authorization:`Bearer ${secret}`,"Stripe-Version":"2024-06-20",...(parameters?{"Content-Type":"application/x-www-form-urlencoded"}:{}),...(key?{"Idempotency-Key":key}:{})},
  body:parameters,signal:AbortSignal.timeout(20000)});
 const result=await response.json();
 if(!response.ok)throw new Error("Stripe rejected the action. Review the Stripe test dashboard, payment methods, Tax configuration, and the saved draft before retrying.");
 return result;
}
async function audit(db:any,id:string,actor:string|null,action:string) {
 const result=await db.from("service_billing_audit").insert({invoice_id:id,actor,action});
 if(result.error)throw new Error("Billing audit could not be saved. Reconcile before retrying.");
}
async function save(db:any,id:string,token:string,values:Record<string,unknown>) {
 const result=await db.from("service_invoices").update(values).eq("id",id).eq("lease_token",token).select("id").single();
 if(result.error||!result.data)throw new Error("Invoice changed or the billing lease was lost. Refresh and reconcile.");
}
async function acquire(db:any,id:string,actor:string|null,action:string) {
 const token=crypto.randomUUID();
 const result=await db.rpc("orellis_service_invoice_lease",{target:id,token,actor_id:actor,operation:action});
 if(result.error||result.data!==true)throw new Error("Invoice is busy or unavailable. Wait, then refresh its status.");
 return token;
}
async function release(db:any,id:string,token:string) {
 await db.from("service_invoices").update({lease_token:null,lease_until:null}).eq("id",id).eq("lease_token",token);
}
async function synchronize(db:any,local:any,token:string,remote?:any) {
 const invoice=remote||await stripe(`invoices/${encodeURIComponent(local.stripe_invoice_id)}?expand[]=payment_intent`);
 if(invoice.livemode!==false||invoice.metadata?.orellis_service_invoice!==local.id||invoice.customer!==local.stripe_customer_id)
  throw new Error("Stripe invoice ownership mismatch. Reconcile manually.");
 const url=invoice.hosted_invoice_url;
 if(url){const parsed=new URL(url);if(parsed.protocol!=="https:"||parsed.hostname!=="invoice.stripe.com"||parsed.username||parsed.password||parsed.port)throw new Error("Unexpected invoice payment URL.");}
 await save(db,local.id,token,{
  stripe_status:invoice.status,stripe_total_cents:invoice.total,stripe_tax_cents:invoice.tax||0,
  amount_paid_cents:invoice.amount_paid,amount_remaining_cents:invoice.amount_remaining,
  payment_state:paymentState(invoice),hosted_invoice_url:url||null,invoice_number:invoice.number||null,
  due_at:invoice.due_date?new Date(invoice.due_date*1000).toISOString():null,synced_at:new Date().toISOString(),
 });
 return invoice;
}

serviceInvoices.post("/service-invoices",async c=>{
 let db:any,id="",token="";
 try{
  const bearer=c.req.header("Authorization")?.replace(/^Bearer\s+/i,"")||"";
  const caller=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!,{...options,global:{headers:{Authorization:`Bearer ${bearer}`}}});
  const user=await caller.auth.getUser(bearer);
  if(user.error||!user.data.user)return c.json({error:"Sign in as the Orellis administrator."},401);
  const allowed=await caller.rpc("orellis_has_admin_permission",{requested_capability:"finance.manage"});
  if(allowed.error||allowed.data!==true)return c.json({error:"Finance Administrator authorization required."},403);
  let claims:any;
  try{const part=bearer.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");claims=JSON.parse(atob(part.padEnd(Math.ceil(part.length/4)*4,"=")));}catch{return c.json({error:"Invalid session."},401);}
  const verified=Math.max(0,...(claims.amr||[]).filter((a:any)=>["totp","mfa/phone"].includes(a.method)).map((a:any)=>a.timestamp));
  if(claims.aal!=="aal2"||Date.now()/1000-verified>900)return c.json({error:"Verify your administrator authenticator within the last 15 minutes before a billing action."},403);
  const raw=await c.req.text();if(raw.length>4096)return c.json({error:"Request too large."},413);
  const input=JSON.parse(raw);
  if(!uuid.test(input.invoiceId||"")||!["prepare","send","sync"].includes(input.action))return c.json({error:"Choose an invoice and supported action."},400);
  id=input.invoiceId;db=backend();token=await acquire(db,id,user.data.user.id,input.action);
  const stored=await db.from("service_invoices").select("*").eq("id",id).single();
  if(stored.error)throw new Error("Invoice not found.");
  const local=stored.data;
  const linesResult=await db.from("service_invoice_lines").select("*").eq("invoice_id",id).order("id");
  if(linesResult.error||!linesResult.data?.length)throw new Error("Invoice lines are unavailable.");
  const lines=linesResult.data;
  if(input.action==="prepare"){
   if(!["preparing","stripe_draft"].includes(local.stage))throw new Error("Only a local or resumable draft can be prepared.");
   // Stripe retains idempotency keys for a limited period. Never blindly replay old partial work.
   if(Date.now()-Date.parse(local.stripe_started_at)>23*3600000)throw new Error("This partial preparation is older than 23 hours. Reconcile it in Stripe before proceeding; automatic replay is blocked.");
   if(!Deno.env.get("STRIPE_WEBHOOK_SECRET"))throw new Error("Configure the signed webhook before preparing invoices.");
   const heartbeat=async()=>save(db,id,token,{lease_until:new Date(Date.now()+600000).toISOString()});
   if(!local.stripe_customer_id){
    await heartbeat();
    const params=new URLSearchParams({name:local.payer_name,email:local.payer_email});
    for(const [key,value]of Object.entries(local.payer_address))params.set(`address[${key}]`,String(value));
    // Invoice-specific financial contact snapshot; never include clinical identifiers or notes.
    const customer=await stripe("customers",params,`ocp-service-${id}-customer`);
    local.stripe_customer_id=customer.id;await save(db,id,token,{stripe_customer_id:customer.id});
   }
   if(!local.stripe_invoice_id){
    await heartbeat();
    const params=new URLSearchParams({
     customer:local.stripe_customer_id,collection_method:"send_invoice",days_until_due:String(local.terms_days),
     auto_advance:"false",pending_invoice_items_behavior:"exclude",currency:"usd",
     "metadata[orellis_service_invoice]":id,
     "automatic_tax[enabled]":String(local.tax_mode==="automatic"),
     "payment_settings[payment_method_types][0]":"card",
     description:"Orellis Care Partners — approved service hours",
    });
    if(local.ach_enabled)params.set("payment_settings[payment_method_types][1]","us_bank_account");
    const invoice=await stripe("invoices",params,`ocp-service-${id}-invoice`);
    local.stripe_invoice_id=invoice.id;await save(db,id,token,{stripe_invoice_id:invoice.id});
   }
   const existing=await stripe(`invoices/${local.stripe_invoice_id}`);
   if(existing.status!=="draft")throw new Error("Stripe invoice is no longer a draft. Refresh and reconcile before continuing.");
   if(!local.stripe_product_id){
    const params=new URLSearchParams({name:local.target_kind==="facility"?"Staffing service hours":"Care service hours"});
    if(local.tax_mode==="automatic")params.set("tax_code",local.tax_code);
    await heartbeat();const product=await stripe("products",params,`ocp-service-${id}-product`);
    local.stripe_product_id=product.id;await save(db,id,token,{stripe_product_id:product.id});
   }
   for(const line of lines){
    if(line.stripe_item_id)continue;
    await heartbeat();
    const params=new URLSearchParams({
     customer:local.stripe_customer_id,invoice:local.stripe_invoice_id,quantity:"1",
     "price_data[currency]":"usd","price_data[product]":local.stripe_product_id,
     "price_data[unit_amount]":String(line.amount_cents),"price_data[tax_behavior]":"exclusive",
     description:lineDescription(local.target_kind,line),
    });
    const item=await stripe("invoiceitems",params,`ocp-service-${id}-line-${line.id}`);
    const saved=await db.from("service_invoice_lines").update({stripe_item_id:item.id}).eq("id",line.id).select("id").single();
    if(saved.error)throw new Error("Stripe line was created but its reference was not saved. Resume this same draft; do not create another.");
   }
   await synchronize(db,local,token);
   await save(db,id,token,{stage:"stripe_draft"});
   await audit(db,id,user.data.user.id,"stripe_draft_prepared");
   return c.json({message:"Stripe test draft prepared. Review its totals and recipient before approving finalization and sending."});
  }
  if(!local.stripe_invoice_id)throw new Error("Prepare the Stripe draft first.");
  const remote=await synchronize(db,local,token);
  if(input.action==="sync"){
   await audit(db,id,user.data.user.id,"stripe_status_refreshed");
   return c.json({message:"Current Stripe invoice and payment status refreshed."});
  }
  if(local.stage==="sent")return c.json({message:"This invoice was already submitted to Stripe for sending. No duplicate send requested."});
  if(!["stripe_draft","ready_to_send"].includes(local.stage)||input.approved!==true||!Number.isSafeInteger(input.expectedTotalCents))throw new Error("Review and explicitly approve the prepared invoice.");
  remote.lines=await stripe(`invoices/${remote.id}/lines?limit=100`);
  const customer=await stripe(`customers/${local.stripe_customer_id}`);
  validateForSend(local,lines,remote,customer,input.expectedTotalCents);
  if(local.tax_mode==="automatic"){
   const product=await stripe(`products/${local.stripe_product_id}`);
   if(product.tax_code!==local.tax_code)throw new Error("Product tax classification changed. Review before sending.");
  }
  if(Date.now()-Date.parse(local.stripe_started_at)>23*3600000&&local.stage!=="ready_to_send")throw new Error("This prepared draft is older than 23 hours. Reconcile before sending.");
  let final=remote;
  if(remote.status==="draft"){
   await audit(db,id,user.data.user.id,"finalization_approved");
   final=await stripe(`invoices/${remote.id}/finalize`,new URLSearchParams({auto_advance:"false"}),`ocp-service-${id}-finalize`);
   await synchronize(db,local,token,final);await save(db,id,token,{stage:"ready_to_send"});
  }
  if(final.status!=="open")throw new Error("Only an open finalized invoice can be sent. Refresh status.");
  final.lines=await stripe(`invoices/${final.id}/lines?limit=100`);
  validateForSend(local,lines,final,await stripe(`customers/${local.stripe_customer_id}`),input.expectedTotalCents);
  if(local.send_started_at&&Date.now()-Date.parse(local.send_started_at)>23*3600000)throw new Error("An earlier send attempt is older than the safe replay window. Reconcile delivery in Stripe; automatic re-send is blocked.");
  // Durable approval precedes the external email action.
  await audit(db,id,user.data.user.id,"send_approved");
  await save(db,id,token,{send_started_at:local.send_started_at||new Date().toISOString()});
  await stripe(`invoices/${final.id}/send`,new URLSearchParams(),`ocp-service-${id}-send`);
  await save(db,id,token,{stage:"sent",sent_at:new Date().toISOString()});
  await synchronize(db,local,token);await audit(db,id,user.data.user.id,"send_submitted");
  return c.json({message:"Send submitted to Stripe in test mode. Email delivery is not guaranteed and no payment has been recorded by this action."});
 }catch(error){
  if(db&&id&&token)await audit(db,id,null,"billing_action_failed").catch(()=>{});
  return c.json({error:error instanceof Error?error.message:"Billing action failed. Refresh before retrying."},400);
 }finally{if(db&&id&&token)await release(db,id,token);}
});

// Called only after the shared webhook verifies raw-body HMAC, timestamp, and test mode.
export async function handleServiceInvoiceEvent(event:any):Promise<boolean>{
 if(!event.type.startsWith("invoice."))return false;
 if(!uuid.test(event.data?.object?.metadata?.orellis_service_invoice||""))return false;
 const remoteId=event.data?.object?.id;
 if(typeof remoteId!=="string"||!/^in_[A-Za-z0-9]+$/.test(remoteId))return false;
 const db=backend();
 const result=await db.from("service_invoices").select("*").eq("stripe_invoice_id",remoteId).maybeSingle();
 if(result.error)throw new Error("Service billing lookup failed.");
 if(!result.data)return false;
 const local=result.data,token=await acquire(db,local.id,null,"webhook");
 try{
  const receipt=await db.from("service_billing_events").upsert({event_id:event.id,event_type:event.type,stripe_invoice_id:remoteId},{onConflict:"event_id",ignoreDuplicates:true});
  if(receipt.error)throw new Error("Webhook receipt could not be recorded.");
  // Re-fetching current state makes duplicate and out-of-order events harmless.
  await synchronize(db,local,token);
  const complete=await db.from("service_billing_events").update({processed_at:new Date().toISOString()}).eq("event_id",event.id);
  if(complete.error)throw new Error("Webhook completion was not recorded.");
  await audit(db,local.id,null,"stripe_webhook_reconciled");
  return true;
 }finally{await release(db,local.id,token);}
}
