# Tasks

## 1. Root, Build, and Configuration

- [x] Delete `wrangler.jsonc`.
- [x] Remove `miniflare` from `package.json`, move `jose` to `devDependencies`, and update `package-lock.json`.
- [x] Remove Cloudflare Worker/D1/Wrangler targets and excludes from `Makefile`, `Dockerfile`, `.dockerignore`, and `.gitignore`.

## 2. Backend (`apps/backend`)

- [x] Delete unused `apps/backend/src/infrastructure/database/d1.client.ts`.
- [x] Remove the retired `POST /api/session/access` alias from `apps/backend/src/sessions/http/sessions.controller.ts`, keeping `POST /api/session/bootstrap`.
- [x] Update `apps/backend/AGENTS.md` to remove Cloudflare/D1/R2 references.

## 3. Web (`apps/web`)

- [x] Delete Cloudflare Pages `apps/web/src/pages/about/public/_headers`.
- [x] Simplify `storagePrefix` to `"uchiva"` in `apps/web/src/shared/api/web-session.ts`.
- [x] Remove the obsolete Cloudflare Workers AI / Whisper paragraph from `apps/web/privacy.html`.

## 4. Android / Wear OS (`apps/android`)

- [x] Replace `"D1 stays authoritative."` comment with `"The backend database stays authoritative."` in `apps/android/wear/src/main/java/dev/vhonta/uchiva/wear/ui/PointQueue.kt`.

## 5. Deploy Scripts and Test Harnesses (`deploy/`)

- [x] Delete Cloudflare Worker, gateway, Durable Object, private-site, and session-route runtime/test files (`deploy/worker.js`, `deploy/d1-gateway.js`, `deploy/avatar-gateway.js`, `deploy/push-gateway.js`, `deploy/competition-events.js`, `deploy/private-site.js`, `deploy/application-session-routes.js`, and their `.test.js` files).
- [x] Delete historical D1 SQL migrations (`deploy/migrations/*`) and one-time Cloudflare-to-GCP migration scripts/tests (`deploy/migration-data.mjs`, `deploy/migration-data.test.js`, `deploy/migration-assets.mjs`, `deploy/migration-assets.test.js`).
- [x] Inline `base64Url` in `deploy/generate-vapid-keys.mjs`.
- [x] Add pure-JS `memoryObjectStore()` in `deploy/avatar-store.test-support.js`.
- [x] Refactor `deploy/database.test.js` to drop Miniflare/D1/`fetchPrivateSite` and run directly against NestJS, PostgreSQL, and `memoryObjectStore()`.
- [x] Update `deploy/player-identity.test.js` to verify `POST /api/session/access` returns `404` and test native login through `POST /api/session/bootstrap`.

## 6. Documentation and Tracking

- [x] Delete `GCP-MIGRATION.md`, `UCHIVA-MIGRATION.md`, and `docs/gcloud-migration-plan.md`.
- [x] Update `README.md` (preserving `publish-image.yml` container publishing docs), `ARCHITECTURE.md`, `AGENTS.md`, and `openspec/config.yaml`.
- [x] Update `docs/release/account-deletion.md`, `docs/release/data-safety.md`, `docs/release/google-play-release.md`, and `docs/release/google-play-checklist.md` for the GCP + Firebase architecture.
- [x] Update `TODO.md` (remove completed `scala-ql` Cloudflare Access item; add tracked TODOs for forged-header stripping, HS256 JWT `iss`/`aud`, and Wear OS `/ping-pong/*` paths).

## 7. Verification

- [x] Run Biome lint/format check (`npx biome check .`), design token check (`npm run check:tokens`), TypeScript workspace checks (`npm run check --workspaces`), and production builds (`npm run build && npm run build:about -w @uchiva/web`).
- [x] Run non-Docker Node unit tests (`deploy/game-rules.test.js`, `deploy/stats.test.js`, `deploy/web-push.test.js`, `deploy/avatar-storage.test.js`, `deploy/firebase-identity.test.js`).
- [x] Run full PostgreSQL end-to-end integration test suite (`deploy/database.test.js`, `deploy/player-identity.test.js`, `deploy/firebase-deletion.test.js`, `deploy/postgres-foundation.test.js`, `deploy/competition-events-postgres.test.js`) in CI / Docker environment to verify cross-app session bootstrap, scoring, SSE, avatars, and account deletion flows.
  - Verified in GitHub Actions CI on [#162](https://github.com/vhonta-dev/uchiva/pull/162), published via [Publish Uchiva image #51303074263](https://github.com/vhonta-dev/uchiva/actions/runs/51303074263) (`7d1bf063b7e721f5fee788d77c2534cae5e1d1c2` / `sha256:017ca6dc748b4441bd1f38a4af54d2a2650b0d8591f66c9b52b9987614cd523a`), and rolled out in [vhonta-dev/infra#36](https://github.com/vhonta-dev/infra/pull/36) and [vhonta-dev/infra#37](https://github.com/vhonta-dev/infra/pull/37).
