# Approved-hours CSV rollout

## Scope

Root administration → Payroll prepares a generic, per-shift review CSV from existing Orellis timecards. This is not a Gusto/ADP/QuickBooks import specification, tax calculation, paycheck, payroll submission, or payment confirmation. Tenant agency workspaces are not included.

Checkr is the intended future verification provider. No Checkr API, candidate creation, screening order, webhook, or automated license decision is implemented. Credential review remains manual.

## Deploy

Apply `supabase/migrations/20261210000000_payroll_exports.sql` as postgres after all earlier migrations. It adds RLS-protected export snapshots and four supporting helpers/RPCs. No new environment variables, provider accounts, or Edge deployment are required for this CSV workflow. Do not disable RLS or grant direct table access. Existing administrator authorization and AAL2 MFA are checked by the database for reads, creation, and re-download.

Validate `20270209000000_evv_financial_cutoff_and_location_guards.sql` in isolated staging after scheduled EVV migration `20270208000000`. Do not enable production export or invoicing based on code checks alone. Reconcile any previously recorded export or invoice with the responsible administrator; the follow-up does not rewrite existing snapshots.

## Use

1. Approve completed signed timecards or eligible system-closed timecards using the existing facility Timecards or administrator Billing tools. System closures stay unsigned. Approval is not a payroll payment authorization. Existing Billing approval eligibility can exclude invoice-reserved shifts; this export does not introduce a new approval or time-editing workflow.
2. Open Admin → Payroll. Choose up to 31 service dates and load. The period is scheduled shift date in America/New_York, not clock-out date, approval date, or a computed payroll workweek.
3. Select up to 200 records, verify staff and source timecards, and confirm review. The source requires APPROVED status, approver/timestamp, signed manual or system completion, positive bounded net time up to 24 hours, nonnegative meal deductions, and a positive staff pay rate up to $9,999/hour.
4. Record the batch and request its CSV download. Changed, invalid, or already-exported records reject the entire batch. Request IDs are idempotent. Stored snapshots and unique shift reservations prevent creating another batch for the same shift.
5. Map `staff_id` to the payroll provider's employee ID. Keep `export_id` and `shift_id` for duplicate-import reconciliation. These are internal UUIDs, not provider employee identifiers.
6. Review overtime/workweek rules, paid breaks, differentials, multiple rates, rounding policy, deductions and taxes in the payroll system. Reference pay rate is not bill rate. Urgent bonus is already included in the shift pay rate: do not add it again. The financial interval stops at the posted end unless overtime was requested and approved before that end. Meal deductions use the eligible interval where meal timestamps exist. Keep actual EVV times unchanged and refer any additional work or break discrepancy for separate review before payroll; this export is not a wage or meal-compliance determination.
7. History shows the latest 50 batches across all ranges. Re-download preserves the original snapshot, even if a staff name later changes. Download requested does not prove file delivery or provider import. Store files securely and restrict access.

The CSV includes batch IDs/time, shift/staff IDs, staff name, service date, role, eligible UTC interval endpoints (in `clock_in_utc` and `clock_out_utc`), meal minutes, paid seconds, six-decimal payable hours, two-decimal reference hourly pay, approval timestamp and approver ID. Use the clinical timecard for original observed timestamps. The CSV omits patient/facility names, email, address, notes, vitals, signatures, banking details and tax identifiers. Text cells are quoted and formula-leading values neutralized.

## Corrections and recovery

Clinicians can report extra work or a disputed break from a completed EVV visit, including a system-closed visit. Authorized agency reviewers load **EVV time discrepancies** in Billing for the affected service dates. The list includes capped manual time, break discrepancies and staff reports even after timecard approval. Review and reconcile separately before payroll; the report does not change source evidence, authorize overtime, or automatically adjust exports or invoices.

No automatic reservation release, deletion, paid flag, or re-export-as-new action is provided. If a download fails, check history before retrying and re-download that batch. Reconcile payroll corrections separately with a responsible administrator; do not delete database reservations or import a batch twice. Snapshot creation is the durable audit event (actor, timestamp, rows); individual download attempts are not separately audited. Retention and correction policies need organizational review.

## Acceptance tests before real employee data

- Apply SQL in staging and verify anonymous, non-admin, pending/suspended, and AAL1 callers are rejected for every public RPC; direct table reads/writes denied.
- Create synthetic signed and system-closed timecards. Confirm pending timecards, unsigned manual timecards, missing approvers, invalid duration/rate/meal, and previously exported shifts are excluded. Confirm an eligible unsigned system closure is included only after approval.
- Confirm date boundaries, overnight/DST shifts, late manual and system clock-outs, unapproved versus pre-approved overtime, and meals that overlap the cutoff. Compare payroll and billing eligibility without changing original clock-out evidence. Narrow the range when over 500 candidates. No silent truncation is allowed.
- Compare paid seconds, six-decimal hours, pay rates, and approval provenance against source records. Confirm no clinical fields appear.
- Use two admin sessions to change sources or export the same shifts; stale/duplicate batches must fail atomically. Retry the same request ID and confirm one snapshot.
- Block the browser download and recover using history; ensure identical snapshot data and batch ID. Test CSV quotes, Unicode, commas and formula prefixes in staff names.
- Test iOS/Android file download, desktop spreadsheet import and your actual provider mapping. Run `pnpm verify` for local checks; these do not execute PostgreSQL, prove RLS, or verify provider acceptance.
