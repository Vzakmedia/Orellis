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
External agency SaaS is not launching yet. Stripe setup below is for a later
test-only billing rollout; Gusto is deferred. Neither is required for trial review.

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

After the agency workspace and delegated administrator role migrations are in
place, apply `supabase/migrations/20270210000000_agency_trial_approval.sql`
**before publishing** the matching frontend. Do not rerun the initial migration
on an existing install. No change to project-wide Supabase Auth signup policy
or email configuration is needed for this release.

An applicant needs a confirmed login to request access. Use the existing
authorized account process if public signup is disabled. In `/agencies`,
the applicant chooses **Submit access request**. An Orellis Platform Admin
with authenticator verification goes to **Agency Workspace → Platform → Load
pending requests**, verifies the applicant, then selects **Approve access**.
Approval is recorded with the reviewer and timestamp; self-approval is blocked.
Applicants refresh their access status and can then choose **Start approved
14-day trial**. Neither requesting nor approving creates a workspace, sends an
email, or starts the clock. Each identity may create one agency; returning never
resets its trial. Existing workspaces are unchanged.

### Repair: trial approval installed before the base workspace

Use `supabase/repairs/agency_workspace_base_after_trial_approval.sql` only
when the approval migration is already applied and all four base tables
(`agency_organizations`, `agency_memberships`, `agency_directory`, and
`agency_workspace_audit`) are missing. An authorized operator can run the entire
repair once as `postgres` in Supabase SQL Editor. It checks those prerequisites,
installs the base workspace in one transaction, and preserves the existing
approval-gated `agency_start_trial` function and its permissions.
Do not run the original base migration or rerun trial approval on this database.
Record the out-of-order repair in the deployment ledger before using automated
migration tooling so it does not attempt to replay the original base migration.
Refresh `/agencies` and check **Platform → Load agencies** and **Load pending
requests** separately. No frontend publication, Stripe or Gusto setup is required
for this SQL repair.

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

Use a disposable environment and separate confirmed test users A and B;
never seeded care-demo identities or real clinical records:

1. Confirm A and B can submit a request but cannot start a trial before approval,
   including by direct RPC call. Confirm ordinary users cannot list or approve
   requests, and an administrator cannot self-approve. Approve only A first:
   verify no workspace is created yet and B still cannot start. Then have A
   start a trial without a card; trial end is server-created +14 days. Verify
   retrying returns the same agency and does not extend it. Approve B separately
   before the remaining two-agency checks.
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
7. **Deferred billing acceptance (steps 7–10):** Open test checkout for both intervals, verify totals in Stripe, and use only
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
