// Pure financial validation. No credentials, network calls, or patient data.
export function lineAmountCents(seconds:number,rateCents:number):number {
 if(!Number.isFinite(seconds)||seconds<=0||seconds>86400||!Number.isSafeInteger(rateCents)||rateCents<=0)throw new Error("Invalid billable hours or rate.");
 const numerator=BigInt(Math.round(seconds*1000))*BigInt(rateCents);
 return Number((numerator+1800000n)/3600000n);
}
export function paymentState(invoice:any):string {
 if(invoice.status==="paid")return "paid";
 if(invoice.status==="void")return "void";
 if(invoice.status==="uncollectible")return "uncollectible";
 const intent=invoice.payment_intent;
 if(intent&&typeof intent==="object"){
  if(intent.status==="processing"||intent.status==="succeeded"&&invoice.status!=="paid")return "processing";
  if(intent.last_payment_error&&intent.status==="requires_payment_method")return "failed";
 }
 return invoice.status==="draft"?"not_sent":"awaiting_payment";
}
export function lineDescription(kind:string,line:any):string {
 return `${kind==="facility"?"Staffing":"Care"} services · ${line.service_date} · ${(Number(line.billable_seconds)/3600).toFixed(4)} hours at $${(Number(line.rate_cents)/100).toFixed(2)}/hour`;
}
export function validateForSend(local:any,lines:any[],remote:any,customer:any,expected:number):void {
 if(remote.livemode!==false||remote.metadata?.orellis_service_invoice!==local.id||remote.customer!==local.stripe_customer_id)
  throw new Error("Stripe invoice ownership mismatch.");
 if(customer.deleted||customer.id!==local.stripe_customer_id||customer.email?.trim().toLowerCase()!==local.payer_email.trim().toLowerCase()||customer.name!==local.payer_name)
  throw new Error("Stripe billing recipient changed. Reconcile before sending.");
 for(const key of ["line1","city","state","postal_code","country"]){
  if(customer.address?.[key]!==local.payer_address[key])throw new Error("Stripe billing address changed. Reconcile before sending.");
 }
 if(remote.customer_email&&remote.customer_email.trim().toLowerCase()!==local.payer_email.trim().toLowerCase())
  throw new Error("Finalized invoice recipient changed. Nothing was sent.");
 if(!Number.isSafeInteger(expected)||expected<=0||remote.total!==expected||remote.subtotal!==Number(local.subtotal_cents)||remote.currency!=="usd"||remote.collection_method!=="send_invoice"||remote.auto_advance!==false)
  throw new Error("Invoice totals or settings changed. Refresh and review; nothing was sent.");
 if(remote.status==="draft"&&remote.days_until_due!==local.terms_days)throw new Error("Invoice payment terms changed.");
 if(remote.discounts?.length||remote.starting_balance!==0||remote.amount_due!==remote.total)
  throw new Error("Unexpected discounts, credits, or invoice balance. Reconcile before sending.");
 const methods=remote.payment_settings?.payment_method_types;
 const expectedMethods=local.ach_enabled?["card","us_bank_account"]:["card"];
 if(!Array.isArray(methods)||methods.length!==expectedMethods.length||expectedMethods.some(method=>!methods.includes(method)))
  throw new Error("Invoice payment methods changed. Review again.");
 if(Boolean(remote.automatic_tax?.enabled)!==(local.tax_mode==="automatic"))throw new Error("Invoice tax settings changed.");
 if(local.tax_mode==="automatic"&&remote.automatic_tax?.status!=="complete")throw new Error("Stripe Tax is not complete. Review registrations, address, and tax code.");
 if(local.tax_mode==="reviewed_no_tax"&&remote.tax)throw new Error("Unexpected tax on the reviewed no-tax invoice.");
 const actual=remote.lines;
 if(!Array.isArray(actual?.data)||actual.has_more||actual.data.length!==lines.length||!lines.length||lines.length>30)throw new Error("Invoice line count changed or is incomplete.");
 let subtotal=0;
 for(const line of lines){
  const found=actual.data.find((item:any)=>item.invoice_item===line.stripe_item_id);
  const amount=lineAmountCents(Number(line.billable_seconds),Number(line.rate_cents));
  if(!line.stripe_item_id||!found||Number(line.amount_cents)!==amount||found.amount!==amount||found.quantity!==1||found.currency!=="usd"||found.price?.product!==local.stripe_product_id||found.description!==lineDescription(local.target_kind,line))
   throw new Error("An invoice line changed. Reconcile before sending.");
  subtotal+=amount;
 }
 if(subtotal!==Number(local.subtotal_cents))throw new Error("Saved invoice subtotal does not match its lines.");
}
