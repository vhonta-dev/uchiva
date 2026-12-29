# Uchiva

<img src="apps/web/public/uchiva.png" alt="Uchiva logo" width="64" height="64">

**Play. Score. Achieve.**

Uchiva (yoo-CHEE-vah) is an open-source platform for sports scoring, match tracking, and competition management on web and native phone and watch apps. Table tennis is the first supported sport. The name draws on the shape shared by a Japanese handheld fan and a table tennis paddle, and the English word “achieve.”

[![CI](https://github.com/vhonta-dev/uchiva/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/vhonta-dev/uchiva/actions/workflows/ci.yml)
[![License: BSD 3-Clause](https://img.shields.io/badge/license-BSD_3--Clause-blue)](LICENSE)
[![React](https://img.shields.io/badge/React-web-61DAFB?logo=react&logoColor=61DAFB)](apps/web)
[![NestJS](https://img.shields.io/badge/NestJS-API-E0234E?logo=nestjs&logoColor=E0234E)](apps/backend)
[![Kotlin](https://img.shields.io/badge/Kotlin-Android-7F52FF?logo=kotlin&logoColor=7F52FF)](apps/android)
[![Google Cloud](https://img.shields.io/badge/Google_Cloud-hosting-4285F4?logo=googlecloud&logoColor=4285F4)](Dockerfile)

Create a competition, invite players, and follow live scores on your phone or in a browser. Score by touch on a paired Wear OS watch or try the iPhone and Apple Watch apps from source. Game history supports scoring corrections and rematches.

See the [public showcase](https://uchiva.vhonta.dev/about) for screenshots and features. Sign in to the hosted instance with Google or Apple and create a player profile to start playing. See [local development](#backend-and-web) and [container deployment](#google-cloud-image-publication) to build and run the service.

| Path                                         | Project                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [`apps/web`](apps/web)                       | Responsive dashboard with React, Vite, React Router, TanStack Query, Tailwind CSS, and shadcn/ui |
| [`apps/backend`](apps/backend)               | NestJS API shared by the web and native phone apps, with PostgreSQL migrations and GCS storage   |
| [`apps/android/mobile`](apps/android/mobile) | Android phone app in Kotlin and Jetpack Compose                                                  |
| [`apps/android/wear`](apps/android/wear)     | Wear OS app in Kotlin and Compose for Wear OS                                                    |
| [`apps/apple`](apps/apple)                   | iPhone and paired Apple Watch apps in SwiftUI                                                    |
| [`deploy`](deploy)                           | PostgreSQL/Firebase/GCS integration test suite, container smoke test, and image publishing       |

See [Architecture](ARCHITECTURE.md) for the data flow and [OpenSpec](openspec/specs) for product requirements.

## iPhone and Apple Watch

Open [the Apple project](apps/apple/Uchiva.xcodeproj) in Xcode. Use the **Uchiva** scheme for iPhone and **UchivaWatch** for Apple Watch. The Apple apps are available as source builds. See the [Apple development and release guide](apps/apple/README.md) to pair devices, verify Firebase sign-in, and run a staging match.

## Backend and web

Use Node.js 26.13.1 and npm 11.20.0. Open the repository root in your editor and run:

```sh
npm ci
npm run check
npm run dev
```

Open `http://localhost:5173` for the dashboard. Vite proxies `/api` to NestJS on port 3000. The dashboard checks `GET /api/health`, which returns `{"status":"ok"}`. Run `npm run dev:api` and `npm run dev:web` if you prefer separate terminals. Set `PORT` before starting development to change the API port. Pass `-- --port 5174` to `npm run dev:web` to change the dashboard port.

To serve the built dashboard, public pages (`/about`, `/privacy`, `/delete-account`), and API on the same origin, run `npm run build && npm run build:about -w @uchiva/web` followed by `npm start` and open `http://localhost:3000`.

### Local integration tests

Run `npm test` (also part of `npm run check`) with Docker and OpenSSL available.
The API runs against isolated PostgreSQL databases with verified TLS and separate
migration and application roles, alongside synthetic Firebase, GCS, SSE, and Web
Push fixtures. No remote credentials are needed for these tests.

### PostgreSQL migration development

Uchiva uses PostgreSQL 17, Kysely and certificate-verified connections. With
Docker running and OpenSSL available, run the isolated foundation test from the
repository root:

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
UID. The owner needs an approved Uchiva account. New profiles are approved
automatically. The owner can suspend accounts at `/admin/players` while
retaining game history. For a player whose Apple relay address differs from
an existing unlinked profile, first verify ownership through the support
channel and confirm the new Firebase UID in the dedicated Firebase project.
Only the owner can link an otherwise unlinked existing profile; an established
UID or a UID already associated with another profile is rejected.

### Private assets, Web Push and deletion recovery

The runtime uses the enrolled `ASSET_BUCKET` with the projected-token
external account configuration at `GOOGLE_APPLICATION_CREDENTIALS`. Avatars use
immutable `<player-id>/<version-id>.webp` keys. The backend performs all reads
and mutations with scoped credentials. Live competition updates use a dedicated
PostgreSQL listener and authenticated SSE at `/api/competitions/:id/events`.

For Web Push, supply `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
and `WEB_PUSH_PROXY_URL` pointing to the enrolled HTTP CONNECT proxy service.
Generate a new VAPID key pair with `node deploy/generate-vapid-keys.mjs` when
setting up a fresh environment; keep the pair stable once browsers subscribe,
because rotating the public key invalidates saved subscriptions.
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

To reconcile accepted deletions when restoring a database backup, retrieve the
retained receipts into a protected directory (`0700`, files `0600`) before
opening application writes on the restored database. Apply the current schema,
then run with the migration-role connection from the root:

```sh
npm run build -w @uchiva/backend
node apps/backend/dist/account-deletion/reconcile-receipts.js /path/to/protected/receipts
```

The reconciler checks the exact player ID and Firebase UID, fences matching
restored accounts, revokes restored credentials and requeues deletion jobs.
Keep the restored database isolated until all requeued jobs complete and the
operator verifies affected profiles, Firebase identities, assets and unrelated
games. Investigate any identity or job conflict before making the restore
available.

## Firebase client verification

The clients use the registered `vhonta-uchiva-auth` Firebase project and `auth.uchiva.vhonta.dev` auth domain. The public Firebase SDK identifiers are bundled with each platform. Web uses Google and Apple provider pop-ups and exchanges the ID token for HttpOnly Uchiva cookies. Android uses Credential Manager for Google and Firebase's managed Apple provider flow. iPhone uses Google Sign-In and native Sign in with Apple. The existing app IDs and signing configuration are required. No Firebase service-account key or OAuth client secret belongs in a client build.

Point a debug Android build at an isolated staging host with `-PuchivaApplicationSessionOrigin=https://<approved-candidate-host>` and set the iPhone `UCHIVA_API_ORIGIN` build configuration to the same approved HTTPS origin. Use a hostname authorized in the Firebase project. The Android and Apple watches continue through the corresponding paired phone and use Uchiva's device session and scoped scoring transport.

Verify Google and Apple sign-in on each platform, cancel sign-in, retry offline failures and renew after restart. Check that a returning player sees their saved profile and a new player gets access immediately after registering. Test owner suspension and assisted identity linking, sign-out and deletion, independent device sessions, and both paired watch flows. Test the web with desktop and mobile Safari and restricted storage, and verify `/about`, `/privacy`, and `/delete-account` at desktop and phone sizes.

## Google Cloud image publication

The protected-main `Publish Uchiva image` workflow in
[`.github/workflows/publish-image.yml`](.github/workflows/publish-image.yml) uses the
`uchiva-publish` GitHub environment and the enrolled repository-specific Artifact
Registry identity. The environment configures `GCP_PROJECT_ID`,
`GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, and optionally
`INFRA_PR_TOKEN` (a fine-grained token scoped solely to `vhonta-dev/infra` with
`Contents: Read and write` and `Pull requests: Read and write`) and restricts
deployment to `main`.

The workflow runs automatically on `push` to `main` whenever web, backend, or
container files change, and can also be dispatched manually from `main`. It runs
`npm run check`, builds the production container image (`Dockerfile`, including
the web dashboard and public pages), exercises startup and `/api/health` /
`/api/db/health` against an isolated PostgreSQL database via
[`deploy/container-smoke.mjs`](deploy/container-smoke.mjs), publishes the
resulting immutable digest, and (when `INFRA_PR_TOKEN` is set) opens or updates
the rolling image-bump PR in `vhonta-dev/infra` via
[`deploy/open-infra-pr.sh`](deploy/open-infra-pr.sh). Platform deployment and
database migration jobs are managed through the shared `vhonta-dev/infra` and
GitOps repositories.

## Android and Galaxy Watch

Open `apps/android` in Android Studio with JDK 17 or newer and Android SDK Platform 36. Run the **mobile** module on an Android device or emulator and **wear** on a Wear OS device or emulator. The phone app targets devices from Android API 26 and the watch app from API 30.

Build both debug APKs from `apps/android` using the included Gradle wrapper.

```sh
cd apps/android
./gradlew :mobile:assembleDebug :wear:assembleDebug
```

Both apps use the application ID `dev.vhonta.uchiva`. Install both with the same signing identity so they can communicate over the Wear OS Data Layer. Builds default to `https://uchiva.vhonta.dev`. To point a phone debug build at your own deployment, pass `-PuchivaApplicationSessionOrigin=https://<your-host>`. See the [Google Play release runbook](docs/release/google-play-release.md) for signing, bundles and Internal Testing.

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

For browser-assisted sign-in testing, you can optionally pass an official Firefox Android ARM64 release APK from Mozilla to install it and set it as the default browser. Use the same install command without the APK on subsequent builds. [Mozilla Firefox Android releases](https://archive.mozilla.org/pub/fenix/releases/)

```sh
./apps/android/emulator install ~/Downloads/firefox-arm64.apk
```

### Make commands

Run these from the repository root. `make help` lists the targets.

```sh
make install              # npm ci
make dev                  # API and web development servers
make check                # formatting, tokens, types, and tests
make test                 # backend and PostgreSQL integration tests
make build                # backend and web production build
make start                # production-style API server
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

The build targets `android-release` and `android-release-desktop` save APKs in `apps/android/build/releases/` under the build timestamp. Both APK names use the same local `YYYY-MM-DD-HH-MM-SS` suffix, for example `mobile-release-2026-12-07-14-35-20.apk`. `make android-release-desktop` copies that build's APKs to `~/Desktop`. Set `ANDROID_RELEASE_DESKTOP` to use a different destination.

### Install a published Wear OS APK

Put the watch and computer on the same Wi-Fi network. On the watch, open **Settings → Developer options → Wireless debugging**. If you need to pair, open **Pair new device**, run `adb pair IP:PAIRING_PORT`, and enter the code on the watch. Return to the main **Wireless debugging** screen and use the address shown there with `adb connect IP:CONNECTION_PORT`. [Wear OS wireless debugging guide](https://developer.android.com/training/wearables/get-started/debug-wifi)

Sign in to GitHub CLI with `gh auth login` and find the watch serial with `adb devices`. Replace `WATCH_SERIAL` with that serial. An upgrade from an existing Uchiva build keeps its app data. For the first Uchiva install, install the matching phone APK too. [GitHub CLI download guide](https://cli.github.com/manual/gh_release_download)

```sh
download_dir=$(mktemp -d)
gh release download --repo vhonta-dev/uchiva --pattern wear-release.apk --dir "$download_dir" &&
  adb -s WATCH_SERIAL install -r "$download_dir/wear-release.apk"
```

## GitHub Actions

The [CI workflow](.github/workflows/ci.yml) runs formatting, type, token, and integration tests, builds the API, web app, public pages, and container, lints and builds both Android apps, and tests and builds the Apple apps. It runs on pull requests, pushes to `main`, and manual runs. For container publishing, see [Google Cloud image publication](#google-cloud-image-publication).

### Android releases

Create an `android-release` GitHub environment restricted to version tags (`v*`). Add these environment secrets.

| Secret                       | Value                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`    | Base64-encoded Android release keystore                                                                                                                               |
| `ANDROID_SIGNING_PROPERTIES` | Contents of the Gradle signing properties file without `storeFile`. Include `storePassword` and `keyAlias`, plus `keyPassword` if it differs from the store password. |

Check out the release commit from `main` and run `make release-tag`. It tags the current commit using local time in `vYYYY-MM-DD-HH-MM` format, such as `v2026-12-08-14-35`, and pushes the tag to `origin`. GitHub Actions derives the displayed version `2026.12.8` for all four phone and watch apps and assigns their build numbers automatically. Releases on the same day share the displayed version and have distinct build numbers.

The [Android release workflow](.github/workflows/android-release.yml) signs the phone and watch APKs and AABs from that tag. Each APK and its matching AAB share a version and certificate. The workflow attaches the APKs and license to a draft [GitHub Release](https://github.com/vhonta-dev/uchiva/releases) and makes all four files available in the Actions artifact. Follow the [Play publishing setup](docs/release/google-play-release.md#publish-to-internal-testing-from-github) to enable automatic submission of both AABs to Internal Testing. Review the GitHub draft and publish it when ready.

### Apple releases

The [Apple release workflow](.github/workflows/apple-release.yml) uses the same version tags and the `android-release` environment. Configure the [Apple signing assets, TestFlight group, and publishing settings](apps/apple/README.md#automatic-internal-testflight-releases) to enable automated iPhone and Apple Watch delivery to TestFlight Internal Only.

## License

Uchiva is available under the [BSD 3-Clause License](LICENSE).
