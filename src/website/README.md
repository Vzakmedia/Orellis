# Orellis public website

The public site is intentionally separated from the care application's screens:

- `PublicWebsite.tsx`: responsive website, service pathways, Maryland coverage filter, FAQs, contact links, and app/agency entry points.
- `usePublicContent.ts`: anonymous read-only Supabase connection.
- `public-content.ts`: public response allowlist and email validation.
- `AboutPage.tsx` and `about-content.ts`: `/website/about`, with company story, divisions, operating standards, values, and inquiry links.
- `WebsiteChrome.tsx`: shared navigation/footer for Home and About, with cross-page section links.

The About page uses company-supplied descriptions. Business claims about insurance, employment, RN oversight, service scope, support hours, and regulatory standards must be reviewed and maintained by the agency; the page is not independent verification or certification. Platform text intentionally distinguishes recorded visits from GPS-verified EVV and does not promise automatic credential verification or packet delivery.

About-page assessment and staffing buttons link to `/website?inquiry=home-care#contact` and `/website?inquiry=facility-staffing#contact`. Only these two inquiry contexts are recognized. They show relevant guidance above the existing Supabase-published contact section; no submission, booking, email, or database write occurs. Unknown query values are ignored. About copy is code-managed, not a new CMS collection.

Visit `/website` (or `/website/`). The existing `/` app and `/agencies` workspace remain unchanged. `src/main.tsx` mounts the public website **outside BackendProvider**, so visiting it does not load private care records, start care subscriptions, or require authentication.

## Unified web and mobile workspace

Website workspace links open `/workspace`. This is an entry point into the existing authenticated app, not a second application or database. The app's existing role resolver chooses the authorized family, facility, care professional, or administrator workspace. `/`, `/family/*`, `/facility/*`, and direct demo routes continue to work.

At widths of 1024px and above, care role screens use `WorkspaceNavigation.tsx` with a desktop sidebar, web header, and wider content. Mobile bottom navigation is hidden only at that breakpoint. Below 1024px, the original mobile layout and bottom tabs remain in place. Resizing changes presentation without remounting the role screen, losing a draft, or opening another backend connection.

Web and mobile use the exact same `BackendProvider`, Supabase client, Auth storage key (`orellis-auth-session`), MFA gate, role-scoped queries, realtime subscriptions, RPC write actions, uploads, and visit synchronization. No records are copied, no policies are weakened, and no new database migration or secret is required. Cross-device sharing applies to persisted live records, not demo/local/session-only preferences. Other devices must sign in separately.

Existing app functions are available in both layouts, subject to their existing permissions and integration/deployment status. This change does not activate unconnected messaging, background GPS/geofencing, external payroll, payment processing, emergency monitoring, automatic staffing, or notification services. Existing demo-only actions remain demo-only.

Acceptance: check all five destinations for every care role at desktop and 320px mobile widths, resize with an unsaved draft, check modal keyboard handling, and verify live records with approved test accounts in two signed-in devices. Demo checks must not sign out a real user or fabricate live records.

## Shared backend

The website calls only the existing `orellis_public_content` RPC using the project's public anonymous key. It does not read clinical tables, use a service-role key, or access the visitor's saved authentication session. Public values are rendered as text, never remote HTML.

The RPC is provided by the existing `20261204000000_operations.sql` migration. Its deployment must be confirmed in the connected Supabase project; no new migration or secret is needed for this website.

An authorized Orellis administrator manages **Website & mobile app → website record**:
- Heading → public contact heading.
- Message / page copy → contact message.
- Public phone/email → phone and email links after validation.
- Published → controls whether the record is returned to public visitors.

The website refreshes these fields every 60 seconds while visible, on return to the tab, and via its Refresh button. Unpublishing removes the managed contact content on the next successful refresh. On network failure, old contact data is cleared and a visible fallback appears.

General service copy and FAQs currently live in code. They are not advertised as CMS-editable. Do not publish patient information in either public content channel.

## Homepage imagery and motion

`HomepageHero.tsx` and `homepage.css` provide the photographic navy/gold hero, decorative background motion, a functional workspace-link card, and hover treatments. Motion can be paused with the banner control, pauses while the document is hidden, and is disabled under `prefers-reduced-motion`. These classes are scoped to the website and do not restyle the mobile app.

Images are downloaded locally under `public/images/website/`; the site does not depend on expiring image URLs. `care-at-home.webp` is an AI-created illustrative lifestyle scene, explicitly labeled on the hero. The other images are stock photos from Unsplash: `photo-1559839734-2b71ea197ec2` and `photo-1576091160399-112ba8d25d1d`. None are represented as Orellis personnel, clients, testimonials, or proof of services. Replace with authorized agency photography when available. Every photo has descriptive alt text and a visible failure fallback.

## Contact and deployment limits

The phone link opens a device dialer, and the email link opens an email client. There is no contact submission database, booking, message delivery, monitoring, analytics, or automatic email sending. No contacts, licensing claims, testimonials, response-time guarantees, or service availability are fabricated.

This is a separate source folder and public route in the same Vite deployment—not yet a separately hosted domain or independent build. A dedicated website domain/hosting setup can be added later while retaining the same anonymous public Supabase RPC. Configure SPA rewrites to `index.html` for direct `/website` visits on any new host.
