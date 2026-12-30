# Structured content CMS rollout

The administration Publishing area now includes a structured editorial CMS for the public homepage, public About page, and app welcome message. It intentionally does not edit clinical or operational records, accounts, schedules, billing, service availability, inquiry logic, or arbitrary layout code.

## Deploy

1. Apply `supabase/migrations/20261211000000_content_cms.sql` after the payroll migration.
2. Confirm PostgREST reloads its schema cache.
3. Sign in with the existing active Orellis administrator account.
4. Open **Admin → Publishing → Website & app content**.
5. Save a private draft, reload it, preview the copy, check the review attestation, and publish one low-risk test revision.

The frontend has hardcoded fallbacks. It remains usable before the migration is applied, and an unpublished CMS document does not replace existing public copy.

## Security and content boundaries

- The admin RPCs require `orellis_is_admin()`.
- Drafts, history, and the media registry have RLS enabled with no direct client table grants.
- The anonymous RPC returns only published snapshots and media referenced by a published snapshot.
- Content is a fixed set of typed blocks and bounded text fields. Editors cannot add HTML, scripts, CSS, arbitrary database fields, or external links.
- Public React components render strings as inert text; they do not use `dangerouslySetInnerHTML`.
- Publication uses both a draft revision and live-content fingerprint to reject stale saves.
- Every publication creates an immutable history row. Restore copies history to a private draft and requires a separate reviewed publication.
- Image uploads are limited to JPEG, PNG, and WebP, up to 5 MB, under the dedicated `orellis-cms-media/editorial/` path. Descriptive alt text is required.
- The media bucket is public so published website images can load without a private session. Upload permission remains administrator-only. Do not upload patient, staff, credential, medical, or otherwise private images.
- File type and size controls are not malware scanning, image moderation, rights clearance, or consent verification. Administrators remain responsible for licensing, consent, accuracy, and privacy.

## Staging acceptance checks

Before production use:

1. Confirm anonymous callers cannot execute any admin CMS RPC or read CMS tables.
2. Confirm authenticated non-admin users cannot save, publish, restore, register, or upload CMS media.
3. Confirm anonymous callers receive only published snapshots from `orellis_public_cms`.
4. Confirm a private draft and an uploaded-but-unpublished image ID do not appear in the public RPC.
5. Attempt stale concurrent saves and verify the second save is rejected.
6. Publish two revisions, restore the first to draft, verify the live page stays on the second, then review and publish the restored draft as a new revision.
7. Test rejected executable, oversized, unsupported, and incorrectly named uploads.
8. Review responsive homepage, About page, image fallbacks, keyboard navigation, and app welcome rendering.
9. Confirm no public copy introduces unsupported clinical, credential, availability, response-time, booking, or compliance claims.

## Current managed scope

Managed blocks include homepage hero, services introduction, Orellis approach, Maryland coverage, workspace callout, About hero, story, final call to action, and app welcome content. Existing contact phone/email publishing remains available in the legacy contact editor below the CMS.

Service cards, FAQs, navigation, footer legal copy, divisions, standards, values, Maryland location data, inquiry safety text, and application workflows remain code-managed. This is deliberate: those areas contain stable design, safety, compliance, or operational logic and should be expanded only with another typed schema and review process—not with an unrestricted page builder.
