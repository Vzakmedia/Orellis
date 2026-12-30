# Orellis Agency Workspace — early-access deployment

## Scope and safe rollout

The new `/agencies` route is a **business-directory foundation**, not a completed
multi-tenant clinical staffing product. Existing Orellis clinical tables, files,
profiles, and RLS are unchanged. No records are copied from those tables into
subscribing agencies, and SaaS owners are not assigned legacy clinical profiles.

The isolated schema supports agency owners, client/facility/provider directories,
archive/restore, audited changes, fixed 14-day trials, read-only expiry, and test
subscription billing. Membership roles exist in the schema; staff invitations and
role-management UI are not implemented. No tenant file uploads are exposed.

**Do not onboard paying customers or collect patient health information yet.**
Tenant scheduling, clinical credentials, EVV, clinical storage, payroll exports,
alerts, audit packets, tenant invitations, and automated usage billing still need
implementation, cross-tenant testing, and operational/security review.

## Database setup

1. Confirm the six earlier migrations have been applied.
2. Open `supabase/migrations/20261207000000_agency_workspace.sql`.
3. Copy its **full SQL contents**, not its filename, into Supabase SQL Editor.
4. Select SQL Role **postgres** and run the complete transaction.
5. Never disable RLS or change table ownership to work around an error.

The migration creates new tables. It does not migrate existing clinical data.
Applying it twice will fail safely inside its transaction; use the migration
ledger rather than manually re-running a completed migration.

Configure Supabase Auth with email confirmation, SMTP, abuse/rate limits, and the
published app's `/agencies` redirect allowlist. Signups create Auth identities;
confirmed owners explicitly create their agency and start their trial afterward.
Each identity may create one agency; returning never resets its trial. This is
not full anti-abuse protection against people registering multiple emails.

## Stripe test mode and secrets

The edge function explicitly rejects live Stripe keys and live webhook events.
No Stripe key is shipped to the browser. Configure these secrets in the deployed
Supabase function environment:

- `STRIPE_SECRET_KEY`: test-mode secret key collected securely in Make.
- `STRIPE_WEBHOOK_SECRET`: signing secret for this specific test webhook endpoint.
- `ORELLIS_APP_URL`: existing trusted HTTPS published app origin.
- Supabase's standard server URL, anon key, and service-role key.

Secrets saved in Make must also be available to the deployed edge function.
Redeploy **the complete server function including agency-billing.ts** through
Make settings after changing source or secrets.

Create this Stripe test-mode webhook destination:

`https://jzlnbimbtlxqboxfwjoc.supabase.co/functions/v1/make-server-34b2ba1e/agency-stripe-webhook`

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`

Stripe calls the webhook without a Supabase JWT. Configure the edge function
gateway to accept webhook requests without JWT verification. **All protected
routes still verify their bearer user and authorization server-side**; the webhook
verifies the raw-body Stripe HMAC with a five-minute timestamp tolerance. Review
other routes before changing gateway settings. The health endpoint is public.

Configure Stripe's test customer portal for cancellation, invoice history, and
payment-method updates. **Disable plan/price switching and quantity edits**:
the current integration validates exact server-defined prices and only permits
plan selection when no live subscription exists. It does not yet support
self-service upgrades/downgrades. Plan usage caps are enforced in SQL.

Amounts are server-owned:

| Plan | Monthly | Annual total |
| --- | ---: | ---: |
| Launch | $199 | $2,028 |
| Growth | $449 | $4,548 |
| Enterprise | Consultation; no checkout | Custom |

Trial creation does not collect a card or create a Stripe subscription.
If an owner chooses checkout with more than two trial days remaining, Stripe
retains the original trial end. With less time remaining Stripe may charge
immediately; this is explicitly disclosed before checkout and in Stripe's UI.
Never activate from a redirect URL. Signed webhooks or authenticated server
refresh synchronize the current Stripe subscription. Replayed/out-of-order events
fetch current subscription state. Expired paid periods fail closed in SQL even
if webhook delivery is delayed. Review Stripe retries and monitor failures.

Test billing currently toggles test entitlements in this early-access workspace.
Production billing must be enabled deliberately after launch acceptance, not by
simply swapping in a live key.

## Pricing limitations

Launch includes 15 combined active clients/facilities; Growth includes 50;
Enterprise's schema cap is 100 but no automated provisioning is offered.
Provider directory records do not count. Archive/restore changes volume.

The quoted $10/$8 overages are displayed as **planned, not billed**. The database
blocks additions/restores above the included allowance. Do not promise automated
overages, automatic upgrades, white-label onboarding, isolated per-tenant
databases, BAAs, or legal/compliance certification based on the pricing screen.

## Acceptance tests before any external onboarding

Use separate confirmed test users A and B; never seeded care-demo identities:

1. Each creates an agency without a card; trial end is exactly server-created
   +14 days. Retrying creation returns the same agency and does not extend it.
2. Add client/facility/provider records. Search, archive, restore, counts, and
   audit all agree. Refresh preserves records.
3. With B's JWT, query A's organization, directory, memberships, and audit IDs:
   no rows. Call create/archive with A's ID: denied. Direct table writes,
   billing updates, trial updates, and membership grants: denied.
4. Read-only members cannot write; enrolled MFA without AAL2 cannot read/write.
   The current UI does not provision these member roles automatically.
5. Set a test trial end in the past as postgres: reads work, mutation RPCs fail.
   Setting the browser clock or altering React state must not change that.
6. Concurrently add the 15th and 16th unit: serialized SQL permits only the
   allowance. Restoring an archived record above the cap fails. Providers remain
   excluded.
7. Open test checkout for both intervals, verify totals in Stripe, and use only
   Stripe-provided test cards. Canceling checkout never grants paid access.
8. Repeated checkout clicks/tabs must reuse an open same-plan session or fail
   safely. A per-agency server lease serializes checkout creation.
9. Verify invalid signatures, stale signatures, and live webhook events fail.
   Test successful subscription activation, payment failure, cancellation at
   period end, immediate cancellation, and webhook replay.
10. Verify portal settings do not expose unsupported plan or quantity changes.
11. Existing Orellis family/provider/facility/admin workflows remain unchanged.

TypeScript/Vite verification does not execute this SQL or the Deno edge runtime.
RLS, Auth, and Stripe tests require the deployed test environment.
