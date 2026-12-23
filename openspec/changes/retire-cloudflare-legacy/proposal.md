# Proposal

## Why

The `migrate-to-gcp` change moved Uchiva's production runtime, database, avatar storage, and authentication onto the shared Google Cloud K3s platform (Cloud SQL PostgreSQL, private GCS, and Firebase Authentication) and has been verified and archived as `openspec/changes/archive/2026-12-23-migrate-to-gcp`.

Legacy Cloudflare Workers, D1, R2, Durable Objects, Cloudflare Access, Miniflare test harnesses, one-time D1-to-PostgreSQL and R2-to-GCS migration scripts, historical D1 SQL migrations, and obsolete Whisper/Workers AI documentation remained in the repository after cutover. Keeping dead Worker gateways, dual-storage test harnesses, and stale docs creates maintenance overhead and misleads contributors and agents about the live architecture.

## What Changes

- Remove Cloudflare Worker runtime, gateway, Durable Object, Wrangler configuration, and Miniflare dependencies (`wrangler.jsonc`, `deploy/worker.js`, `deploy/*-gateway.js`, `deploy/competition-events.js`, `deploy/private-site.js`, `deploy/application-session-routes.js`, `apps/backend/src/infrastructure/database/d1.client.ts`, `apps/web/src/pages/about/public/_headers`, and `miniflare` in `package.json`).
- Remove one-time Cloudflare-to-GCP migration scripts, tests, historical D1 SQL migrations (`deploy/migrations/`), and migration planning docs (`GCP-MIGRATION.md`, `UCHIVA-MIGRATION.md`, `docs/gcloud-migration-plan.md`), while preserving active container image build documentation (`publish-image.yml`) in `README.md`.
- Refactor backend integration tests (`deploy/database.test.js`, `deploy/player-identity.test.js`, `deploy/avatar-store.test-support.js`) to run strictly against the NestJS runtime, PostgreSQL, and an in-memory object store without Miniflare or D1.
- Remove the retired `POST /api/session/access` alias from `SessionsController` (retaining `POST /api/session/bootstrap`) and simplify the web client session storage key prefix in `apps/web/src/shared/api/web-session.ts`.
- Remove the obsolete Cloudflare Workers AI / Whisper paragraph from `apps/web/privacy.html` and update release documentation (`docs/release/*`), architecture and agent guides (`README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `apps/backend/AGENTS.md`, `openspec/config.yaml`), and `TODO.md` to reflect the GCP-only runtime.
- Defer removal of remaining backwards-compatible runtime guards and wire-protocol identifiers (forged-header stripping in `ApplicationSessionGuard`, HS256 JWT `iss`/`aud` `ping-pong`/`ping-pong-api`, and Wear OS Data Layer `/ping-pong/*` paths) as tracked items in `TODO.md`.

## Affected Surfaces

- **Backend (`apps/backend`)**: Remove unused `D1Client` and the deprecated `POST /api/session/access` route alias; keep PostgreSQL + Kysely, GCS storage, Firebase Auth, SSE, Web Push, and account deletion intact. No architecture change to the live GCP deployment.
- **Web (`apps/web`)**: Remove Cloudflare Pages `_headers`, simplify `storagePrefix` in `web-session.ts` to `"uchiva"`, and remove the obsolete Workers AI / Whisper privacy notice paragraph.
- **Android / Wear OS (`apps/android`)**: Comment-only cleanup in `PointQueue.kt` (`"D1 stays authoritative."` -> `"The backend database stays authoritative."`). No runtime or Data Layer protocol changes.
- **Apple / iPhone / Apple Watch (`apps/apple`)**: No code changes; native clients already use `POST /api/session/bootstrap`.
- **Deploy, Build, Tests, and Docs (`deploy/`, `Makefile`, `Dockerfile`, `docs/`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `openspec/config.yaml`, `TODO.md`)**: Remove Worker/Miniflare/D1/migration artifacts and update documentation and tests to describe only the GCP runtime.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None — this change retires deprecated Cloudflare infrastructure and migration artifacts following the completed `2026-12-23-migrate-to-gcp` change without altering any active product capability requirements in `openspec/specs/`.

## Impact

- Eliminates `miniflare` and all Cloudflare Worker / D1 / R2 / Durable Object runtime code and tests from the repository.
- Simplifies local and CI builds (`Dockerfile`, `Makefile`, `package.json`, `package-lock.json`).
- Aligns privacy, Play Store release checklists, and repository architecture documentation with the production Google Cloud K3s + Cloud SQL PostgreSQL + GCS + Firebase stack.
