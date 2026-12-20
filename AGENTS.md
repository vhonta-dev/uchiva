# Uchiva

Use the repository root for npm, Wrangler, and emulator commands. Use `apps/android` for direct Gradle commands.

Before pushing, translate the author’s notes in the changes being pushed into English, including entries in [TODO](TODO.md). Preserve their meaning and checklist status.

## Project map

- For NestJS endpoints, authorization, scoring, or D1 queries, read the [backend development guide](apps/backend/AGENTS.md).
- For React routes, API calls, or TanStack Query state, read the [web development guide](apps/web/AGENTS.md).
- For phone and Wear OS screens, Android lifecycle, or mobile data access, read the [Android development guide](apps/android/AGENTS.md). The Compose targets are `apps/android/mobile` and `apps/android/wear`.
- `deploy/worker.js` starts the private NestJS container behind Cloudflare Access. The [Dockerfile](Dockerfile) builds the API and web dashboard into one image. `wrangler.jsonc` defines the deployment and storage bindings.
- For product requirements, look in `openspec/specs` and check for relevant active changes in `openspec/changes`. For database transport changes, read [ARCHITECTURE.md](ARCHITECTURE.md).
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

Run checks from a second terminal while the dev servers are running, or run them independently. Open `http://localhost:5173`. Vite proxies `/api` to NestJS on port 3000. Check `GET /api/health` for API readiness. For a production-style local build, run `npm run build` then `npm start` and visit port 3000.

Use `npm run check` for formatting, types, token consistency, and tests. Use `npm test` to run the gateway tests against isolated local D1. Plain NestJS development has no Worker intercept, so `/api/db/health` reports unavailable there.

For Uchiva theme changes, edit `design/uchiva/tokens.json` and run `node design/uchiva/generate.mjs` to update the generated web CSS and phone Kotlin tokens together.

## Android and Wear OS

Use JDK 17 or newer and SDK Platform 36. Build from the repository root with the checked-in Gradle wrapper:

```sh
(cd apps/android && ./gradlew :mobile:assembleDebug :wear:assembleDebug)
```

The APKs are in each module's `build/outputs/apk/debug` directory. Run `:mobile:lintDebug` or `:wear:lintDebug` for the module you changed. Use a Wear OS device or emulator for the watch APK.

For the Apple Silicon phone emulator, see [README.md](README.md#local-phone-emulator-on-apple-silicon) for SDK and JDK prerequisites. Run `./apps/android/emulator setup` to create the Pixel 6 API 35 AVD with laptop keyboard input. Run `./apps/android/emulator start` in one terminal. When the Android home screen appears, run `./apps/android/emulator install` in another terminal to build, install, and launch the app.

The phone app uses the deployed API origin defined in [HttpTransport.kt](apps/android/mobile/src/main/java/dev/vhonta/uchiva/mobile/data/network/HttpTransport.kt). For a sign-in check, pass an official Firefox ARM64 APK to `./apps/android/emulator install` to set the default browser. Verify that sign-in returns to the app and that the signed-in app can reach the API. See [README.md](README.md#verify-android-managed-oauth-in-staging) for Cloudflare Managed OAuth setup and discovery checks.

## Cloudflare deployment

Use the [Cloudflare deployment instructions](README.md#private-cloudflare-deployment) for first-time account and Access setup. Start Docker and authenticate Wrangler in the target account. Check that `wrangler.jsonc` points to the intended D1 database and private R2 bucket. The Worker owns the `DB` and `AVATARS` bindings. The container reaches their gateways through private outbound HTTP intercepts with public internet egress disabled. D1 stores avatar references and R2 stores the photo objects.

Apply new D1 migrations before deploying code that needs the new schema, then deploy the Worker and container:

```sh
make d1-migrate-remote
make deploy-worker
```

For local migration work, use `--local`. After deploying, verify that unauthenticated browser traffic reaches Cloudflare Access. Sign in and check the dashboard, `/api/health`, and `/api/db/health`. For avatar changes, upload a photo and verify that it survives a reload. Keep Access credentials and tester identities out of the repository.
