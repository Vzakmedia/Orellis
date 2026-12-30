import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../supabase/functions/server/service-invoice-rules.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {lineAmountCents,paymentState,lineDescription,validateForSend}=await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
function fixture(){
 const local={id:'financial-invoice',stripe_customer_id:'cus_test',stripe_product_id:'prod_test',payer_name:'Authorized Business',payer_email:'billing@example.com',payer_address:{line1:'1 Test Street',city:'Bowie',state:'MD',postal_code:'20715',country:'US'},terms_days:15,subtotal_cents:28500,tax_mode:'reviewed_no_tax',ach_enabled:false,target_kind:'facility'};
 const lines=[{stripe_item_id:'ii_test',service_date:'2026-12-08',billable_seconds:27000,rate_cents:3800,amount_cents:28500}];
 const remote={livemode:false,metadata:{orellis_service_invoice:local.id},customer:'cus_test',customer_email:local.payer_email,total:28500,subtotal:28500,currency:'usd',collection_method:'send_invoice',auto_advance:false,status:'draft',days_until_due:15,discounts:[],starting_balance:0,amount_due:28500,tax:0,automatic_tax:{enabled:false},payment_settings:{payment_method_types:['card']},lines:{has_more:false,data:[{invoice_item:'ii_test',amount:28500,quantity:1,currency:'usd',price:{product:'prod_test'},description:lineDescription('facility',lines[0])}]}};
 const customer={id:'cus_test',name:local.payer_name,email:local.payer_email,address:{...local.payer_address}};
 return {local,lines,remote,customer};
}
test('billable hours and fractional cents use deterministic half-up cent rounding',()=>{
 assert.equal(lineAmountCents(27000,3800),28500);
 assert.equal(lineAmountCents(1800,1),1);
 assert.equal(lineAmountCents(1799.999,1),0);
 assert.equal(lineAmountCents(3600,3350),3350);
 assert.throws(()=>lineAmountCents(-1,3800));
 assert.throws(()=>lineAmountCents(3600,38.5));
});
test('an exact financial snapshot can be approved',()=>{const f=fixture();assert.doesNotThrow(()=>validateForSend(f.local,f.lines,f.remote,f.customer,28500));});
const rejectionCases=[
 ['live mode',f=>{f.remote.livemode=true;}],
 ['other organization invoice',f=>{f.remote.metadata.orellis_service_invoice='other';}],
 ['changed customer',f=>{f.remote.customer='cus_other';}],
 ['changed recipient',f=>{f.customer.email='wrong@example.com';}],
 ['changed address',f=>{f.customer.address.postal_code='10001';}],
 ['changed finalized email',f=>{f.remote.customer_email='wrong@example.com';}],
 ['changed total',f=>{f.remote.total=28501;}],
 ['automatic charging',f=>{f.remote.collection_method='charge_automatically';}],
 ['automatic advancement',f=>{f.remote.auto_advance=true;}],
 ['changed terms',f=>{f.remote.days_until_due=30;}],
 ['unreviewed credits',f=>{f.remote.starting_balance=-100;}],
 ['discount',f=>{f.remote.discounts=['discount'];}],
 ['unreviewed ACH',f=>{f.remote.payment_settings.payment_method_types.push('us_bank_account');}],
 ['changed tax mode',f=>{f.remote.automatic_tax.enabled=true;}],
 ['unexpected tax',f=>{f.remote.tax=100;}],
 ['incomplete pagination',f=>{f.remote.lines.has_more=true;}],
 ['missing line',f=>{f.remote.lines.data=[];}],
 ['changed line amount',f=>{f.remote.lines.data[0].amount=100;}],
 ['changed line description',f=>{f.remote.lines.data[0].description='Unexpected service';}],
 ['changed product',f=>{f.remote.lines.data[0].price.product='other';}],
 ['altered saved amount',f=>{f.lines[0].amount_cents=1;}],
];
for(const [name,mutate]of rejectionCases)test(`send fails closed: ${name}`,()=>{const f=fixture();mutate(f);assert.throws(()=>validateForSend(f.local,f.lines,f.remote,f.customer,28500));});
test('configured ACH requires exact approved methods',()=>{const f=fixture();f.local.ach_enabled=true;f.remote.payment_settings.payment_method_types.push('us_bank_account');assert.doesNotThrow(()=>validateForSend(f.local,f.lines,f.remote,f.customer,28500));});
test('automatic tax requires a completed calculation',()=>{const f=fixture();f.local.tax_mode='automatic';f.remote.automatic_tax={enabled:true,status:'requires_location_inputs'};assert.throws(()=>validateForSend(f.local,f.lines,f.remote,f.customer,28500));f.remote.automatic_tax.status='complete';assert.doesNotThrow(()=>validateForSend(f.local,f.lines,f.remote,f.customer,28500));});
test('ACH processing and successful intents never independently mark an invoice paid',()=>{
 assert.equal(paymentState({status:'open',payment_intent:{status:'processing'}}),'processing');
 assert.equal(paymentState({status:'open',payment_intent:{status:'succeeded'}}),'processing');
 assert.equal(paymentState({status:'open',payment_intent:{status:'requires_payment_method',last_payment_error:{code:'bank_account_declined'}}}),'failed');
 assert.equal(paymentState({status:'paid'}),'paid');
 assert.equal(paymentState({status:'void'}),'void');
 assert.equal(paymentState({status:'draft'}),'not_sent');
});
test('service descriptions contain only allowlisted financial fields',()=>{
 const output=lineDescription('client',{service_date:'2026-12-08',billable_seconds:3600,rate_cents:3800,patient:'PRIVATE',note:'DO NOT SEND',signature:'SECRET'});
 assert.equal(output,'Care services · 2026-12-08 · 1.0000 hours at $38.00/hour');
});
