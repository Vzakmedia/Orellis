# Twilio trial diagnostic

Orellis includes an administrator-only diagnostic for the connected Twilio
Messaging Service. It is not an automatic patient-notification system.

## Server configuration

Configure these only as deployed Edge Function secrets:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_API_KEY_SID`
- `TWILIO_API_KEY_SECRET`
- `TWILIO_MESSAGING_SERVICE_SID`

The API Key SID and Secret must be a matching pair. Do not use `VITE_*`, commit
credentials, or expose the main Account Auth Token. If credentials appeared in a
screenshot, chat, browser bundle, or log, revoke them and create a new API key.
Redeploy `supabase/functions/server/index.tsx` from Make settings after setting or
rotating secrets.

## Trial-account test

1. In Twilio, add and verify a recipient phone number for the trial account.
2. Confirm the Messaging Service has a trial-capable sender and permits the
   recipient country.
3. Sign in as the Orellis administrator and verify MFA.
4. Open **Admin → Overview → Launch & automation readiness**.
5. Choose **Check Twilio connection**.
6. Enter the verified recipient in E.164 format, attest permission, and send the
   fixed test message.
7. Use **Check last message status**. Twilio accepting a message is not proof of
   delivery.

Trial messages can go only to Twilio-verified recipients and include Twilio trial
branding. Trial limits, geographic permissions, and sender restrictions still
apply.

## Before real notifications

Do not connect automatic care, arrival, staffing, or emergency alerts to this
diagnostic. Production messaging still requires approved message purposes and
templates, documented consent, STOP/HELP processing, suppression enforcement,
delivery-status callbacks, quiet hours, sender registration/A2P requirements,
minimal non-clinical content, retention and incident procedures, rate limiting,
idempotency, synthetic end-to-end tests, and legal/privacy review. The app is not
an emergency monitoring service; emergency instructions must continue to direct
users to 911.

## Signed webhooks

After applying `supabase/migrations/20261216000000_sms_governance.sql` and
redeploying the Edge Function, configure the Messaging Service with:

- Incoming message webhook:
  `https://YOUR_PROJECT.supabase.co/functions/v1/make-server-34b2ba1e/twilio/inbound`
- Delivery callbacks are attached automatically to governed sends and trial
  diagnostic messages:
  `https://YOUR_PROJECT.supabase.co/functions/v1/make-server-34b2ba1e/twilio/status`

Both endpoints reject requests without a valid `X-Twilio-Signature` generated
with the server-only `TWILIO_AUTH_TOKEN`. STOP-family keywords immediately add a
suppression and revoke matching purpose consents. START removes only a STOP
suppression when a prior consent record exists. HELP returns non-clinical support
guidance. Other inbound message bodies are not retained.

Production sending is fail-closed. It requires an active purpose-specific consent,
no suppression, an approved fixed template, recorded external A2P approval,
recorded organizational privacy approval, allowed quiet hours, available rate
capacity, a unique idempotency key, administrator MFA, and an explicit send action.
