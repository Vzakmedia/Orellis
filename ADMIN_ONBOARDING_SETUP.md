# Admin onboarding and publishing rollout

## Deployment order

1. Back up the database and review all earlier Orellis migrations.
2. Apply `supabase/migrations/20261209000000_admin_onboarding.sql` as postgres after the earlier migrations. It adds protected password-onboarding state, an Auth password-update trigger, an extended admin account summary, and private publication drafts. Do not disable RLS.
3. Redeploy the existing Supabase Edge function from Make settings. The updated `admin-auth` route uses the existing server environment variables; never expose its service-role key to the browser.
4. Confirm `ORELLIS_APP_URL` is the trusted published HTTPS origin and allow `/auth/complete` in Supabase Auth redirects. Configure SMTP and its sending-domain records.
5. Verify the database checks under Admin → Overview. These are RPC checks, not proof of Edge deployment, email delivery, or clinical readiness.
6. Complete the acceptance tests below with a dedicated non-clinical test account before using real personal information.

## User onboarding

- Admin → People → add an account opens contact/role capture followed by login provisioning.
- Capture full name, email, phone and actual city. A pending profile is committed before Auth provisioning so failures are recoverable.
- Invitation mode submits an email through Supabase. The user chooses a password through the secure link. Delivery is not guaranteed.
- Temporary-password mode requires the administrator to verify identity and email ownership and arrange a separate secure handoff. The endpoint marks email as administratively confirmed based on that attestation; this is not proof of a user-clicked verification email.
- A temporary password must be 16–128 characters with upper/lowercase, number, symbol, and no whitespace. It is sent via HTTPS to Supabase Auth, never stored in profile fields, audit payloads, browser storage, or returned in API responses. The form clears it after submission.
- The new identity receives a server-controlled `app_metadata.orellis_onboarding` marker. A private database table is authoritative; user-editable metadata cannot clear onboarding.
- Protected clinical/agency helpers reject access while password setup is outstanding, even if the profile is approved early. An `auth.users.encrypted_password` update trigger records completion. The UI checks this completion before proceeding.
- Users must choose their own password (12+ characters). Supabase password policy and breached-password protection should also be configured. Password history/reuse prevention and automatic temporary-password expiration are not implemented here.
- Contact/password setup does not approve agency access, verify professional credentials, assign care recipients, or create facility relationships. Review and activate the linked profile separately.
- Provisioning requires a root administrator's fresh MFA (15 minutes), confirmed identity, and a support reason. It is rate-limited and audited through the existing endpoint.
- If Auth creation succeeds but linking/state/audit finalization fails, review the partial record and unlinked identity before retrying. Do not create duplicate profiles or blindly repeat operations.
- Existing accounts cannot have their password overwritten with this provisioning action. Use the password-reset workflow instead. Root/admin accounts remain protected.
- No SMS, email containing a temporary password, or automatic access approval is added.

## Website and app publishing

- Admin → Publishing loads existing website/mobile records and private drafts.
- Save draft does not alter the published public content.
- Publish requires review. Selecting both channels writes the same heading, message, phone and email to both in one transaction.
- Draft revision and live-record version checks reject stale overwrites. The existing channel editor remains available for unpublishing and legacy maintenance.
- Public readers still use the existing anonymous allowlisted RPC. Drafts and administrative records are not exposed by that RPC.
- Website contact, app welcome and support information refresh on focus/visibility and about every 60 seconds while visible. This is polling, not notification delivery.
- This editor does **not** turn the whole marketing site into a CMS. Homepage/About editorial sections, imagery, services and layout remain code-managed. No publishing scheduler, full revision rollback, or localization is implemented.

## Acceptance tests required on the deployed backend

1. Reject anonymous/non-admin provisioning and stale/unverified MFA.
2. Create a pending contact; verify phone, city and role in People.
3. Provision a temporary login; verify no password appears in audit/database profile/public responses.
4. Approve the profile early in a test environment and confirm clinical reads/writes remain denied until password replacement.
5. Sign in as the new user, change the password, verify the private state clears and a still-pending profile remains unable to open clinical data.
6. Approve the correct role, then confirm only assigned data is accessible.
7. Test invitation/password-reset email delivery, allowed redirects, suspension, MFA recovery and partial-failure handling.
8. Save a draft and confirm public content does not change. Publish both channels and check both devices. Edit from two sessions and verify stale saves fail.
9. Unpublish through existing channel tools and check the public fallback.

## Automation boundaries

Existing scheduling, credential review, billing, access approvals and audit tools are retained. No automatic license/background checks, GPS-verified EVV, payroll tax filing, SMS/push delivery, reminder queue, or live Stripe activation is introduced. Add and verify each provider integration separately. Source checks do not replace deployed integration tests, a privacy/security review, or compliance certification.
