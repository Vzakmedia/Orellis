# Maryland locations and agency calling

## Implemented behavior
- 45 public community-center references cover 23 counties and Baltimore City. These are approximate planning points, not client addresses or proof of statewide staffing availability.
- Caregiver shift filters share region/county/community state. Sample shifts are fictional. Live record locations are not overwritten.
- Location tools appear on clinician Shifts, family Schedule, facility Overview, and live/demo agency Overview. Agency directory records are not geocoded or altered.
- Google Maps and Places load only after an explicit enable action. Browser GPS requires a separate one-time permission action. Neither changes EVV records.
- Routes require separate sharing consent, a confirmed authenticated user, MFA when enrolled, and an RLS-visible active clinical profile or agency membership. Only origin coordinates and a community name or Google place ID are accepted; clinical metadata is rejected.
- Coordinates, selected addresses, and route responses remain in the current component's memory. Clearing/unmounting removes them from that view. Google has its own data handling and retention policies.
- Live support opens a `tel:` link using the valid US phone published in mobile agency content (website content is the fallback). It does not use a telephony provider, record a call, submit an incident, or confirm an answer. Demo support remains simulated.

## Deployment and configuration
1. Enable Google Maps JavaScript API, Places API (New), and Routes API in the intended Google Cloud project. Configure billing, budgets/alerts and hard API quotas before public launch.
2. Configure `VITE_GOOGLE_MAPS_API_KEY` as a public browser key restricted to the approved preview/published website origins and Maps JavaScript/Places APIs. Rebuild after setting it.
3. Configure `GOOGLE_MAPS_SERVER_API_KEY` only as a private edge-function secret, restricted to Places and Routes. Never expose it in a VITE variable. Make sure the previously collected server secret is available to the deployed Supabase runtime.
4. Deploy `make-server-34b2ba1e` again from Make settings to include `locations.ts`, its shared registry, and its index route. Existing Supabase URL/anon key and earlier auth/agency migrations are prerequisites. This feature needs no new database migration.
5. As an authorized administrator, open Website & mobile app, enter the agency-authorized US support number in the mobile or website content record, and publish. Verify it on a real phone; publication is not proof of availability or 24/7 coverage.
6. Complete the agency's security/privacy and compliance review before PHI use. Do not put patient names, care details or unauthorized private service addresses into Google searches.

The route limiter is per-instance (8 requests per user per minute), not a durable/global quota. Use provider project quotas and infrastructure-level abuse controls. No HIPAA, BAA, anti-spoofing, EVV compliance, background tracking, or verified geofence claims are made.

## Acceptance checks
- Run `pnpm exec tsc --noEmit`, `pnpm test:billing`, `pnpm test:locations`, and `pnpm build`.
- In caregiver demos, filter each region and county; reset; switch between available and confirmed shifts. Unknown live towns must remain in unfiltered results.
- No Google scripts should load before opt-in. Test denied GPS, unsupported geolocation, offline Maps, invalid/out-of-state Places, expired GPS, denied consent, expired auth and route timeout/error fallbacks.
- With a reviewed test account after edge deployment, separately verify Maps loading, a Maryland Places selection and a consented Routes response. Demo route requests must stay disabled.
- In live support, check missing/unavailable/unpublished/invalid contact fallbacks and a real device's dialer. A dialer opening is not a completed call.
- Test desktop/mobile keyboard navigation and narrow layouts without submitting real patient data.

Google project configuration, live API calls, telephony availability and edge deployment are not verified by the automated build/tests.
