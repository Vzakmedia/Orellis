import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { createClient } from "npm:@supabase/supabase-js@2";
import { agencyBilling } from "./agency-billing.ts";
import { serviceInvoices } from "./service-invoices.ts";
import { locations } from "./locations.ts";
import { validTemporaryPassword } from "./onboarding-rules.ts";
import { twilio } from "./twilio.ts";
import { resendEmail, sendResendMail } from "./resend-email.ts";
import { authEmailFailure } from "./auth-email-errors.ts";
import { notificationScheduler } from "./notification-scheduler.ts";
import { gusto } from "./gusto.ts";
import { providerReadiness } from "./provider-readiness.ts";
import { providerIntegrations } from "./provider-integrations.ts";
const app = new Hono();

// Enable logger
app.use('*', logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "apikey", "x-client-info"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
app.get("/make-server-34b2ba1e/health", (c) => {
  return c.json({ status: "ok" });
});

// No passwords, tokens, factor secrets or Auth responses are logged or returned.
app.post("/make-server-34b2ba1e/admin-auth", async (c) => {
  c.header("Cache-Control","no-store");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const site = Deno.env.get("ORELLIS_APP_URL");
  if (!url || !key || !anon || !site) return c.json({ error: "Server authentication configuration is incomplete. Deploy the function with ORELLIS_APP_URL configured." }, 503);
  let origin: URL;
  try { origin = new URL(site); if (origin.protocol !== "https:" || origin.username || origin.password) throw new Error(); }
  catch { return c.json({ error: "ORELLIS_APP_URL must be a trusted HTTPS app origin." }, 503); }
  const token = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "") || "";
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const privileged = createClient(url, key, options);
  const caller = createClient(url, anon, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: identity, error: identityError } = await caller.auth.getUser(token);
  if (identityError || !identity.user) return c.json({ error: "A valid signed-in session is required." }, 401);
  const authorization = await caller.rpc("orellis_is_admin");
  if (authorization.error || authorization.data !== true) return c.json({ error: "Active administrator authorization is required. Complete MFA if enrolled." }, 403);
  // getUser above verifies this exact token before its assurance claims are read.
  let claims: { aal?: string; amr?: { method: string; timestamp: number }[] };
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch { return c.json({ error: "Invalid session claims." }, 401); }
  const mfaAt = Math.max(0, ...(claims.amr || []).filter(a => ["totp","mfa/phone"].includes(a.method)).map(a => a.timestamp));
  if (claims.aal !== "aal2" || Date.now() / 1000 - mfaAt > 900) return c.json({ error: "Verify your administrator authenticator within the last 15 minutes before managing authentication." }, 403);
  if (Number(c.req.header("Content-Length") || 0) > 4096) return c.json({ error: "Request too large." }, 413);
  let input: { action: string; profileId: string; requestId: string; reason: string; factorId?: string; temporaryPassword?: string; emailOwnershipVerified?: boolean };
  try { const body=await c.req.text();if(new TextEncoder().encode(body).length>4096)return c.json({error:"Request too large."},413);input=JSON.parse(body);if(!input||typeof input!=="object"||Array.isArray(input))throw new Error(); } catch { return c.json({ error: "Invalid request." }, 400); }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!["invite","temporary_password","password_reset","list_factors","remove_factor"].includes(input.action) || !uuid.test(input.profileId || "") || !uuid.test(input.requestId || "") || typeof input.reason !== "string" || input.reason.trim().length < 10 || input.reason.length > 500)
    return c.json({ error: "Choose an account, supported action, and authorization reason (10–500 characters)." }, 400);
  const profile = await privileged.from("profiles").select("id,email,role,auth_user_id,access_status").eq("id", input.profileId).single();
  if (profile.error || !profile.data) return c.json({ error: "Agency profile not found." }, 404);
  const p = profile.data;
  const provisioning=["invite","temporary_password"].includes(input.action);
  const pendingAdminSetup=p.role==="admin"&&p.access_status==="PENDING"&&input.action==="password_reset";
  const adminMfaRecovery=p.role==="admin"&&["list_factors","remove_factor"].includes(input.action);
  if ((p.role === "admin" && !provisioning && !pendingAdminSetup && !adminMfaRecovery) || p.auth_user_id === identity.user.id) return c.json({ error: "Administrator password recovery is protected. Use your own security settings; only the Super Administrator may review another administrator’s lost MFA factor." }, 403);
  if (provisioning && (p.auth_user_id || p.access_status !== "PENDING")) return c.json({ error: "Provisioning requires an unlinked, pending profile. For an existing login, send a password-reset email." }, 409);
  if (!provisioning && !p.auth_user_id) return c.json({ error: "Link an Auth account first." }, 409);
  if(input.action==="temporary_password"&&(!validTemporaryPassword(input.temporaryPassword)||input.emailOwnershipVerified!==true))return c.json({error:"Use a 16–128 character password with upper/lowercase, number and symbol, without spaces. Verify identity and email ownership first."},400);
  if (input.action === "remove_factor" && !uuid.test(input.factorId || "")) return c.json({ error: "Select a valid factor." }, 400);
  if (p.auth_user_id) {
    const target = await privileged.auth.admin.getUserById(p.auth_user_id);
    if (target.error || target.data.user.email?.toLowerCase() !== p.email.toLowerCase()) return c.json({ error: "Auth/profile email mismatch. Review this account before proceeding." }, 409);
  }
  const reserved = await privileged.rpc("orellis_reserve_auth_action", { request_id: input.requestId, actor: identity.user.id, target: p.id, requested_action: input.action, request_reason: input.reason.trim() });
  if (reserved.error) {
    const detail=String(reserved.error.message||"");
    if(["PGRST202","42883","42P01"].includes(reserved.error.code))return c.json({error:"Authentication audit setup is missing. Apply the auth-action reservation recovery migration, then redeploy the Edge Function."},503);
    if(reserved.error.code==="23514"||/temporary_password|constraint/i.test(detail))return c.json({error:"Authentication audit setup is outdated. Apply the auth-action reservation recovery migration before retrying."},409);
    if(/Too many authentication actions/i.test(detail))return c.json({error:"Authentication actions are rate-limited. Wait ten minutes before retrying."},429);
    if(reserved.error.code==="23505")return c.json({error:"This authorization request was already reserved. Refresh the account before retrying."},409);
    return c.json({ error: "The authentication audit reservation was rejected. Confirm the administrator account is active and apply the auth-action reservation recovery migration." }, 409);
  }
  let completed = false;
  try {
    const redirectTo = `${origin.origin}/auth/complete`;
    let result: { message: string; factors?: { id: string; factor_type: string; status: string; friendly_name?: string }[] };
    if(input.action==="temporary_password"){
      const created=await privileged.auth.admin.createUser({email:p.email,password:input.temporaryPassword!,email_confirm:true,app_metadata:{orellis_onboarding:true}});
      input.temporaryPassword=undefined;
      if(created.error||!created.data.user)throw new Error("Login could not be created. This email may already have an identity. Review Login identities before retrying.");
      completed=true;
      const guarded=await privileged.from("orellis_password_onboarding").insert({profile_id:p.id,auth_user_id:created.data.user.id});
      if(guarded.error)throw new Error("Identity created but password-onboarding state could not be saved. Access remains blocked. Review the unlinked identity and onboarding migration; do not create a duplicate.");
      const linked=await privileged.rpc("orellis_link_invited_profile",{target:p.id,invited_auth:created.data.user.id});
      if(linked.error)throw new Error("Identity created with mandatory password setup, but profile linking failed. Review Login identities before retrying.");
      result={message:"Temporary login created using your identity/email-ownership attestation. The user must choose their own password before protected data access. Agency access remains PENDING. Share credentials through an approved separate channel; no email or SMS was sent."};
    } else if (input.action === "invite") {
      const invitation = await privileged.auth.admin.generateLink({type:"invite",email:p.email,options:{redirectTo}});
      if (invitation.error || !invitation.data?.properties?.hashed_token || !invitation.data.user) {
        const failure=authEmailFailure(invitation.error,"invite");
        await privileged.from("auth_admin_activity").update({outcome:"failed"}).eq("id",input.requestId);
        return c.json({error:failure.message},failure.status as 400|409|429|503);
      }
      completed = true;
      const invitationLink=`${redirectTo}?token_hash=${encodeURIComponent(invitation.data.properties.hashed_token)}&type=invite`;
      await sendResendMail({
        to:p.email,
        subject:"Complete your Orellis account setup",
        messageId:`<${input.requestId}@orellis-auth-invite>`,
        text:["Orellis Care Partners","","An administrator created an Orellis login for this email address.","Use the secure link below to choose your password:",invitationLink,"","This link is intended only for the named recipient. If you were not expecting it, do not use or forward it; contact Orellis directly.","Do not reply with medical or care information."].join("\n"),
      });
      const linked = await privileged.rpc("orellis_link_invited_profile", { target: p.id, invited_auth: invitation.data.user.id });
      if (linked.error) throw new Error("Invitation was submitted, but profile linking failed. Refresh Login identities and manually link the matching email. No automatic access was granted.");
      result = { message: "Secure Supabase invitation link accepted by Resend. Profile linked and remains PENDING until approved. Inbox delivery is not yet confirmed." };
    } else if (input.action === "password_reset") {
      const reset = await privileged.auth.admin.generateLink({type:"recovery",email:p.email,options:{redirectTo}});
      if (reset.error || !reset.data?.properties?.hashed_token) {
        const failure=authEmailFailure(reset.error,"password_reset");
        await privileged.from("auth_admin_activity").update({outcome:"failed"}).eq("id",input.requestId);
        return c.json({error:failure.message},failure.status as 400|409|429|503);
      }
      const recoveryLink=`${redirectTo}?token_hash=${encodeURIComponent(reset.data.properties.hashed_token)}&type=recovery`;
      await sendResendMail({
        to:p.email,
        subject:"Reset your Orellis password",
        messageId:`<${input.requestId}@orellis-auth-recovery>`,
        text:["Orellis Care Partners","","A password reset was requested for your Orellis account.","Use the secure link below to choose a new password:",recoveryLink,"","If you did not request help from an Orellis administrator, do not use or forward this link; contact Orellis directly.","Do not reply with medical or care information."].join("\n"),
      });
      completed = true; result = { message: "Secure Supabase recovery link accepted by Resend. The user chooses a new password through the link; inbox delivery is not yet confirmed." };
    } else {
      const factors = await privileged.auth.admin.mfa.listFactors({ userId: p.auth_user_id });
      if (factors.error) throw new Error("Unable to read MFA factors.");
      if (input.action === "remove_factor") {
        if (!factors.data.factors.some(f => f.id === input.factorId)) throw new Error("This factor does not belong to the selected account.");
        const removed = await privileged.auth.admin.mfa.deleteFactor({ userId: p.auth_user_id, id: input.factorId! });
        if (removed.error) throw new Error("MFA factor removal failed.");
        completed = true; result = { message: "Selected MFA factor removed. The user must enroll a replacement authenticator. Existing access tokens may remain valid until expiry." };
      } else {
        result = { message: "MFA factors loaded.", factors: factors.data.factors.map(f => ({ id: f.id, factor_type: f.factor_type, status: f.status, friendly_name: f.friendly_name })) };
      }
    }
    const audit = await privileged.from("auth_admin_activity").update({ outcome: "succeeded" }).eq("id", input.requestId);
    if (audit.error) return c.json({ error: "The Auth operation completed, but its final audit status could not be updated. A pending activity record remains; review before retrying." }, 500);
    return c.json(result);
  } catch (error) {
    await privileged.from("auth_admin_activity").update({ outcome: completed ? "partial" : "failed" }).eq("id", input.requestId);
    return c.json({ error: error instanceof Error ? error.message : "Authentication operation failed. Review the activity log before retrying." }, 400);
  }
});

app.route("/make-server-34b2ba1e", agencyBilling);
app.route("/make-server-34b2ba1e", serviceInvoices);
app.route("/make-server-34b2ba1e", locations);
app.route("/make-server-34b2ba1e", twilio);
app.route("/make-server-34b2ba1e", resendEmail);
app.route("/make-server-34b2ba1e", notificationScheduler);
app.route("/make-server-34b2ba1e", gusto);
app.route("/make-server-34b2ba1e", providerReadiness);
app.route("/make-server-34b2ba1e", providerIntegrations);
Deno.serve(app.fetch);
