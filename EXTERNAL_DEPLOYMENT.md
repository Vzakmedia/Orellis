# Hostinger and mobile internal distribution

This rollout changes where the static web build is served and prepares a native
container for internal testing. Keep the existing Supabase project and Edge
Functions, Auth configuration, existing domain, and operating restrictions.
No public store submission, DNS cutover, live clinical change, or new provider
activation is authorized by these instructions.

## Hostinger preview, then separately approved cutover

1. Use the Hostinger web hosting plan to create a **separate preview site** with
   its own document root, HTTPS and `.htaccess` support. Do not overwrite the
   current host or change `www` or apex DNS. If a preview requires Auth changes,
   restrict this phase to the public route checks. Do not use live records or
   expand the production Auth allowlist to a temporary host.
2. Run `pnpm prepare:hostinger`. Upload the **contents** of `build/distribution/hostinger/`
   into the preview document root using hPanel File Manager. Include the hidden
   `.htaccess` (show hidden files in the file manager). Never upload the project
   source, environment files, migrations, repository metadata, or native folder.
   The output contains only static web assets. No Node server is needed on Hostinger.
3. Run `pnpm verify:live --origin https://YOUR-PREVIEW-HOST` using the preview's
   real HTTPS origin, without a path. Canonicals still point to `www.orellis.org`.
   The checks expect clean routes to return 200 with no redirects, an unknown
   `/website/` route to return the branded 404 with HTTP 404, and indexing to
   stay blocked. Inspect static JS loading, security headers, and the legacy
   `/website/sms-consent` redirect on the real host. If the plan ignores
   `.htaccess` or redirects generated paths to trailing slashes, stop before DNS.
4. Before a separately approved cutover, record the existing apex and `www` DNS
   targets and rollback steps. Perform the cutover in hPanel/DNS with the
   existing canonical domain and TLS; leave mail records (MX, SPF, DKIM, DMARC)
   intact. Confirm apex and HTTP redirect to canonical HTTPS, rerun
   `pnpm verify:live`, and verify approved existing login flows on the canonical
   origin using designated non-clinical evidence. No broad SPA catch-all: unknown
   public routes must remain HTTP 404. Keep the previous release available for
   rollback until acceptance.

## Native iOS and Android internal builds

The Capacitor container starts at the existing workspace using bundled web
assets, not a remote live website shell. It keeps the existing login gate and
does not add push, offline data caching, any new location permission, or a
native sign-in callback.

The native build shows the Orellis emblem on the system launch screen, then
uses the existing ribbon animation while the workspace opens. On devices with
reduced motion enabled it uses the still emblem without a timed hold. The
website build keeps its standard startup and receives no app launch overlay.

1. Use Node 22+ and the project's pnpm version. The native projects use the
   approved permanent identifier **`org.orellis.care`**. In the company's
   [Apple Developer account](https://developer.apple.com/account/), register
   that explicit Bundle ID and use it when creating the app in
   [App Store Connect](https://appstoreconnect.apple.com/). In the company's
   [Google Play Console](https://play.google.com/console/), create the app;
   its first Android App Bundle will use that package name. If either ID is
   already assigned outside the organization, stop rather than uploading.
2. Both native projects are included. Prepare and sync their web assets:
   ```sh
   pnpm install --frozen-lockfile
   pnpm prepare:mobile
   pnpm exec cap sync
   ```
   Do not rerun `cap add`. On subsequent builds, rerun `pnpm prepare:mobile`
   then `pnpm exec cap sync`. If the approved web emblem changes, update the
   native launcher and splash assets with `node scripts/brand-native-assets.mjs`
   on a machine with ImageMagick.
3. On macOS with a supported Xcode toolchain, open `pnpm exec cap open ios`,
   choose the organization signing team, configure icons and build number, and
   archive for **TestFlight internal testing**. On a supported Android Studio,
   JVM and Android SDK, use `pnpm exec cap open android`, configure icons and
   version code, and generate a signed Android App Bundle for **Play Console
   internal testing**. Keep signing keys and credentials out of the repository.
   The native defaults are version **1.0**, build **1** on both platforms.
   Keep distribution limited to invited internal testers; don't promote the
   release to a public track.
   To generate upload files from a signed build workstation:
   - **iOS:** In Xcode, configure the Apple team, distribution certificate and
     provisioning for `org.orellis.care` first. Set `ORELLIS_APPLE_TEAM_ID` locally
     and run `pnpm build:store:ios` on macOS. The signed `.ipa` is exported to
     `build/store/ios/export/`. Upload with Transporter or Xcode and select
     TestFlight internal distribution. Move old output before running again.
   - **Android:** In the local, git-ignored `android/keystore.properties`,
     configure `storeFile`, `storePassword`, `keyAlias`, and `keyPassword` for
     the organization's Play upload key. Prefer an absolute path outside the
     repo for `storeFile`. With the Android SDK and JDK available on macOS or
     Linux, run `pnpm build:store:android`; on Windows, use Android Studio's
     signed bundle wizard. The CLI checks signing before placing
     `orellis-release.aab` in `build/store/android/`. Upload to Play Console's
     internal track. Do not paste signing material into chat.
   - Increment both build numbers before reusing a store record that already
     accepted build 1. Neither command uploads anything.
4. Before distributing even an internal build, verify on real devices:
   cold start, sign-in and sign-out with dedicated non-clinical accounts,
   session expiry, authenticator prompts, navigation and Android back behavior,
   accessibility, and reconnect behavior. The web PWA prompt and service worker
   are not used in the native shell. Do not assume HTTPS email invites,
   password resets, or OAuth callbacks will reopen the native app:
   account links may open in the browser, and trusted native link handling and
   Auth allowlists require a separate reviewed implementation and tests.
   Check the actual WebView origins against existing backend policies; if
   blocked, stop and review rather than loosening production CORS or Auth.
5. Do not enable or exercise clinical location, EVV, files, or messaging in these
   initial builds. Verify disconnected behavior without real records; there is
   no offline clinical workflow. Complete app privacy disclosures, Android Data
   Safety, permission and account-management review, and store review readiness
   separately before public distribution. Internal testing is not certification.
