# Orellis: existing six-table integration

## Deploying the Edge Function

Deploy the backend function from the repository root with the Supabase CLI. The
frontend is a separate static web build; do not upload it or paste the Edge
Function entry file alone into the Supabase editor. The function uses local
modules under both `supabase/functions/server` and `supabase/functions/_shared`.

```sh
npx supabase login
npx supabase functions deploy make-server-34b2ba1e --remote=YOUR_PROJECT_REF --use-api
```

Use the project reference from the intended project's Supabase Dashboard URL,
not an `srid_…` error reference. This command redeploys the named function only
and does not apply SQL migrations. Use staging first and apply missing migrations
separately in the documented order. Verify the deployment by opening
`https://YOUR_PROJECT_REF.supabase.co/functions/v1/make-server-34b2ba1e/health`.

If deployment fails, capture the CLI's full error block and the request
reference, with tokens and secrets redacted. If an older CLI does not recognize
`--remote`, check `npx supabase functions deploy --help`; older releases use
`--project-ref YOUR_PROJECT_REF`. If only a request reference
appears, include it and the time of the failed attempt in a Supabase support
request; the reference alone does not identify the cause.

## Administrator provider integrations

Apply `migrations/20270218000000_admin_provider_integrations.sql` after the
administrative role and Gusto migrations, then redeploy the existing
`make-server-34b2ba1e` Edge Function. No new environment secret is needed for
credentials entered in **Admin → Integrations**. Only a Platform Administrator
with a recent MFA challenge can add them. The browser receives status only;
Supabase Vault holds the credentials and the audit records only the provider.
Existing environment-based credentials are not replaced by this screen.

- **Checkr:** verifies read-only account access. Screening initiation, consent
  workflows, and results stay in Checkr.
- **Gusto:** save a sandbox or production OAuth client ID and client secret,
  register the exact callback URL in Gusto, and authorize the intended company
  in Payroll. A server-generated token encryption key is stored in Vault for
  app-managed credentials. Existing OAuth tokens continue using their legacy
  server key when that server configuration is present. Authorization enables
  the existing company and employee-mapping workflow, not payroll submission.
- **Resend:** the key must be able to check the verified `orellis.org` sending
  domain and send from it. Existing authorization, notice, and email governance
  rules still apply. Webhook signing secrets and scheduler setup are separate.
- **Stripe:** only test credentials and the existing read-only account check.
  No live payments are enabled. Additional providers need an explicit adapter.

Before rollout, verify on staging that non-Platform or stale-MFA sessions
cannot access the route; verify that status, audit, and logs do not contain
secret values. Test using a Checkr test key and a Gusto sandbox company. Never
paste provider credentials into commit messages, SQL downloads, or support chat.

## Five-minute EVV clock-out grace period

Apply `migrations/20270216000000_evv_clockout_grace_period.sql` after the
scheduled EVV and financial cutoff migrations. For facility and home-care
visits, automatic clock-out is eligible at the scheduled end (or approved
overtime end) plus five minutes, on the next scheduler run. Staff can still
sign and clock out with verified location while the visit is open. The
system records the original cutoff for auto-closed visits; the extra five
minutes do not increase payroll or billing. The cron schedule and existing
records are unchanged by the migration.

## Facility multi-staff shift posting

Apply `migrations/20270215000000_facility_multi_staff_shift_posting.sql` to
enable bulk live posting. From **Facility → Post Shift**, select the number of
staff per day, choose From and To dates, and toggle any days without coverage
needs to Skipped. One request inserts one independently claimable opening per
staff member per selected date. Batches are atomic and limited to a 31-day range,
20 staff per day, and 100 openings total. Existing role eligibility, contract
pricing, and notification rules still apply. Edit or cancel acts on one opening.

In staging, post three staff for a range of four upcoming days with one skipped.
Verify nine distinct opens on the eligible staff feed, none on the skipped day,
and that a claim removes only one opening and disallows the same clinician from
claiming an overlapping slot. Check that a manager cannot post to another
facility and that an invalid date or oversized request publishes nothing.

## Clear read notifications

Apply `migrations/20270217000000_clear_read_notifications.sql` after scoped
notification preferences. **Clear all read** removes read notices across the
signed-in account’s dashboards and General updates, including older notices
outside the current inbox page. It does not clear unread notices or affect
other accounts. Delivery and deduplication history are retained. Demo
dismissals are stored only in the current browser for that demo role.

## Notification sound choices

Apply `migrations/20270214000000_notification_sound_choices.sql` before publishing
the sound picker. Account-owned tone choices do not change notification targeting,
email settings, or the existing category sound opt-in. New shifts use Orellis
Signature when Schedule sound is enabled, unless the clinician selects a separate
shift sound or Silent. Hidden Schedule notices are still excluded by the existing
notification workspace.

Sounds use foreground browser audio after user interaction. This is not Web Push
or a native notification-channel change; audio while an app is closed, hidden, or
the device is asleep is not provided by foreground audio.

## Native new-shift push (preparation only)

The Capacitor apps provide **Notification sounds → Phone notifications** for
signed-in shift staff. This requests OS permission only; it does not register the
device or send an alert. There is no browser/PWA push. Native sounds are bundled
from the original foreground tone patterns (regenerate with
`node scripts/generate-native-notification-sounds.mjs`).

Before enabling delivery:

1. Configure a Firebase Android app for `org.orellis.care` and keep its
   `google-services.json` in `android/app/` out of source control. On iOS, enable
   Push Notifications for that bundle ID in Apple Developer and provision a
   matching profile. Set `CODE_SIGN_ENTITLEMENTS=App/Push.entitlements` and
   `ORELLIS_APS_ENVIRONMENT=development` for sandbox signing or `production`
   for production signing. Leave both settings unset in unconfigured builds.
2. Add authenticated, opt-in device enrollment and a service-only send queue
   before calling `registerNativePush`. Keep tokens out of logs and browser
   storage; refresh registrations and revoke them on sign-out, account changes,
   enrollment opt-out and permanent provider rejection.
3. Connect `deliverNativeShiftPush` only to a service-authorized worker. Supply
   short-lived FCM OAuth or APNs bearer tokens from server-only credentials.
   Atomically claim and deduplicate each notification/device pair; revalidate
   active account, current device consent, unread `NEW_SHIFT_POSTED` recipient
   notice, visible Schedule preferences, and that the non-demo shift is still
   eligible and open. Resolve shift tone from the account setting and expire
   before the shift starts. Handle retries and invalid-token retirement in the
   worker. There is no queue, credential loader, scheduler hook or public API
   for this scaffold.
4. Test sandbox delivery on physical devices when locked, foregrounded and
   ordinarily closed, including denied permission, silent settings and
   sign-out. OS settings and Focus modes can suppress delivery or sound.

## Care coordination inbox

Apply `migrations/20270213000000_care_coordinator_inbox.sql` before releasing this
feature. Signed-in families can send for a linked recipient and see only their
own submissions. Administrators need `communications.manage` (or platform
access) and an active session that satisfies MFA requirements. They can view and
mark items reviewed under **Admin → Messages → Care coordination inbox**.
The inbox is separate from public inquiries and does not send email, SMS, replies,
or booking confirmations.

Before enabling for real families, use synthetic accounts and messages: verify
linked submission, retry deduplication, family history, admin review, and denial
for anonymous users, unrelated families, and admins without communications access.

## Self-service profiles and evidence-backed manual verification

Apply `migrations/20261206000000_profiles_verification.sql` as **postgres**, after
all four earlier migrations. The SQL is downloadable inside the profile and
verification tools when setup is unavailable. The coding environment has not
applied it or tested authenticated database/storage writes.

### Profile settings

- Client/family Account, clinician Profile, and facility Billing now contain
  **Your profile settings → Edit profile & photo**.
- Active authenticated users can update only their own name, city/service area,
  phone, self-described title, short biography, and photo. Role, login email,
  approval status, W-2 status, patient/client care records, and verification
  decisions are not writable through this RPC.
- Pictures accept JPG/PNG/WebP up to 5 MB, are decoded/resized to 768px and
  re-encoded as JPEG to strip metadata, and are stored in private `profile-photos`.
  Storage paths are Auth-user scoped; reads follow existing authorized-profile
  visibility, with administrator access. URLs are signed for one hour and cached
  only in memory. There is no public photo bucket.
- Profile changes are revision-checked, logged in `admin_audit`, and refreshed
  into the shared profile/team state so names/photos update across headers and
  navigation. Replaced photos are removed after a successful save when possible.
  An orphan-cleanup failure is disclosed instead of reversing a successful save.
- Existing profile RLS also governs which affiliated people can see profile
  fields. Do not enter patient information or sensitive identity numbers in bios.
  Demo accounts do not mutate real profiles; the existing demo-photo tool remains
  a separately labeled browser-only feature.

### Provider verification: manual, not automated screening

No screening or license-verification service has been selected or connected.
**This version does not run criminal background checks, primary-source API
queries, identity checks, sanctions screening, or employment eligibility checks.**
It never represents a coordination request as clearance.

- Clinician Credentials includes private document submission with credential
  type, optional license/certificate number, future expiry, and agency-review
  acknowledgment. Uploads remain PENDING_REVIEW.
  Apply `20270211000000_credential_submission_types.sql` and
  `20270212000000_credential_review_statuses.sql` in order to the existing
  database. The first adds the picker's exact values; the second allows the
  statuses used by submission and review. Both preserve legacy values and
  leave existing rows, upload permissions, and evidence requirements unchanged.
  After applying, use a synthetic provider document to check that the submission
  enters `PENDING_REVIEW` and an authorized reviewer can record a decision.
- Providers can request credential review and see their own requests/feedback.
  Screening coordination requests are saved as AWAITING_SERVICE. The accompanying
  acknowledgment only asks the agency to make contact; it is not a legal screening
  disclosure/consent or authorization to order a consumer report.
- Admin → People & access → Credential reviews now has the verification desk:
  inspect private documents, record an actual issuing/primary source and HTTPS
  reference, record findings, and accept, reject, or request more information.
  Acceptance requires a non-expired credential and a private supporting document.
- A human acceptance records VERIFIED in the existing credentials schema and
  MANUALLY_REVIEWED on matching requests, never background-cleared. Source evidence
  is stored privately in `credential_review_evidence` and audit entries. The
  previous generic status editor cannot newly verify credentials without evidence.
  Existing historical VERIFIED rows are not retroactively claimed to have been
  rechecked; missing evidence remains visible.
- Owners cannot edit verification decisions or review evidence. Background
  requests cannot be marked cleared by this workflow.

To enable real screening, select a qualified vendor and packages, implement its
candidate-hosted disclosures/consent and applicable dispute/adverse-action
processes, configure server-side credentials, verify signed webhook results, and
keep raw reports away from client/family workspaces. Professional licenses need a
separate supported primary-source integration or documented human review.

Before real use, test cross-user profile-write/photo-read denial, stale edits,
image replacement/removal, private documents, expired credential rejection,
manual evidence/audit creation, owner review-status tampering denial, and all
four existing role experiences. TypeScript/build checks are not a security,
employment-screening, licensing, or healthcare compliance certification.

## Enterprise console and authentication administration

`/admin` now has a responsive desktop sidebar, Overview, People & access,
Operations, Publishing, Identity & security, and Audit. People includes a
paginated desktop directory, role/status/search filters, safe CSV export,
mobile cards, and side-panel editors. The four care/demo experiences keep their
existing mobile layouts. The admin sign-in page also has its own desktop layout.

### Required deployment (not executed by the coding environment)

1. Apply `migrations/20261205000000_auth_admin.sql` as **postgres**, after all three
   earlier migrations. It is downloadable from Identity & security.
2. Deploy the updated `supabase/functions/server/index.tsx` from **Make settings**.
   Its server-only environment needs the existing `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and the newly configured
   `ORELLIS_APP_URL` (published HTTPS app origin). Ensure that the configured value
   is available in the deployed edge function, not only the frontend environment.
   No service key is read or embedded by browser code.
3. In Supabase Auth, allow the exact `https://YOUR_APP/auth/complete` redirect URL.
   Configure production SMTP, email templates, sender identity, and rate limits.
   The server derives redirects from its trusted environment, never request input.
4. Sign in as the administrator, open Identity & security, enroll your own TOTP
   authenticator, and verify its code. Auth administration requires AAL2 with a
   TOTP/phone MFA proof from the last 15 minutes. Reverify after it expires.

### Working authentication paths once deployed

- Create a pending profile in People; choose it in Identity & security and submit
  **Send login invitation** with an identity-verification/support reason.
  Supabase sends the invitation. The server links its Auth user only to the
  matching pending profile; the administrator must still approve access.
  Existing linked accounts receive password recovery instead of a duplicate invite.
- **Send password-reset email** lets the selected user choose their own password
  at `/auth/complete`. Passwords, access tokens, and recovery links are never
  returned to administrators or stored in the activity log.
- **Review MFA factors** returns only sanitized factor metadata.
  **Remove lost factor** removes one selected factor after deliberate confirmation
  and identity review. Administrator/self override targets are prohibited.
  Removal neither enrolls a replacement nor immediately revokes existing JWTs.
- Administrators can change their own password after MFA verification.
  Users can visit `/account/security` to enroll their own authenticator and
  change their own password after verification. Factor enrollment is self-service,
  never generated by an administrator on another person's behalf.
- The authentication gate challenges enrolled users on sign-in. The migration
  also makes the clinical and administrator SQL helpers deny AAL1 access when
  the account has verified MFA factors; this is not a frontend-only gate.
- Auth administration revalidates the bearer token and administrator RPC on every
  request, checks profile/Auth email consistency, forbids protected admin recovery,
  reserves an audit request before acting, limits each actor to 30 requests per
  ten minutes, and records success/failure/partial outcomes.
  Request UUIDs are unique to prevent replay. Pending/partial outcomes require
  manual review before retrying, because Auth and Postgres are separate services.

The migration, edge-function runtime, real invitation delivery, recovery callback,
MFA enrollment/challenge/removal, and negative authorization scenarios must be
tested with synthetic users after deployment. TypeScript/Vite checks cover the
frontend, not the Deno deployment or production Supabase configuration. No claim
of production readiness or healthcare compliance is made.

## Agency operations expansion

Apply `migrations/20261204000000_operations.sql` **after both earlier migrations**.
It is also downloadable from the operations/people tools when operations setup
is unavailable. Run the complete file in SQL Editor with **Role: postgres**.
If `current_user` is `authenticated`, switch the editor role; do not change table
ownership or disable RLS. This environment has not executed these migrations.

People consolidates all account and person-management tools. Dedicated Operations
and Publishing sections hold scheduling and website/mobile publishing. Persistent management includes:
- Staff contact details, professional titles, and human-reviewed W-2 status.
  Add staff/family accounts and assign the four supported application roles in
  People → All accounts. Creating a profile does not create an Auth login or send an invitation.
- Client intake, family guardian relationships, addresses, service/payer fields,
  hourly rates, supervising RN, next visit, home-safety status, and archiving.
- Facility managers, facility type, payment terms, contracted rates, and archiving.
- Future home/facility shifts, rates, role-matched active clinician assignments,
  and cancellation. Started/completed visits are protected; overlapping confirmed
  assignments are rejected. OPEN/CANCELLED clears the assigned clinician.
- Private credential document downloads and human VERIFIED / REJECTED /
  PENDING_REVIEW decisions. Verification requires a future expiry date; this is
  not an automated primary-source licensing check.
- Public website content at `/website` and mobile welcome content on sign-in.
  Publication is explicit; unpublished content is not exposed by the public RPC.
  Contact phone/email are public display information, not messaging integrations.

The new RPCs check `orellis_is_admin()` on every call, whitelist writable fields,
reject stale record versions, and record changes atomically in `admin_audit`.
There are no browser direct-write grants for the new content table. Archived
clients/facilities preserve history; unresolved OPEN/CONFIRMED shifts block
archiving. No care notes, signatures, or EVV history can be overwritten here.
Public content must never include patient or confidential staff information.

External websites, app-store publishing, payroll, payments, and global Auth session
revocation remain outside this connection. The app does
not claim those integrations are working. Existing care screens retain their
current seeded-person mapping; this expansion is the agency-management interface,
not a rewrite of every client-facing screen for arbitrary new accounts.

Before production, execute synthetic-data tests for admin/non-admin access,
new-client creation, guardian/DON role validation, stale edit rejection,
assignment overlaps, immutable completed visits, archiving safeguards, private
document access, transactional audit entries, and published/unpublished public
content. TypeScript/build checks do not replace these database integration tests.
Role changes require reassigning existing client/facility/future-shift relationships.
Role changes during active EVV are blocked until the visit is finished. Emergency
access suspension remains available and continues to revoke clinical data access.

## Administrative workspace

Login → Administration (or `/admin`) provides a separate, live-only responsive
console, opening on People by default. It requires BOTH a
confirmed `vzakmedia@gmail.com` Supabase Auth account AND its active `admin` profile.
There is no administrator demo, hardcoded password, or client-side email-only bypass.

### One-place people management

The People tab contains All accounts, Clients & families, Provider partners,
Credential reviews, and Login identities. All accounts includes role-specific
add-person actions, name/email search, role and approval filters, account status,
email confirmation, last sign-in, role/access editing, and contact/staff-detail
editing. Pending approvals are a filter in this same directory, not a separate
workspace. Login identities provides the same account-editing actions.

Clients & families creates/edits care recipients and guardian links; a recipient
record is not a login. Provider partners creates/edits facility organizations,
managers, and contract rates; individual RN and CNA accounts remain in the shared
account directory. Contact editing opens the selected person's record directly
without making the administrator find them in another directory.

The directory reuses existing admin RPCs and operations persistence. Authentication
administration additionally requires the fourth migration and deployed server
function described above. Missing operations SQL still displays recovery controls.
Global session revocation remains in Supabase Authentication; no client-side
service-role key is introduced.

### One-time setup (must be done by the project owner)

1. In Supabase Authentication → Users, create or invite `vzakmedia@gmail.com`.
   Set its password securely in Supabase and confirm the email. Do not reuse a
   password disclosed in chat. Enable MFA before production where appropriate.
2. Run the six-table integration migration first, then
   `migrations/20261203000000_admin.sql`. The administrator sign-in sheet also
   downloads this second SQL file. It bootstraps only the allowlisted confirmed
   Auth email, without changing another person's linked Auth account.
3. Sign out and sign back in using Login → Administration. An existing different
   admin email is deliberately not accepted by this workspace.

The coding environment did NOT create the Auth user, set its password, execute
this SQL, or test authenticated admin writes. Existing clinical personas remain
unchanged. If no matching confirmed Auth user exists when the SQL is run, create
and confirm it, then rerun the administrator migration.

### Working administration operations

- Create a PENDING profile (not an Auth account; no invitation email is sent).
- Inspect sanitized linked/unlinked Auth identities, email confirmation, and last
  sign-in timestamps through the administrator-only database function.
- Link a profile to an existing Auth user only when its email matches. One Auth
  user cannot be assigned to multiple profiles.
- Set one of the four application roles and PENDING / ACTIVE / SUSPENDED status.
  ACTIVE requires an Auth link; Supabase handles email confirmation separately.
- Every create/update records a durable `admin_audit` row in the SAME transaction.
  Authenticated browser users cannot directly edit roles or audit rows.
- Admin profiles are protected against in-app relinking, demotion, or suspension.
- Existing profiles retain ACTIVE on initial migration to preserve the current
  app. New profiles default to PENDING. Review preexisting accounts at rollout.
- Suspension modifies the existing clinical authorization helpers to revoke data
  access even for already-issued JWTs. It does not delete the Auth identity or
  globally revoke Supabase sessions. Use Supabase Authentication for invitations,
  password reset, credential changes, MFA, session revocation, or deleting users.
- Role edits do not change client/facility assignments or verify credentials.
  Review assignments separately whenever changing someone's agency role.

Before production, test anonymous/non-admin RPC denial, non-allowlisted admin
denial, pending/suspended clinical read/write denial, profile/Auth email mismatch,
duplicate linking, protected admin edits, atomic audit creation, and all four
existing role logins. Neither a linked Supabase project nor this interface is a
healthcare security/compliance certification.

### Confirmed sign-in but no administration access

The auth page now distinguishes a valid Auth login from missing administrator
database setup. On a confirmed administrator session it checks
`orellis_is_admin()` first. A missing-function response specifically offers
`orellis-admin-setup.sql`, not the unrelated six-table download.

Run the complete administrator file in the **connected** project's SQL Editor.
If it reports an error, the transaction is not deployed; resolve that error first.
Then use **Check setup again** to reload authorization without another login.
This does not bootstrap or approve users from the browser or weaken the email,
confirmed-account, active-profile, or server-side authorization checks.

The browser now reads exactly `profiles`, `credentials`, `clients`, `facilities`,
`shifts`, and `evv_logs`. No `care_recipients`, `care_messages`, or
`user_preferences` tables are required. UI aliases in `src/lib/backend.tsx` map
these records to the existing mobile components; database column names are not renamed.

## Administrator deployment (not executed by this coding environment)

1. Review `migrations/20261202000000_orellis.sql`, also downloadable from Login →
   Administrator integration setup. This file now targets the supplied SIX-TABLE
   schema, not the earlier proposed schema. Do not run it on a different schema.
2. Back up the database and review constraints and policies. Run the SQL in Supabase
   SQL Editor. It adds EVV revision/signature/meal/family-ack fields and shift
   approval metadata, atomic write RPCs, RLS, private credential storage policies,
   and realtime publication membership. It preserves existing rows and seeded roles.
   It REPLACES existing policies on those six public tables; review agency-specific
   admin/service access before applying. It does not seed credentials or passwords.
   Duplicate `auth_user_id` links or multiple EVV rows per shift make the migration
   fail safely; reconcile duplicates first.
3. Link the four seeded profiles to real Auth accounts. Their profile IDs are NOT
   Auth user IDs. Inspect this read-only query:

```sql
select p.id, p.full_name, p.email, p.auth_user_id,
       u.id as matching_auth_user_id
from public.profiles p
left join auth.users u on lower(u.email) = lower(p.email)
where p.id in (
 '22222222-2222-2222-2222-222222222222',
 '33333333-3333-3333-3333-333333333333',
 '44444444-4444-4444-4444-444444444444',
 '55555555-5555-5555-5555-555555555555'
);
```

After verifying that each email belongs to the intended person, use Table Editor
to set each profile's `auth_user_id` to that person's Authentication User UID.
Do not overwrite the seeded `id` or set a shared password in frontend code.

4. Verify the relationship foreign keys:
   - Arthur (`aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`): `clients.guardian_id` =
     Eleanor's PROFILE ID `22222222-2222-2222-2222-222222222222`.
   - Chesapeake Ridge (`bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb`):
     `facilities.don_user_id` = Marcus's PROFILE ID
     `33333333-3333-3333-3333-333333333333`.
   - `shifts.assigned_staff_id` and `credentials.staff_id` also refer to PROFILE IDs.
   - Client care shifts must reference Arthur via `shifts.client_id`.
5. Configure Auth Site URL and exact published HTTPS callback URL. Magic links use
   PKCE: open them in the requesting browser. Configure actual SMTP as appropriate.
6. Review all existing storage policies; remove permissive legacy policies that
   expose `staff-credentials`. `credentials.file_url` is used as a PRIVATE OBJECT
   PATH, not a public URL. Legacy public URLs deliberately are not opened. Migrate
   their files into the private bucket using administrator tooling.

## Working data paths

- Login resolves `profiles.auth_user_id = auth.uid()`. Seeded account selectors
  assert the exact expected profile UUID; they are not authentication bypasses.
  Explicit offline sample previews remain isolated and never access clinical tables.
- Facility requests call `orellis_v2_post_shifts`, atomically inserting one row per
  date with `division = FACILITY`, the fixed facility ID, and `status = OPEN`.
  Facility contract bill rates are checked server-side. Agency-approved staff pay
  must be supplied, not invented. Urgency adds $4 to both pay and billing.
- Claims call `orellis_v2_claim_shift`: row lock, role match, date/overlap checks,
  then `assigned_staff_id` = authenticated PROFILE ID and `status = CONFIRMED`.
- EVV calls `orellis_v2_save_evv`: one log per shift, optimistic revision, server
  clock-in/out/signature timestamps, ADLs, vitals, notes, signature image, recorded
  meal deduction, and atomic `COMPLETED` shift transition. A live EVV remains a
  `CONFIRMED` shift until completion; its open log drives the active UI status.
  Simulated GPS is never written as verified coordinates.
- Facility approval calls `orellis_v2_approve_shift`, checks facility ownership and
  a completed signed log, then records `APPROVED`, approval time, reviewer, and note.
- Family reads authorized Arthur shifts/logs, saved tasks/vitals/signatures, and
  `clients.next_rn_supervisory_visit` / `supervising_rn_name`.
- Realtime subscriptions cover all six tables with focus/online and 15s fallback
  reconciliation. Realtime needs successful SQL publication setup and working RLS.
- Live clinical data is held in memory and Supabase, not custom localStorage.
  The SDK stores the Auth session. Ancillary preferences not represented in the
  six-table schema are explicitly session-only. Care messaging and actual invoices
  do not exist in this schema; live screens disclose this instead of inventing rows.

## Required verification before real use

No production SQL execution tool or test-user credentials were available to the
coding agent. Migration execution, authenticated writes, uploads, cross-device
realtime delivery, and negative access-control tests are NOT verified.

Using synthetic data, test:
1. Four distinct Auth accounts resolve to the four seeded profiles. Wrong account
   selection fails; profile role/link changes are not possible from the client.
2. Marcus posts a future RN shift; David sees it. Concurrent claims allow one
   winner; Eleanor/Amara cannot claim an RN shift or see unrelated facility data.
3. David completes an assigned shift; Marcus sees the saved EVV and can approve it.
   Another facility's DON cannot approve it. Clinicians cannot approve themselves.
4. Amara clocks in for Arthur; Eleanor sees ADLs, vitals, and signature changes on
   another device. Unrelated families cannot read Arthur or staff documents.
5. Two-device concurrent EVV editing detects revision conflicts; completed visits
   cannot be overwritten. Active meal breaks block completion.
6. Private PDF/JPG/PNG upload, expiration, pending review, authorized download,
   and anonymous/unassigned denial. Uploading never marks a credential VERIFIED.
7. Confirm all check constraints accept `PENDING_REVIEW`, `COMPLETED`, `APPROVED`,
   and `FACILITY` as specified. Existing check constraints are not silently weakened.

No real dispatch calls/SMS, payroll, payments, primary-source license checks,
LTSSMaryland submission, or compliance certification are provided. Use synthetic
data until the agency completes its security, healthcare privacy, and BAA review.

## Demo access and owner photos

Four fictional, AI-generated demo portraits are bundled permanently in
`public/images/demo-{eleanor,marcus,amara,david}.png`. They are used consistently in
the demo role selector, headers, profile cards, roster, and bottom navigation.
They are labeled as generated demo portraits in image alternative text and title.
Owner-uploaded demo photos override these defaults. Live authenticated accounts
never fall back to a generated face; their actual authorized avatar takes priority.

- Login → Explore Demo Accounts opens four password-free, offline sample roles.
  Their selected role survives page refresh in the same tab. Switch account exits
  the sample workspace. Real account links are separate and still require Auth.
- Obsolete selected-role sessionStorage values no longer preselect or block login.
  Auth initialization callbacks cannot replace an explicitly selected demo.
- All role headers, clinician home/profile cards, family caregiver portraits, and
  facility roster cards use the shared Avatar component. Generated caregiver
  portraits are no longer used as owner photographs.
- The current supplied six-table schema has no avatar column. If administrators
  have added `avatar_url`, `photo_url`, `profile_image_url`, or `image_url` to
  profiles, authorized reads automatically use it. The current Auth user's
  `avatar_url` / `picture` metadata is also supported. Only HTTPS image URLs are
  accepted for live profile photos; no public storage bucket is created.
- No actual owner portrait attachments were available during this editing turn.
  Demo cards provide “Add owner’s photo to demo”: JPEG/PNG/WebP up to 5 MB is
  resized locally and stored only in that browser, consistently keyed by person.
  These photos do not upload to Supabase and are not used to impersonate live users.
  For live shared avatars, an administrator must link actual owner-approved image
  URLs in an existing supported profile field. Missing or broken photos show an
  accessible SVG identity fallback, never an unrelated/generated face.
