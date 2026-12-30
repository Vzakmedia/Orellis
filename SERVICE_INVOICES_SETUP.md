# Orellis service invoices — test-only rollout

## What was added

Administration → **Billing** is a financial workflow for Orellis Care Partners'
own home-care and facility-staffing service revenue. It is separate from
`/agencies` SaaS subscription billing. It never creates Stripe transfers,
employee payments, payroll taxes, or connected accounts.

Workflow:

1. Review completed, signed timecards and saved hourly bill rates.
2. Explicitly approve a timecard for billing (not clinical/GPS verification).
3. Select 1–30 approved shifts for a single client or facility.
4. Confirm the authorized financial contact, US billing address, 7/15/30-day
   terms, payment methods, and accountant-reviewed tax treatment.
5. Save an **internal draft**. PostgreSQL reserves shifts transactionally;
   no Stripe request occurs.
6. Prepare a **Stripe test draft**. The server creates a financial-contact
   snapshot customer, generic service product, draft invoice, and invoice lines.
   It does not finalize, email, or charge the invoice.
7. Review the Stripe-calculated total and explicitly **Approve & send**.
   Finalization occurs with auto-advance disabled. If totals/settings change,
   sending stops until reviewed again.
8. The shared signed webhook or manual refresh reconciles current payment state.

Financial quantities come from SQL, never browser-entered amounts:

`billable seconds = clock-out − clock-in − meal minutes × 60`

Seconds are rounded to milliseconds. The saved shift rate is rounded to cents.
Each line is rounded half-up to the nearest cent, then lines are summed. Displayed
hours have four decimal places; the exact millisecond quantity determines cents.
Visits over 24 hours, nonpositive hours/rates/amounts, unsigned visits, reserved
shifts, and invalid account relationships cannot be invoiced through this flow.

Weekly invoicing is manual selection of a weekly service period. “Due in 7 days”
is a payment term, not a weekly recurring billing scheduler.

## Database and function deployment

1. Apply the seven earlier migrations in order.
2. Open `supabase/migrations/20261208000000_service_invoices.sql`, copy **all SQL
   contents** into Supabase SQL Editor, select Role **postgres**, and run.
   Do not paste the filename and do not disable RLS.
3. Redeploy the complete server function through Make settings, including:
   - `index.tsx`
   - `agency-billing.ts`
   - `service-invoices.ts`
   - `service-invoice-rules.ts`
4. Confirm the previously collected `STRIPE_SECRET_KEY` test key and
   `STRIPE_WEBHOOK_SECRET` are available in the **deployed edge-function**
   environment, along with the standard Supabase server variables.
5. Enroll and verify the Orellis administrator's own authenticator. Financial SQL
   mutations require AAL2; Stripe actions require verification within 15 minutes.

The new tables have RLS enabled and no browser table grants. Read/write RPCs
verify the allowlisted, confirmed, active Orellis administrator. Mutation leases
and server audit/event tables are service-role-only. Agency SaaS owners, staff,
family members, and facility managers have no access to this ledger.

The migration is additive and does not fabricate shifts, people, or invoices.
Only untouched local drafts can be discarded in-app. Their snapshots remain,
but their reservations are released. Once Stripe preparation starts, source
financial values remain frozen; reconcile mistakes rather than making a duplicate.

## Stripe settings

Use **test mode only**. Live keys are explicitly rejected.

Enable Invoicing and card payments. Enable US bank account payments before
selecting ACH in the draft. Hosted Invoice Page handles payment details and
required payer authorization. No bank account or card numbers enter this app.

The existing webhook endpoint is reused:

`https://jzlnbimbtlxqboxfwjoc.supabase.co/functions/v1/make-server-34b2ba1e/agency-stripe-webhook`

Keep subscription events already configured and add invoice lifecycle events:

- `invoice.created`
- `invoice.updated`
- `invoice.finalized`
- `invoice.sent`
- `invoice.paid`
- `invoice.payment_succeeded`
- `invoice.payment_failed`
- `invoice.payment_action_required`
- `invoice.finalization_failed`
- `invoice.voided`
- `invoice.marked_uncollectible`

Use the event schema/API version `2024-06-20` for this integration where supported;
the server explicitly pins its outgoing API requests to that version. Test
fixtures and review compatibility before changing versions.

The gateway must allow Stripe to reach the webhook without a Supabase JWT.
Protected server endpoints still authenticate and authorize every request;
the public webhook requires valid raw-body HMAC, timestamp tolerance, and
`livemode: false`. Never expose the service-role key or signing secret to Vite.

Test-mode “send” does **not** guarantee email delivery. The administrator can
open a finalized hosted **test invoice** to exercise Stripe's test cards/ACH.

## Tax and privacy review

There is no default exemption or guessed tax code:

- **Reviewed no tax** requires a written internal advisor/policy reference.
- **Stripe Tax** requires a reviewed `txcd_########` service tax code, configured
  registrations and origin address in Stripe, and a complete customer address.
  The server blocks sending if Stripe's automatic-tax calculation is incomplete.

Stripe Tax is not payroll tax filing and does not establish tax registration
obligations. Obtain professional advice for care, staffing, and SaaS separately.

Only the confirmed financial name/email/address, generic service category, dates,
hours, rates, line amounts, payment terms, and an opaque ledger invoice UUID are
sent to Stripe. Care notes, diagnoses, clinical unit descriptions, provider names,
patient IDs, signatures, GPS, and vitals are not exported. The internal tax review
note stays in the ledger. Service dates and payer identity can themselves be
sensitive; review legal/privacy requirements before production.

Stripe customers/products are created per invoice snapshot in this initial
implementation to avoid later customer edits silently changing another draft's
recipient/address. A future customer-master design should preserve explicit
snapshot/version review rather than casually reusing mutable contacts.

## Failure handling

- Concurrent draft creation serializes on source rows and a partial unique index
  prevents a shift from being reserved twice.
- Stable per-invoice/per-line Stripe idempotency keys plus saved object references
  allow resuming partial preparation.
- Work older than the safe 23-hour replay window is blocked for manual
  reconciliation rather than risking creation/email duplicates.
- Per-invoice leases serialize prepare/send/status refresh/webhook updates.
- The server checks invoice ownership, contact/address, every line, cents,
  payment methods, tax configuration, terms, credits and discounts before sending.
- The explicit send approval and send-attempt timestamp are durable before the
  external send call. Retrying an already-submitted send does not request another.
- Webhook receipts are stored without raw payloads. Duplicate/out-of-order events
  fetch the current Stripe object, not stale event status. A busy invoice returns
  an error so Stripe can retry. Failed events require monitoring in Stripe.
- ACH **processing** is not **paid**. Manual refresh reads the expanded Payment
  Intent. Lifecycle webhooks update state when Stripe emits an invoice event;
  this version does not poll or consume Payment Intent-only events.

## Required deployed acceptance tests

The local rules tests do not execute PostgreSQL, Deno, Stripe, or email.
Before external use, test all of these in a test project:

1. Authorized admin can read; anonymous, provider, family, DON, SaaS owner, and
   suspended admin cannot call financial RPCs or directly access the tables.
2. Missing AAL2 blocks SQL writes; stale MFA blocks server billing actions.
3. Signed-but-unapproved shifts cannot be drafted. Mixed payers, duplicate IDs,
   missing shifts, invalid meals, negative rates, and zero amounts fail.
4. Two simultaneous drafts for one shift allow one reservation only. A draft
   retry returns the same ID. Discard releases only untouched local drafts.
5. Reserved clock times, meal deductions, rate, account linkage, and financial
   status cannot change. Family acknowledgment can still be recorded.
6. SQL cent rounding agrees with the pure rule fixtures, including fractional
   hours, half-cent boundaries, overnight shifts and meal deductions.
7. Interrupt preparation after each Stripe operation. Resume the same draft
   without creating duplicate invoices/lines; reconcile an aged partial attempt.
8. Confirm internal save sends nothing to Stripe; preparation does not email,
   finalize, or charge; only explicit approval permits finalization/send.
9. Tamper in Stripe with recipient/address, line quantities/descriptions/amounts,
   credits, discounts, tax mode, or payment methods. Sending must stop.
10. Test automatic tax success and missing registration/address/classification.
    If the final total differs, no email action should occur until reapproved.
11. Test card success, declines, authentication, ACH processing, success, returns,
    and duplicate/out-of-order signed webhooks. A redirect never marks paid.
12. Test void/uncollectible statuses and no false “paid” state after sending.
    Verify audit and webhook receipts remain available.

## Not implemented / not represented as connected

Production charging, bank-deposit reconciliation, check recording, refunds,
credit notes, write-offs, automated recurring weekly invoices, aging reports,
multi-tenant clinical billing, payroll, tax remittances, dunning orchestration,
and a production compliance certification are outside this build.

The UI reports at most 500 recent eligible timecards, 100 invoices, and 50 audit
actions. Headline figures are explicitly scoped to those records, not all-time
revenue or bank balances.
