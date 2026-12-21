# Uchiva

<img src="apps/web/public/uchiva.png" alt="Uchiva logo" width="64" height="64">

**Play. Score. Achieve.**

Uchiva (yoo-CHEE-vah) is an open-source platform for sports scoring, match tracking, and competition management on web and native phone and watch apps. Table tennis is the first supported sport. The name draws on the shape shared by a Japanese handheld fan and a table tennis paddle, and the English word “achieve.”

[![CI](https://github.com/vitaliihonta/uchiva/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/vitaliihonta/uchiva/actions/workflows/ci.yml)
[![License: BSD 3-Clause](https://img.shields.io/badge/license-BSD_3--Clause-blue)](LICENSE)
[![React](https://img.shields.io/badge/React-web-61DAFB?logo=react&logoColor=61DAFB)](apps/web)
[![NestJS](https://img.shields.io/badge/NestJS-API-E0234E?logo=nestjs&logoColor=E0234E)](apps/backend)
[![Kotlin](https://img.shields.io/badge/Kotlin-Android-7F52FF?logo=kotlin&logoColor=7F52FF)](apps/android)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-hosting-F38020?logo=cloudflare&logoColor=F38020)](wrangler.jsonc)

Create a competition, invite players, and follow live scores on your phone or in a browser. Score by touch on a paired Wear OS watch or try the iPhone and Apple Watch apps from source. Game history supports scoring corrections and rematches.

See the [public showcase](https://uchiva.vhonta.dev/about) for screenshots and features. Playing on the hosted instance requires a Cloudflare Access invitation. See [local development](#backend-and-web) and [self-hosting](#private-cloudflare-deployment) to run your own instance.

| Path                                         | Project                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [`apps/web`](apps/web)                       | Responsive dashboard with React, Vite, React Router, TanStack Query, Tailwind CSS, and shadcn/ui |
| [`apps/backend`](apps/backend)               | NestJS API shared by the web and native phone apps                                               |
| [`apps/android/mobile`](apps/android/mobile) | Android phone app in Kotlin and Jetpack Compose                                                  |
| [`apps/android/wear`](apps/android/wear)     | Wear OS app in Kotlin and Compose for Wear OS                                                    |
| [`apps/apple`](apps/apple)                   | iPhone and paired Apple Watch apps in SwiftUI                                                    |
| [`deploy`](deploy)                           | Cloudflare Worker and D1 migrations, with R2 for avatars                                         |

See [Architecture](ARCHITECTURE.md) for the data flow and [OpenSpec](openspec/specs) for product requirements.

## iPhone and Apple Watch

Open [the Apple project](apps/apple/Uchiva.xcodeproj) in Xcode. Use the **Uchiva** scheme for iPhone and **UchivaWatch** for Apple Watch. The Apple apps are available as source builds. See the [Apple development and release guide](apps/apple/README.md) to pair devices, configure the iPhone OAuth callback, and verify a staging match.

## Backend and web

Use Node.js 26.13.1 and npm 11.20.0. Open the repository root in your editor and run:

```sh
npm ci
npm run check
npm run dev
```

Open `http://localhost:5173` for the dashboard. Vite proxies `/api` to NestJS on port 3000. The dashboard checks `GET /api/health`, which returns `{"status":"ok"}`. Run `npm run dev:api` and `npm run dev:web` if you prefer separate terminals. Set `PORT` before starting development to change the API port. Pass `-- --port 5174` to `npm run dev:web` to change the dashboard port.

To serve the built dashboard and API on the same origin, run `npm run build` followed by `npm start` and open `http://localhost:3000`.

### Local integration tests

Run `npm test` (also part of `npm run check`) with Docker and OpenSSL available.
The candidate API runs against isolated PostgreSQL databases with verified TLS
and separate migration and application roles. The historical D1 and Worker
fixtures remain to exercise the source schema and export compatibility. No
remote credentials are needed for these tests.

### PostgreSQL migration development

The Google Cloud migration uses PostgreSQL 17, Kysely and certificate-verified
connections. With Docker running and OpenSSL available, run the isolated
foundation test from the repository root:

```sh
npm run build -w @uchiva/backend
node --test deploy/postgres-foundation.test.js
```

The integration fixture creates a disposable PostgreSQL container with a unique
TLS CA, runtime and migration roles, applies the versioned schema and removes
the instance afterward. It verifies the same schema ownership and connection
limits used by the shared platform.

For an enrolled PostgreSQL environment, supply the platform's `PGHOST`,
`PGPORT` (defaults to 5432), `PGDATABASE`, `PGUSER`, `PGPASSWORD`,
`PGSSLMODE=verify-ca` (or `verify-full`) and `PGSSLROOTCERT` pointing to the
instance CA. Obtain the role credentials from the appropriate protected
configuration. With the migration-role connection, apply pending migrations:

```sh
npm run build -w @uchiva/backend
npm run migrate -w @uchiva/backend
```

The migration runner requires ownership of the application schema and uses
Kysely's locked migration ledger. Ordinary runtime connections use their own
role with a four-connection pool, leaving one connection for live notifications.
Run these commands only against the intended database.

For Firebase ID-token verification, the identity project defaults to
`vhonta-uchiva-auth` (`FIREBASE_PROJECT_ID` overrides it for an enrolled
test environment). Supply `FIREBASE_ADMIN_CREDENTIALS` as the path to the
dedicated identity-project external account configuration, mounting its
projected service-account token at `/var/run/workload/token`. The app uses that
configuration for Identity Toolkit administration, independently of
`GOOGLE_APPLICATION_CREDENTIALS` for asset storage. See the shared
[application identity runbook](https://github.com/vhonta-dev/infra/blob/main/docs/application-identity-runbook.md).
Synthetic signed-token and administrative-boundary tests run with
`node --test deploy/firebase-identity.test.js` after the backend build.

Set `UCHIVA_OWNER_FIREBASE_UID` to the owner's independently verified Firebase
UID. The owner needs an approved Uchiva account. The administration API
allows the owner to approve new profile requests and suspend access while
retaining game history. For a migrated player whose Apple relay address
differs from the original account, first verify ownership through the support
channel and confirm the new Firebase UID in the dedicated Firebase project.
Only the owner can link an otherwise unlinked existing profile; an established
UID or a UID already associated with another profile is rejected.

See [GCP migration runbook](GCP-MIGRATION.md) for the protected D1 snapshot,
PostgreSQL import, R2 asset inventory and verified GCS copy, and coordinated
cutover rehearsal.

### Private assets, Web Push and deletion recovery

The candidate runtime uses the enrolled `ASSET_BUCKET` with the projected-token
external account configuration at `GOOGLE_APPLICATION_CREDENTIALS`. Avatars use
immutable `<player-id>/<version-id>.webp` keys. The backend performs all reads
and mutations with scoped credentials. Live competition updates use a dedicated
PostgreSQL listener and authenticated SSE at `/api/competitions/:id/events`.

For Web Push, supply `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
and `WEB_PUSH_PROXY_URL` pointing to the enrolled HTTP CONNECT proxy service.
Keep the original VAPID key pair if it can be transferred through protected
configuration. With a replacement key, exclude the incompatible source push
subscriptions from import and ask browsers to disable and re-enable alerts.
The sender accepts approved HTTPS push-service endpoints, uses the restricted
proxy with end-to-end TLS, follows no redirects and removes expired subscriptions
on 404 or 410. Push delivery is best effort after scoring commits.

NestJS processes account deletion jobs on a bounded interval. A confirmed
request fences the application profile and Firebase UID, revokes sessions and
records an immutable private `deletion-receipts/<job-id>.json` object before
returning success. The background processor retries receipt creation, database
cleanup, avatar erasure and deletion of the exact Firebase user. A missing
original Firebase UID is an idempotent success. The short-lived database
UID tombstone expires after two hours to cover in-flight verified proofs.

The shared onboarding must configure and verify a receipt-prefix lifecycle
covering the actual backup recovery period. The authorized recovery operator
retrieves the retained receipts into a protected directory (`0700`, files
`0600`) before opening application writes on a restored database. Apply the
current schema, then run with the migration-role connection from the root:

```sh
npm run build -w @uchiva/backend
node apps/backend/dist/account-deletion/reconcile-receipts.js /path/to/protected/receipts
```

The reconciler checks the exact player ID and Firebase UID, fences matching
restored accounts, revokes restored credentials and requeues deletion jobs.
Keep the restored database isolated until all requeued jobs complete and the
operator verifies affected profiles, Firebase identities, assets and unrelated
games. Investigate any identity or job conflict before making the restore
available. Receipt retention and operator access require the shared onboarding's
verified lifecycle and IAM configuration before production rollout.

## Firebase client verification (GCP candidate)

The candidate clients use the registered `vhonta-uchiva-auth` Firebase project and `auth.uchiva.vhonta.dev` auth domain. The public Firebase SDK identifiers are bundled with each platform. Web uses Google and Apple provider pop-ups and exchanges the ID token for HttpOnly Uchiva cookies. Android uses Credential Manager for Google and Firebase's managed Apple provider flow. iPhone uses Google Sign-In and native Sign in with Apple. The existing app IDs and signing configuration are required. No Firebase service-account key or OAuth client secret belongs in a client build.

Point a debug Android build at the isolated candidate with `-PuchivaApplicationSessionOrigin=https://<approved-candidate-host>` and set the iPhone `UCHIVA_API_ORIGIN` build configuration to the same approved HTTPS origin. Use a candidate hostname authorized in the Firebase project. The Android and Apple watches continue through the corresponding paired phone and use Uchiva's device session and scoped scoring transport.

On the candidate, test Google and Apple sign-in on each platform, cancel sign-in, retry offline failures and renew after restart. Verify an existing migrated player's ID, a new applicant's approval restriction, owner decisions and assisted identity linking, sign-out and deletion, independent device sessions, and both paired watch flows. Test the web with desktop and mobile Safari and restricted storage, and verify the public pages at desktop and phone sizes. See [GCP migration runbook](GCP-MIGRATION.md) for cutover and recovery.

## Private Cloudflare deployment

For the coordinated production hostname and repository transition, follow the [Uchiva migration runbook](UCHIVA-MIGRATION.md).

The Cloudflare Worker routes traffic to the NestJS container, which sleeps after five idle minutes. Cloudflare Access controls who can sign in. The Worker binds D1 for game data, and private R2 for avatars.

1. Enable Workers Paid and Cloudflare Zero Trust in your account. Create a D1 database and a private R2 bucket. Start Docker and authenticate Wrangler in that account.
2. Update `wrangler.jsonc` with your custom hostname, D1 database name and ID, R2 bucket name, and Access team URL. Set `APPLICATION_SESSION_ORIGIN` to the HTTPS origin of your custom hostname. Keep `workers_dev` and `preview_urls` disabled.
3. Configure the Access application, its Allow policy, and the application-session variables and secrets described in [Stage Uchiva application sessions](#stage-uchiva-application-sessions). Enable Managed OAuth if you want Android sign-in.
4. From the repository root, apply the schema with `make d1-migrate-remote`, then deploy with `npx wrangler@4.171.1 deploy --keep-vars`.
5. In separate private browser sessions, verify that an approved account can sign in and open `/api/health` and `/api/db/health`, and that an account outside the Access policy is denied.

### Verify Android Managed OAuth in staging

In **Zero Trust → Access controls → Applications**, edit the self-hosted
application that covers the staging Worker hostname and its API. Under
**Advanced settings**, enable **Managed OAuth** and add the Android client's
exact redirect URI `dev.vhonta.uchiva:/oauth/callback` under **Allowed
redirect URIs** when configuring dynamic client registration. Save the application. This is a Cloudflare policy change
and takes effect independently of Worker deploys.

Check discovery on the phone app’s sign-in resource. For a staging build,
replace the hostname with the staging hostname.

```sh
curl -sS -i https://uchiva.vhonta.dev/.well-known/cloudflare-access-protected-resource/api/session/access
```

Expect the response to name the protected resource and list an Access issuer
in `authorization_servers`. Open that issuer’s `/.well-known/oauth-authorization-server`
and verify it advertises registration, authorization, and token endpoints. If
the resource response omits OAuth support, check the Access application that
covers `/api/session/access`.

For the phone check, sign in through the Android system browser using the
authorization code flow with S256 PKCE and the staging API resource indicator.
Confirm the returned bearer credential can call `/api/health`. Verify the
Worker sees the same Access email for that account in Android and Safari, and
that missing and expired credentials are denied. Keep tester emails and tokens
out of the repository.

Before the rebrand, the Ping Pong staging debug APK completed browser sign-in and reached the API
on a physical phone during the trial. The staged API returned an OAuth
challenge when called without a token. The trial owner confirmed the staging authentication checks.

### Stage Uchiva application sessions

Use a separate HTTPS origin for application-session testing. Give the staging
Worker a staging D1 database and private avatar bucket. Keep the existing
origin and its Access application available for legacy clients.

1. Route the staging hostname to the Worker. Set `APPLICATION_SESSION_ORIGIN`
   to its exact HTTPS origin without a trailing slash. Scope the staging
   Cloudflare Access application to `/auth/access` and `/api/session/access`,
   retain the approved-tester policy, and set
   `APPLICATION_SESSION_ACCESS_AUD` to that application's audience. Set
   `APPLICATION_SESSION_ACCESS_ISSUER` to the Access team’s HTTPS origin. Enable
   Managed OAuth for the Android callback and confirm that discovery and token
   exchange work for the resource `https://<staging-host>/api/session/access`.
2. Set Worker secrets `APPLICATION_SESSION_KEY_ID`,
   `APPLICATION_SESSION_KEYS`, and `APPLICATION_SESSION_RECOVERY_KEY`. The
   signing key value is a JSON object mapping key IDs to base64url-encoded
   random keys of at least 32 bytes. Use an independent base64url-encoded
   32-byte recovery key. Restart the staging container when changing its
   environment. Retain the previous signing key during rotation for the
   lifetime of outstanding access JWTs. For switch-hands alerts, run
   `node deploy/generate-vapid-keys.mjs` and set its output as the Worker
   secrets `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Keep the pair stable,
   because a new public key invalidates every saved browser subscription.
3. Verify the staging `DB` binding and apply the pending migrations required by the staging build before deploying. Open the staging web app and confirm that it
   shows Sign in, the bootstrap denies an unapproved account, and a signed-in
   player can open `/api/db/health`. Check that the legacy origin still
   uses its existing Access login.
4. From `apps/android`, build with
   `./gradlew -PuchivaApplicationSessionOrigin=https://<staging-host> :mobile:assembleDebug :wear:assembleDebug`.
   After installing on the phone and paired watch, verify new and existing
   accounts, restart recovery, renewal after Access expires, live game
   reconnection, and sign-out on one device while another stays signed in.
   Repeat browser checks on desktop and Safari on iPhone.

To roll back the client rollout, restore the previous Access configuration, origin, and matching APKs. Keep the existing backend data and migration ledger.

### Publish the public showcase

Wrangler builds `/about`, `/privacy`, `/delete-account` and their assets as
Worker Static Assets. See the [privacy publication instructions](docs/release/privacy-policy.md)
for the contact and effective date.
The **Open Uchiva** button opens the app at `/`.

If a Cloudflare Access application covers the whole hostname, make `/about`,
`/about-assets/*`, `/privacy` and `/delete-account` public. Use public path
overrides or path-specific Access applications with a Bypass policy for those
paths. Keep sign-in and account deletion requests authenticated.
[Cloudflare Access application paths](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/)

After deployment, open `/about` in a signed-out browser and confirm the page
and all screenshots load. Follow **Open Uchiva** and verify that an
invited player can sign in and a non-invited player cannot play. Then update
the GitHub repository’s **Website** field to point to `/about`.

### Configure D1 for the container

1. Keep the existing production `database_id` for the `DB` binding in `wrangler.jsonc`. Keep the committed SQL files and filenames in `deploy/migrations`. D1 tracks applied migrations in the database's `d1_migrations` table. [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
2. Before deploying, run `npx wrangler@4.171.1 d1 migrations list DB --remote` from the repository root and review the pending SQL. If `0011_game_event_history.sql` is pending on an existing production database, pause the rollout and plan the cutover. It clears competition and game history and requires stopping the Worker first.
3. If the pending migrations are ready to apply, run `make d1-migrate-remote` before deploying the code that needs them. Use `make d1-migrate-local` for a local D1 database.
4. After deploying, sign in and open `/api/db/health`. Expect
   `{"status":"ok"}`. NestJS sends the query over the private container
   intercept to the Worker entrypoint holding the D1 binding.

### Deploy with Cloudflare Workers Builds

Connect the repository to the existing Worker under **Settings → Builds**. Set the production branch to `main`, the root directory to the repository root, and the deploy command to `npx --yes wrangler@4.171.1 deploy --keep-vars`. The Dockerfile builds the API and web app. Keep preview builds off for this Worker. [Deploy containers with Workers Builds](https://developers.cloudflare.com/containers/guides/deploy/#deploy-with-workers-builds)

Require the GitHub CI checks on `main` to gate merges. Workers Builds deploys on a push to `main`, so follow the [D1 migration steps](#configure-d1-for-the-container) before merging code that requires a new schema.

## Android and Galaxy Watch

Open `apps/android` in Android Studio with JDK 17 or newer and Android SDK Platform 36. Run the **mobile** module on an Android device or emulator and **wear** on a Wear OS device or emulator. The phone app targets devices from Android API 26 and the watch app from API 30.

Build both debug APKs from `apps/android` using the included Gradle wrapper.

```sh
cd apps/android
./gradlew :mobile:assembleDebug :wear:assembleDebug
```

Both apps use the application ID `dev.vhonta.uchiva`. Install both with the same signing identity so they can communicate over the Wear OS Data Layer. Builds default to `https://uchiva.vhonta.dev`. To point a phone debug build at your own deployment, pass `-PuchivaApplicationSessionOrigin=https://<your-host>`. See the [Google Play release runbook](docs/release/google-play-release.md) for signing, bundles and Internal Testing.

Existing Ping Pong APK users need to install both Uchiva APKs as separate apps and sign in again on the phone. Saved credentials and preferences belong to the old installations. Your existing player profile, competitions and game history are available after sign-in with the same approved account. You can uninstall the old apps after verifying the new pair.

### Local phone emulator on Apple Silicon

Install Coursier and Google's Android command-line tools. With Homebrew, run `brew install coursier` and `brew install --cask android-commandlinetools`. Set `ANDROID_HOME` before running the commands if you use the SDK from Android Studio or another location.

From the project root, run setup, review the Android SDK licenses when prompted, then start the emulator.

```sh
./apps/android/emulator setup
./apps/android/emulator start
```

The emulator script and Android Make targets use `JAVA_HOME` if it points to JDK 17 or newer. Otherwise they select Temurin 17 with Coursier or use a compatible system JDK. For direct Gradle commands from `apps/android`, run `export JAVA_HOME="$(./jdk-home)"` first. The Android Make targets also discover SDKs in the standard Android Studio and Homebrew locations. For a custom SDK, set `ANDROID_HOME` or configure `sdk.dir` in `apps/android/local.properties` for Gradle.

Setup creates `Uchiva_Dev_API_35`, a Pixel 6 with the Android 35 ARM64 system image and laptop keyboard input enabled. It installs SDK Platform 36 and Build Tools 35.0.0 for the app build. Android SDK Manager supplies the available revisions of the emulator, platform tools, and system image. The AVD keeps installed apps and sign-in state across launches. The scripts can also reuse an existing `Ping_Pong_Dev_API_35` AVD.

Every `emulator start` builds the current phone APK before booting and ensures `hw.keyboard=yes` in the AVD configuration so the Mac keyboard remains attached.

After the home screen appears, open a second terminal and build, install, and launch the app.

```sh
./apps/android/emulator install
```

For browser sign-in, you can pass an official Firefox Android ARM64 release APK from Mozilla. The script installs it, sets Firefox as the default browser, and launches the app. Use the same install command without the APK on subsequent builds. [Mozilla Firefox Android releases](https://archive.mozilla.org/pub/fenix/releases/)

```sh
./apps/android/emulator install ~/Downloads/firefox-arm64.apk
```

### Make commands

Run these from the repository root. `make help` lists the targets.

```sh
make install              # npm ci
make dev                  # API and web development servers
make check                # formatting, tokens, types, and tests
make test                 # gateway tests with isolated local D1
make build                # backend and web production build
make start                # production-style API server
make d1-migrate-local    # apply D1 migrations to local storage
make d1-migrate-remote   # apply D1 migrations to the configured remote DB
make deploy-worker       # deploy Worker and container
make release-tag          # create and push a timestamped version tag
make android-build        # phone and Wear OS debug APKs
make android-release      # timestamped phone and Wear OS release APKs
make android-release-desktop  # build release APKs and copy them to Desktop
make android-mobile-lint  # phone lint
make android-wear-lint    # Wear OS lint
make emulator-setup       # install SDK packages and create the AVD
make emulator-start       # build the phone APK and start the emulator
make emulator-install     # build, install, and launch the phone app
```

To install Firefox for browser sign-in, run `./apps/android/emulator install ~/Downloads/firefox-arm64.apk`.

The build targets `android-release` and `android-release-desktop` save APKs in `apps/android/build/releases/` under the build timestamp. Both APK names use the same local `YYYY-MM-DD-HH-MM-SS` suffix, for example `mobile-release-2026-12-07-14-35-20.apk`. `make android-release-desktop` copies that build's APKs to `~/Desktop`. Set `ANDROID_RELEASE_DESKTOP` to use a different destination.

The remote migration and deployment targets act on the Cloudflare account and database selected by Wrangler. Confirm `wrangler.jsonc` points to the intended resources and authenticate Wrangler before running either target. Apply remote migrations before deploying code that needs the schema.

### Install a published Wear OS APK

Put the watch and computer on the same Wi-Fi network. On the watch, open **Settings → Developer options → Wireless debugging**. If you need to pair, open **Pair new device**, run `adb pair IP:PAIRING_PORT`, and enter the code on the watch. Return to the main **Wireless debugging** screen and use the address shown there with `adb connect IP:CONNECTION_PORT`. [Wear OS wireless debugging guide](https://developer.android.com/training/wearables/get-started/debug-wifi)

Sign in to GitHub CLI with `gh auth login` and find the watch serial with `adb devices`. Replace `WATCH_SERIAL` with that serial. An upgrade from an existing Uchiva build keeps its app data. For the first Uchiva install, install the matching phone APK too. [GitHub CLI download guide](https://cli.github.com/manual/gh_release_download)

```sh
download_dir=$(mktemp -d)
gh release download --repo vitaliihonta/uchiva --pattern wear-release.apk --dir "$download_dir" &&
  adb -s WATCH_SERIAL install -r "$download_dir/wear-release.apk"
```

### Check the Cloudflare Access sign-in label

If the hosted login shows an unexpected application name, check the application matching the Uchiva hostname and sign-in path in **Zero Trust → Access controls → Applications**. Its name controls the application label. [Cloudflare Access applications](https://developers.cloudflare.com/api/resources/zero_trust/subresources/access/subresources/applications/methods/update/)

If the unexpected label is the organization heading, inspect **Zero Trust → Reusable components → Custom pages → Access login page**. Organization branding applies across the account's Access applications. Verify the resulting login in a fresh private browser window. [Cloudflare Access login page](https://developers.cloudflare.com/cloudflare-one/reusable-components/custom-pages/access-login-page/)

## GitHub Actions

The [CI workflow](.github/workflows/ci.yml) runs the formatting, type, token, and gateway tests, builds the API, web app, and container, lints and builds both Android apps, and tests and builds the Apple apps. It runs on pull requests, pushes to `main`, and manual runs. For deployment, see [Cloudflare Workers Builds](#deploy-with-cloudflare-workers-builds).

### Android releases

Create an `android-release` GitHub environment restricted to version tags (`v*`). Add these environment secrets.

| Secret                       | Value                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`    | Base64-encoded Android release keystore                                                                                                                               |
| `ANDROID_SIGNING_PROPERTIES` | Contents of the Gradle signing properties file without `storeFile`. Include `storePassword` and `keyAlias`, plus `keyPassword` if it differs from the store password. |

Check out the release commit from `main` and run `make release-tag`. It tags the current commit using local time in `vYYYY-MM-DD-HH-MM` format, such as `v2026-12-08-14-35`, and pushes the tag to `origin`. GitHub Actions derives the displayed version `2026.12.8` for all four phone and watch apps and assigns their build numbers automatically. Releases on the same day share the displayed version and have distinct build numbers.

The [Android release workflow](.github/workflows/android-release.yml) signs the phone and watch APKs and AABs from that tag. Each APK and its matching AAB share a version and certificate. The workflow attaches the APKs and license to a draft [GitHub Release](https://github.com/vitaliihonta/uchiva/releases) and makes all four files available in the Actions artifact. Follow the [Play publishing setup](docs/release/google-play-release.md#publish-to-internal-testing-from-github) to enable automatic submission of both AABs to Internal Testing. Review the GitHub draft and publish it when ready.

### Apple releases

The [Apple release workflow](.github/workflows/apple-release.yml) uses the same version tags and the `android-release` environment. Configure the [Apple signing assets, TestFlight group, and publishing settings](apps/apple/README.md#automatic-internal-testflight-releases) to enable automated iPhone and Apple Watch delivery to TestFlight Internal Only.

## License

Uchiva is available under the [BSD 3-Clause License](LICENSE).
