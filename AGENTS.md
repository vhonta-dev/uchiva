# Uchiva

Use the repository root for npm, test, and emulator commands. Use `apps/android` for direct Gradle commands.

Before pushing, translate the author’s notes in the changes being pushed into English, including entries in [TODO](TODO.md). Preserve their meaning and checklist status.

## Project map

- For NestJS endpoints, authorization, scoring, or PostgreSQL queries, read the [backend development guide](apps/backend/AGENTS.md).
- For React routes, API calls, or TanStack Query state, read the [web development guide](apps/web/AGENTS.md).
- For phone and Wear OS screens, Android lifecycle, or mobile data access, read the [Android development guide](apps/android/AGENTS.md). The Compose targets are `apps/android/mobile` and `apps/android/wear`.
- For iPhone and Apple Watch targets, read [apps/apple/README.md](apps/apple/README.md).
- The [Dockerfile](Dockerfile) builds the NestJS API, React web dashboard, and public `/about`, `/privacy`, and `/delete-account` pages into one container image published via [`.github/workflows/publish-image.yml`](.github/workflows/publish-image.yml).
- For product requirements, look in `openspec/specs` and check for relevant active changes in `openspec/changes`. For persistence, auth, and live-update contracts, read [ARCHITECTURE.md](ARCHITECTURE.md).
- For shared infrastructure and cross-project changes, use the [VHonta Dev OpenSpec store](https://github.com/vhonta-dev/specs). Register its checkout with `openspec store register <path>` and select it explicitly with `--store vhonta-dev-specs`. Update local specs when a shared change alters Uchiva product requirements.

## Public showcase

Whenever you change the web, Android phone, or Wear OS UI, review the [public showcase](apps/web/about.html) for affected copy and screenshots. Update any outdated copy and recapture any affected [screenshots](apps/web/src/pages/about/assets) from the changed app with fictional players. If you edit the showcase, check `/about` at desktop and phone widths.

## Web and API

Use the Node version in `.nvmrc` and npm version in `package.json`.

```sh
npm ci
npm run dev
npm run check
```

Run checks from a second terminal while the dev servers are running, or run them independently. Open `http://localhost:5173`. Vite proxies `/api` to NestJS on port 3000. Check `GET /api/health` for API readiness. For a production-style local build, run `npm run build` and `npm run build:about -w @uchiva/web`, then `npm start` and visit port 3000.

Use `npm run check` for formatting, types, token consistency, and tests. Use `npm test` (with Docker and OpenSSL available) to run backend and PostgreSQL integration tests against isolated TLS-verified PostgreSQL containers.

For Uchiva theme changes, edit `design/uchiva/tokens.json` and run `node design/uchiva/generate.mjs` to update the generated web CSS, phone Kotlin, and Apple Swift tokens together.

## Android and Wear OS

Use JDK 17 or newer and SDK Platform 36. Build from the repository root with the checked-in Gradle wrapper:

```sh
(cd apps/android && ./gradlew :mobile:assembleDebug :wear:assembleDebug)
```

The APKs are in each module's `build/outputs/apk/debug` directory. Run `:mobile:lintDebug` or `:wear:lintDebug` for the module you changed. Use a Wear OS device or emulator for the watch APK.

For the Apple Silicon phone emulator, see [README.md](README.md#local-phone-emulator-on-apple-silicon) for SDK and JDK prerequisites. Run `./apps/android/emulator setup` to create the Pixel 6 API 35 AVD with laptop keyboard input. Run `./apps/android/emulator start` in one terminal. When the Android home screen appears, run `./apps/android/emulator install` in another terminal to build, install, and launch the app.

The phone app uses the deployed API origin defined in [HttpTransport.kt](apps/android/mobile/src/main/java/dev/vhonta/uchiva/mobile/data/network/HttpTransport.kt) and signs in through Firebase Authentication (Google Credential Manager and Firebase Apple provider). See [README.md](README.md#firebase-client-verification) for client verification steps.

## Google Cloud deployment and migrations

Uchiva runs as one container on the shared Google Cloud K3s cluster, backed by Cloud SQL PostgreSQL, private Google Cloud Storage (`ASSET_BUCKET`), and Firebase Authentication (`vhonta-uchiva-auth`). Platform provisioning and GitOps manifests live in the shared `vhonta-dev/infra` and deployment repositories.

Apply new PostgreSQL migrations under the migration role before rolling out application code that depends on the new schema:

```sh
npm run build -w @uchiva/backend
npm run migrate -w @uchiva/backend
```

Immutable release images are published automatically from `main` by the `Publish Uchiva image` GitHub Actions workflow (`.github/workflows/publish-image.yml`) whenever web, backend, or container files change (and can also be dispatched manually), which then opens or updates the pinned-digest PR in `vhonta-dev/infra` when `INFRA_PR_TOKEN` is configured. Keep secrets, service account credentials, and tester identities out of the repository.
