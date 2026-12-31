import { Hono } from "npm:hono";
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleServiceInvoiceEvent } from "./service-invoices.ts";

export const agencyBilling = new Hono();
const plans = { launch: { month: 19900, year: 202800 }, growth: { month: 44900, year: 454800 } };
const options = { auth: { persistSession: false, autoRefreshToken: false } };
function config() {
  const key = Deno.env.get("STRIPE_SECRET_KEY") || "";
  if (!key.startsWith("sk_test_")) throw new Error("Billing is restricted to Stripe test mode. Configure a test-mode secret key in the deployed function.");
  const site = new URL(Deno.env.get("ORELLIS_APP_URL") || "");
  if (site.protocol !== "https:" || site.username || site.password) throw new Error("A trusted HTTPS ORELLIS_APP_URL is required.");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
  return { key, site, db };
}
async function stripe(path: string, body?: URLSearchParams, idempotency?: string) {
  const { key } = config();
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, "Stripe-Version": "2024-06-20", ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotency ? { "Idempotency-Key": idempotency } : {}) },
    body,
  });
  const data = await response.json();
  if (!response.ok) throw new Error("Stripe could not complete this action. Check the Stripe test dashboard and server configuration.");
  return data;
}
async function syncSubscription(subscription: any) {
  const { db } = config();
  const org = subscription.metadata?.organization_id;
  if (!org) return;
  const account = await db.from("agency_organizations").select("id,stripe_customer_id,stripe_subscription_id").eq("id",org).single();
  if (account.error || account.data.stripe_customer_id !== subscription.customer) throw new Error("Billing account mismatch.");
  if (account.data.stripe_subscription_id && account.data.stripe_subscription_id !== subscription.id) {
    const previous = await stripe(`subscriptions/${encodeURIComponent(account.data.stripe_subscription_id)}`);
    if (!["canceled","incomplete_expired"].includes(previous.status)) throw new Error("A different subscription is already linked.");
  }
  const plan = subscription.metadata?.plan, interval = subscription.metadata?.interval;
  if (!Object.hasOwn(plans,plan) || !["month","year"].includes(interval)) throw new Error("Unknown subscription plan.");
  const item = subscription.items?.data?.[0];
  const expected = plans[plan as keyof typeof plans][interval as "month" | "year"];
  if (subscription.items.data.length !== 1 || item.quantity !== 1 || item.price.currency !== "usd" || item.price.unit_amount !== expected || item.price.recurring?.interval !== interval) throw new Error("Subscription price mismatch.");
  // Link trialing checkout without resetting the server-created trial or expanding its allowance.
  if (subscription.status === "trialing") {
    const linked = await db.from("agency_organizations").update({stripe_subscription_id:subscription.id}).eq("id",org).eq("stripe_customer_id",subscription.customer);
    if (linked.error) throw new Error("Unable to link trial subscription.");
    return;
  }
  const status = subscription.status === "active" ? "active" : ["past_due","unpaid"].includes(subscription.status) ? "past_due" : subscription.status === "canceled" ? "canceled" : "incomplete";
  const result = await db.from("agency_organizations").update({
    plan, billing_interval: interval, subscription_status: status,
    stripe_subscription_id: subscription.id,
    paid_until: status === "active" ? new Date(subscription.current_period_end * 1000).toISOString() : null,
  }).eq("id",org).eq("stripe_customer_id",subscription.customer);
  if (result.error) throw new Error("Subscription synchronization failed.");
}

agencyBilling.post("/agency-billing", async c => {
  let release: (()=>Promise<void>) | undefined;
  try {
    const { db, site } = config();
    const token = c.req.header("Authorization")?.replace(/^Bearer\s+/i,"") || "";
    const caller = createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_ANON_KEY")!, { ...options,global:{headers:{Authorization:`Bearer ${token}`}} });
    const identity = await caller.auth.getUser(token);
    if (identity.error || !identity.data.user?.email_confirmed_at) return c.json({error:"Sign in with a confirmed email."},401);
    const mfa = await caller.rpc("orellis_mfa_satisfied");
    if (mfa.error || mfa.data !== true) return c.json({error:"Complete your authenticator verification."},403);
    const raw = await c.req.json().catch(()=>null);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return c.json({error:"Invalid billing request."},400);
    const input = raw as Record<string,unknown>;
    if (typeof input.action !== "string" || !["checkout","portal","sync"].includes(input.action) || typeof input.organizationId !== "string" || !/^[0-9a-f-]{36}$/i.test(input.organizationId)) return c.json({error:"Invalid billing request."},400);
    // Service-role operations are authorized against immutable server ownership.
    const result = await db.from("agency_organizations").select("*").eq("id",input.organizationId).eq("owner_id",identity.data.user.id).single();
    if (result.error || !result.data) return c.json({error:"Agency owner access required."},403);
    const org = result.data;
    if (input.action === "sync") {
      if (org.stripe_subscription_id) await syncSubscription(await stripe(`subscriptions/${org.stripe_subscription_id}`));
      return c.json({message:"Subscription status refreshed."});
    }
    // Do not start payment flows until the signed webhook is configured.
    if (!Deno.env.get("STRIPE_WEBHOOK_SECRET")) return c.json({error:"Stripe webhook setup is required before test checkout can open."},503);
    if (input.action === "portal") {
      if (!org.stripe_customer_id) return c.json({error:"No billing account exists yet."},409);
      const portal = await stripe("billing_portal/sessions",new URLSearchParams({customer:org.stripe_customer_id,return_url:`${site.origin}/agencies`}));
      return c.json({url:portal.url});
    }
    if (typeof input.plan !== "string" || !Object.hasOwn(plans,input.plan) || (input.interval !== "month" && input.interval !== "year") || input.acceptedTerms !== true) return c.json({error:"Choose Launch or Growth and accept the displayed billing terms."},400);
    const lease = crypto.randomUUID();
    const reservation = await db.rpc("agency_reserve_checkout",{org:org.id,actor:identity.data.user.id,lease});
    if (reservation.error || reservation.data !== true) return c.json({error:"A checkout request is already in progress. Please wait and refresh."},409);
    release = async () => { await db.from("agency_organizations").update({billing_lock_token:null,billing_lock_until:null}).eq("id",org.id).eq("billing_lock_token",lease); };
    if (org.checkout_session_id) {
      const pending = await stripe(`checkout/sessions/${encodeURIComponent(org.checkout_session_id)}`);
      if (pending.status === "open") {
        if (pending.metadata?.plan === input.plan && pending.metadata?.interval === input.interval) return c.json({url:pending.url});
        return c.json({error:"Another plan checkout is open. Complete it or wait 30 minutes for it to expire before selecting a different plan."},409);
      }
    }
    // No unmetered overage promises: volume is enforced in SQL until usage billing exists.
    const count = await db.from("agency_directory").select("id",{count:"exact",head:true}).eq("organization_id",org.id).eq("archived",false).in("kind",["client","facility"]);
    if (count.error) throw new Error("Unable to validate plan volume.");
    if ((count.count || 0) > (input.plan === "launch" ? 15 : 50)) return c.json({error:"Archive records or select a plan that covers current active volume."},409);
    let customer = org.stripe_customer_id;
    if (!customer) {
      const created = await stripe("customers",new URLSearchParams({email:identity.data.user.email!,name:org.name,"metadata[organization_id]":org.id}),`agency-customer-${org.id}`);
      customer = created.id;
      const saved = await db.from("agency_organizations").update({stripe_customer_id:customer}).eq("id",org.id);
      if (saved.error) throw new Error("Unable to link the billing customer.");
    }
    const subscriptions = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=100`);
    if (subscriptions.has_more || subscriptions.data.some((s:any) => !["canceled","incomplete_expired"].includes(s.status))) return c.json({error:"A subscription already exists. Use Manage billing to avoid a duplicate subscription."},409);
    const amount = plans[input.plan as keyof typeof plans][input.interval as "month" | "year"];
    const parameters = new URLSearchParams({
      mode:"subscription",customer,client_reference_id:org.id,
      success_url:`${site.origin}/agencies?checkout=returned`,cancel_url:`${site.origin}/agencies?checkout=canceled`,
      "line_items[0][price_data][currency]":"usd",
      "line_items[0][price_data][unit_amount]":String(amount),
      "line_items[0][price_data][recurring][interval]":input.interval,
      "line_items[0][price_data][product_data][name]":`Orellis Agency Workspace — ${input.plan}`,
      "line_items[0][quantity]":"1",
      "metadata[plan]":input.plan,
      "metadata[interval]":input.interval,
      expires_at:String(Math.floor(Date.now()/1000)+1800),
      "subscription_data[metadata][organization_id]":org.id,
      "subscription_data[metadata][plan]":input.plan,
      "subscription_data[metadata][interval]":input.interval,
      // Preserve the original trial end; Checkout never creates another free trial.
      ...(org.subscription_status === "trial" && Date.parse(org.trial_ends_at)>Date.now()+172800000 ? {"subscription_data[trial_end]":String(Math.floor(Date.parse(org.trial_ends_at)/1000))} : {}),
    });
    // Lease token is unique for this attempt; its result is persisted before releasing the lease.
    const checkout = await stripe("checkout/sessions",parameters,`agency-checkout-${org.id}-${lease}`);
    const savedCheckout = await db.from("agency_organizations").update({checkout_session_id:checkout.id}).eq("id",org.id).eq("billing_lock_token",lease);
    if (savedCheckout.error) {
      await stripe(`checkout/sessions/${checkout.id}/expire`,new URLSearchParams());
      throw new Error("Could not save checkout.");
    }
    return c.json({url:checkout.url});
  } catch { return c.json({error:"Billing is unavailable. Check Stripe test-mode credentials, webhook configuration, the agency SQL migration, and the deployed function."},503); }
  finally { if(release) await release().catch(()=>{}); }
});

agencyBilling.post("/agency-stripe-webhook", async c => {
  try {
    const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";
    if (!secret) return c.json({error:"Webhook not configured."},503);
    const raw = await c.req.text();
    if (raw.length>1048576) return c.json({error:"Payload too large."},413);
    const header = c.req.header("Stripe-Signature") || "";
    const timestamp = header.split(",").find(p=>p.startsWith("t="))?.slice(2) || "";
    if (!/^\d+$/.test(timestamp) || Math.abs(Date.now()/1000-Number(timestamp))>300) return c.json({error:"Invalid signature timestamp."},400);
    const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const signed = new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${timestamp}.${raw}`)));
    const hex = Array.from(signed,b=>b.toString(16).padStart(2,"0")).join("");
    const valid = header.split(",").filter(p=>p.startsWith("v1=")).some(p=>{ const candidate=p.slice(3); if(candidate.length!==hex.length)return false; let diff=0; for(let i=0;i<hex.length;i++)diff|=hex.charCodeAt(i)^candidate.charCodeAt(i); return diff===0; });
    if (!valid) return c.json({error:"Invalid signature."},400);
    const event = JSON.parse(raw);
    if (event.livemode !== false) return c.json({error:"Only test events are accepted."},400);
    if (await handleServiceInvoiceEvent(event)) return c.json({received:true});
    const object = event.data.object;
    let subscriptionId = event.type.startsWith("customer.subscription.") ? object.id : event.type === "checkout.session.completed" || event.type.startsWith("invoice.") ? object.subscription : null;
    if (subscriptionId) {
      // Fetch current state instead of trusting an out-of-order event payload.
      const current = await stripe(`subscriptions/${encodeURIComponent(subscriptionId)}`);
      await syncSubscription(current);
    }
    return c.json({received:true});
  } catch { return c.json({error:"Webhook processing failed; retry delivery."},500); }
});
