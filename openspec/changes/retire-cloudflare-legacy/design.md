# Design

## Context

Uchiva runs as a single NestJS + static React container on Google Cloud K3s, backed by Cloud SQL PostgreSQL, private Google Cloud Storage, and Firebase Authentication (see archived change `openspec/changes/archive/2026-12-23-migrate-to-gcp`). After cutover, Cloudflare Workers, D1, R2, Durable Objects, Cloudflare Access, Miniflare, and the one-time export/import scripts are no longer executed in production or development.

## Goals / Non-Goals

### Goals

- Delete all unused Cloudflare Worker, D1, R2, Durable Object, Cloudflare Pages, and one-time migration source files, tests, SQL scripts, and documentation.
- Refactor remaining integration tests (`deploy/database.test.js`, `deploy/player-identity.test.js`, `deploy/avatar-store.test-support.js`) to test NestJS directly against PostgreSQL and an in-memory `ObjectStore` without `miniflare`.
- Remove the retired `POST /api/session/access` alias so all clients use `POST /api/session/bootstrap`.
- Update developer, agent, release, and privacy documentation to reflect only the GCP architecture.
- Track remaining low-risk legacy compatibility identifiers in `TODO.md` for controlled follow-up removal.

### Non-Goals

- Changing live PostgreSQL schemas, Kysely queries, GCS avatar/receipt layouts, Firebase authentication flows, or Kubernetes manifests.
- Changing Android phone ↔ Wear OS Data Layer paths (`/ping-pong/*`), HS256 application session JWT `iss`/`aud` claims (`ping-pong` / `ping-pong-api`), or forged-header stripping (`cf-access-jwt-assertion` / `x-ping-pong-*`), which are tracked in `TODO.md` for future staged cleanup.
- Touching live Cloudflare or GCP cloud resources from this change.

## Affected Boundaries and Contracts

### Client-to-API Contract

- **`POST /api/session/bootstrap`** remains the sole session bootstrap endpoint for web, Android, and iPhone clients.
- **`POST /api/session/access`** (previously a transitional alias in `apps/backend/src/sessions/http/sessions.controller.ts`) is removed and now returns `404 Not Found`. Verified that web (`apps/web`), Android (`apps/android`), and Apple (`apps/apple`) clients already call `/api/session/bootstrap`.
- **Browser session storage** (`apps/web/src/shared/api/web-session.ts`): simplifies the internal `storagePrefix` constant to `"uchiva"` while keeping the existing browser cookie/session token contract unchanged.
- **Data ownership & failure handling**: NestJS owns all HTTP routing, session validation, SSE streaming, Web Push delivery, avatar proxy caching, and restartable account deletion. Cross-origin account deletion requests are rejected directly by NestJS (`403`), and unauthenticated/spoofed `/api/internal/account-deletion` calls return `404` directly from NestJS without any front-door Worker.

### Watch-to-Phone Contracts

- Unchanged. Wear OS Data Layer (`/ping-pong/*`) and Apple Watch Connectivity contracts remain intact; `apps/android/wear/.../PointQueue.kt` receives a comment-only update.

### Persistence & Migrations

- NestJS connects exclusively to Cloud SQL PostgreSQL via `PostgresClient` (`apps/backend/src/infrastructure/database/postgres.client.ts`) over verified TLS with separate runtime (`DATABASE_URL`) and migration (`DATABASE_MIGRATION_URL`) roles, compiling queries with Kysely.
- Versioned SQL migrations live exclusively in `apps/backend/src/infrastructure/database/migrations/` and are applied by `apps/backend/src/infrastructure/database/migrate.ts` (and `Makefile` / `npm run migrate:postgres`).
- The unused `D1Client` (`apps/backend/src/infrastructure/database/d1.client.ts`) and historical D1 SQL directory (`deploy/migrations/`) are deleted.
- Access control continues to be enforced inside NestJS guards (`ApplicationSessionGuard`, `FirebaseIdentityGuard`) and service-layer ownership/approval checks.

### Test Infrastructure

- `deploy/avatar-store.test-support.js` provides a pure-JavaScript `memoryObjectStore()` implementing the backend `ObjectStore` interface (`put`, `get`, `delete`, `list`) in place of Miniflare's R2 emulation.
- `deploy/database.test.js` removes Miniflare, D1, and `fetchPrivateSite` helpers/tests, keeping full PostgreSQL + NestJS integration coverage (games, competitions, friendships, invitations, stats, SSE, avatars, Web Push, account deletion, security headers, and origin checks).
- `deploy/player-identity.test.js` verifies `POST /api/session/access` returns `404` and tests native sign-in via `POST /api/session/bootstrap`.
- `deploy/generate-vapid-keys.mjs` inlines its small `base64Url` helper instead of importing from deleted `deploy/push-gateway.js`.
- `package.json` removes `miniflare` and moves `jose` (only used by `deploy/firebase-identity.test.js` and `deploy/player-identity.test.js`) from `dependencies` to `devDependencies`.

## Workspace Mapping

- **Root & Build**: `package.json`, `package-lock.json`, `Makefile`, `Dockerfile`, `.dockerignore`, `.gitignore`, delete `wrangler.jsonc`.
- **`apps/backend`**: Delete `src/infrastructure/database/d1.client.ts`; update `src/sessions/http/sessions.controller.ts` and `AGENTS.md`.
- **`apps/web`**: Delete `src/pages/about/public/_headers`; update `src/shared/api/web-session.ts` and `privacy.html`.
- **`apps/android/wear`**: Update comment in `PointQueue.kt`.
- **`deploy/`**: Delete Worker/gateway/Durable Object/private-site/migration scripts and tests and `deploy/migrations/`; refactor `avatar-store.test-support.js`, `database.test.js`, `player-identity.test.js`, and `generate-vapid-keys.mjs`.
- **Docs & OpenSpec**: Delete `GCP-MIGRATION.md`, `UCHIVA-MIGRATION.md`, `docs/gcloud-migration-plan.md`; update `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `TODO.md`, `openspec/config.yaml`, and `docs/release/{account-deletion,data-safety,google-play-release,google-play-checklist}.md`.
