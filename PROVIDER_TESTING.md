# External provider readiness testing

Use non-clinical test records only. Never paste API keys, OAuth tokens, patient
details, care notes, employee tax identifiers, or production payment data into
screenshots, tickets, or test evidence.

## Before testing

1. Apply migrations through
   `20270131000000_delegated_admin_rpc_conversion.sql` as `postgres`.
2. Redeploy the Supabase Edge Function from Make settings after confirming its
   server-only secrets are configured.
3. Sign in with the matching delegated role and complete a fresh authenticator
   challenge. Provider diagnostics reject stale or AAL1 sessions.
4. Open **Administration → Overview → External provider readiness**.

The readiness cards do not expose secret values and do not send email, create a
charge or invoice, submit payroll, change an employee, or retrieve a tax form.

## Resend

1. Run **Check Resend**. A pass means the server-side API key authenticated.
2. Confirm the result reports `orellis.org` as verified.
3. In Resend, confirm the signed webhook endpoint is enabled for delivered,
   delayed, bounced, and complained events.
4. Queue one generic approved test notice to an organization-controlled mailbox.
5. Confirm API acceptance, then confirm the signed webhook updates the local
   message. API acceptance alone is not inbox delivery.
6. Exercise one safe failure or suppression case and verify retry backoff,
   idempotency, and the five-attempt stop.

## Stripe

1. Keep `STRIPE_SECRET_KEY` in test mode (`sk_test_...`).
2. Run **Check Stripe**. A pass reads the test account only.
3. Create an invoice from non-clinical test shifts, review the frozen recipient,
   line descriptions, tax mode, terms, and expected total, then explicitly
   approve the test send.
4. Repeat the same action and confirm idempotency prevents duplication.
5. Deliver duplicate and out-of-order signed test webhooks and confirm the
   invoice reconciles from Stripe's current state.
6. Do not activate live mode until financial, tax, refund, dispute, and access
   procedures receive independent approval.

## Gusto

1. Connect only the Gusto demo/sandbox environment first.
2. Run **Check Gusto**. A pass validates the saved encrypted authorization and
   company scope without changing provider data.
3. Load the mapping workspace and map fictional sandbox employees manually.
4. Confirm duplicate employee mappings and cross-company mappings fail closed.
5. Expire or revoke a sandbox authorization and confirm refresh/reconnect
   guidance does not leak a token.
6. Payroll submission, payroll calculation, tax filing, payment, webhooks, and
   W-2 import remain intentionally disabled.

## Evidence and launch decision

Record date, operator, environment, provider dashboard reference, expected
result, actual result, and remediation owner in the organization's private
compliance system. Do not treat these diagnostics as HIPAA, payroll, tax,
security, or production certification. SMS remains deferred and is not a launch
dependency.
