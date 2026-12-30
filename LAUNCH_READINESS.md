# Orellis launch gates

This repository provides a responsive website and mobile web app. An install manifest is not an App Store or Google Play release. Source implementation, successful builds, and database RPC checks are not production or clinical certification.

## Local verification

Run `pnpm verify`: TypeScript, every `tests/*.test.mjs` test, the production build, and a check of the generated route documents, SEO, and asset references. Source-contract tests do not exercise deployed RLS or third-party delivery.

`pnpm verify:live` is a separate, opt-in check of the current public HTTP responses on `www.orellis.org`. It uses only unauthenticated GETs to fixed routes, follows no redirects, runs no browser code, and does not write or send anything. A failure is a host or release mismatch to investigate; a pass is not evidence that authentication, access controls, backups, or email delivery work.

The application entry point includes a render-error recovery screen and browser connectivity notices. A browser “online” event does not prove backend reachability. These notices do not implement offline synchronization, queue mutations, or persist clinical data. The error boundary does not catch every asynchronous or event-handler error; individual workflows must still report failures.

## Current external blockers

- Make has reported its 4 KB environment-variable storage limit. Resolve capacity before adding credentials; never shorten secrets, put private keys in `VITE_*`, or commit credentials.
- Replace Twilio credentials exposed in screenshots. The administrator-only trial diagnostic and governed messaging subsystem use server-only credentials after Edge redeployment. The governed path stores purpose-specific consent evidence, enforces STOP suppressions, responds safely to HELP/START, validates signed inbound and delivery callbacks, applies quiet hours and rate limits, uses unique idempotency keys, and permits only reviewed fixed non-clinical templates. Production sending remains disabled until actual external A2P/sender approval and organizational privacy approval are recorded. Those approvals, webhook deployment, carrier delivery, policy correctness, and end-to-end production testing remain launch gates.
- Resend is implemented for bounded website inquiries and manually controlled operational email while Hostinger remains the DNS host. Apply both email migrations, verify the domain in Resend through Hostinger DNS, configure Resend SMTP separately in Supabase Auth, redeploy the Edge Function, and test with non-clinical accounts. API acceptance is not inbox delivery; event processing requires a signed Resend webhook.
- Firebase configuration alone does not enable push. Permission UX, service worker, scoped subscription storage, server delivery, token cleanup, and device testing remain required.
- Select a license-verification provider with permitted API access and Maryland RN/CNA coverage. Human approval remains necessary; do not infer verification from uploaded evidence alone.
- Name the payroll provider and confirm API access, employee mappings, approved-hours policy, and sandbox scope. No payroll submission, tax filing, or payouts are enabled by this checklist.

## Deployment acceptance

1. The owner reports the onboarding SQL is applied. Re-run the authorized Admin readiness probes and verify Edge redeployment separately; do not assume either from the local build.
2. Follow `ADMIN_ONBOARDING_SETUP.md` with dedicated non-clinical test accounts. Test temporary-password replacement, invitation/reset delivery, MFA, approval, suspension, and recovery.
3. Test negative access: anonymous, wrong role, unassigned record, another facility/organization, pending/suspended user, stale MFA. Test direct API requests, not just hidden UI.
4. Validate scheduling, shift changes, cancellation, time entry, manual credential review, assignments, and audit history across the four care roles. Check concurrent changes and failed/repeated submissions.
5. Verify publishing drafts remain private; publish/unpublish and stale edits behave correctly on two devices.
6. Validate custom HTTPS domain, Auth redirect allowlist, SMTP sender authentication, public contact details, emergency guidance, privacy notice, terms, and support ownership.
7. Test keyboard navigation, screen reader flows, large text, reduced motion, small screens, iOS Safari and Android Chrome. Test denied permissions, offline/reconnect, expired sessions, and failed media.
8. Confirm database backup/restore, incident response, access reviews, retention/deletion rules, vendor agreements, and independent privacy/security review before real sensitive data.
9. Review Stripe mode and payment flows separately. Existing test-mode billing is not permission to enable live charging.

## Production infrastructure verification

The following are read-only observations or release checks; none authorizes a DNS, hosting, Supabase, payment or analytics change.

| Area | Observed | Still required |
| --- | --- | --- |
| Domain and TLS | The HTTPS `www.orellis.org` endpoint responded successfully. HTTPS on the apex redirected to `www`; HTTP on `www` redirected to HTTPS. The sampled HTTPS responses included HSTS. The current host returned HTTP 404 with `noindex` for a missing public path. | Confirm DNS and certificate ownership, renewal alerts, and HTTPS redirects and security headers across public and private paths after any release. Check for mixed content on real devices. |
| Search routing | Sampled live home, About, workspace and demo documents served `noindex`. The host served `robots.txt` with `Disallow: /` and returned the sitemap. | Keep indexing disabled until separately approved. Verify titles, canonicals, social previews, sitemap and direct 404 status against the release build, not just the current site. |
| Environment and backend | The frontend references an existing Supabase project. No isolated staging project has been provided. The local build does not prove deployed access controls or environment configuration. | Inventory required variable **names** and owners in Make and Supabase; never copy values into documentation or browser variables. Verify separate staging IDs, Auth origins, JWT/MFA checks, cross-user and cross-facility access, and storage rules with fictional accounts. |
| Errors and monitoring | The app has a local recovery boundary; no remote error collector was verified. | Choose owners, alert destinations, retention and escalation. Test sanitized alerts, excluding identities, location, medical data, tokens, request bodies and query strings from telemetry. |
| Backups and recovery | Backup settings, retention and usable restores were not verified. | Confirm backup coverage and retention, set recovery objectives, and prove a restore into an isolated environment before production reliance. Include private media and configuration in the recovery plan. |
| Transactional email | Source supports Resend and Supabase Auth email. Branded delivery, domain authentication and mailbox delivery were not tested. | Verify sender/reply-to, SPF, DKIM and DMARC; test branded invite/reset templates, bounces and deliveries with staging accounts only. Do not enable scheduled sending as part of this check. |
| Analytics | No analytics is configured in the checked-in site settings. | If separately approved, restrict analytics to public marketing pages and collect only necessary aggregate events. Exclude workspace routes, identifiers, form fields and URL query strings; review consent, disclosure, access and retention before enabling it. |

### Acceptance on an existing live site

A second hosted Supabase project is not required to check the public site or review existing provider settings. Start with read-only checks: confirm backup coverage and retention in the Supabase dashboard, look for successful recent backups, check monitoring ownership and alert destinations, and verify the sender domain and template previews in the email provider dashboard. Record results and any missing evidence; do not copy secrets or patient data into tickets or logs.

Use existing authorized evidence where available. For any new exercise that creates records, changes access, sends email, injects failures, or restores data, agree on the exact scope first and use a disposable isolated environment or a local synthetic fixture. Do not restore backups over the live project or use real clinical records in a rehearsal.

1. **Access:** Run positive and negative tests for each role, including unrelated families, clinicians and facilities, disabled users and administrators without the needed permission or recent MFA. Check direct reads and writes, storage, realtime and exports using the intended credentials for each role. A hidden button is not evidence of authorization.
2. **Recovery:** Record the agreed recovery point and recovery time goals. Create a synthetic fixture and restore its backup into a separate test destination. Verify record counts, private media access, policies and configuration; capture elapsed time and document any missing data or dependencies.
3. **Monitoring:** Generate one sanitized test failure in staging and confirm the alert reaches the designated owner. Inspect the payload and verify that user identities, tokens, medical information and sensitive URL parameters are absent. Record the notification and escalation path without enabling unaudited telemetry.
4. **Email:** Use a test mailbox to validate the sender, branded invitation and password-reset templates, links back to staging, and successful recovery. Check alignment and delivery using the received message headers. Leave live email and scheduled workflows unchanged.
5. **Accessibility:** In a foreground browser, use Tab, Shift+Tab and Escape through the skip link, mobile menu, demo chooser and enquiry form. Confirm focus stays visible and returns correctly. Repeat with a screen reader, reduced motion, and enlarged text; preview-driven focus events and semantic markup are not a substitute for this check.

## Search launch (separate approval)

- The public app overview is at `/website/app`. The web app is accessed in a browser; this is not app-store optimization or an app-store release.
- Leave `.figma/make/site.json` → `robots.index` set to `false` until search launch is approved. Then set it to `true` for a production build served only on `https://www.orellis.org`. Do not reuse that build on preview domains.
- Configure the host to serve each generated `index.html` for its matching public path (including the extensionless URL), and use `app-shell.html` for nested workspace routes that need SPA fallback. Do not serve the homepage HTML as the general fallback. For private and callback requests, including the root OAuth `?code=…` callback, set `X-Robots-Tag: noindex, nofollow` at the host where supported. `noindex` is not access control.
- The build now emits private `index.html` documents for the existing account setup and security routes, agency and admin entry points, and all current family and facility tabs. These serve the same client app and authorization logic, with no public canonical or social tags. After approved publication, verify direct loads and refreshes return HTTP 200, while a missing public page still returns HTTP 404. Recheck `pnpm verify:live` rather than assuming the host maps the new files.
- For unmatched `/website/*` URLs, serve the generated `404.html` as the error body with HTTP status `404`, after applying known routes and the legacy SMS consent redirect. The Make preview tests the rendered page only; verify the hosted status separately before launch.
- Before submitting the sitemap, check raw HTTP responses on the canonical domain: correct page-specific title, canonical, and sharing tags for public pages; noindex on workspaces, demos, and callbacks; and the expected `robots.txt` and `sitemap.xml`. If the host ignores route-specific HTML, fix its routing before enabling indexing.
- After approval, verify domain ownership in Google Search Console, submit `/sitemap.xml`, and inspect the canonical homepage and app overview URLs. Confirm the crawler sees rendered main content and monitor indexing. No Search Console integration or submission is performed by the app.

## Release decision

Maintain test evidence, owners, dates, and unresolved defects outside this static document in the team's controlled release process. No automatic “launch ready” status is derived from this checklist. Do not release clinical workflows until the responsible organization signs off on operational, legal, privacy, and security requirements.
