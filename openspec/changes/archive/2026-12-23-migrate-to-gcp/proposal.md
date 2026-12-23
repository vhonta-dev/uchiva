# Proposal

## Why

Uchiva currently depends on Cloudflare Access, Worker-specific gateways, D1 and R2. The shared VHonta Dev platform now provides Kubernetes, PostgreSQL, private Google Cloud Storage and a dedicated Firebase identity project, enabling a simpler application deployment and self-service sign-in with owner approval.

## What Changes

- Deploy the existing NestJS API and React web application as one container on the shared K3s runtime, retaining `https://uchiva.vhonta.dev` and public showcase, privacy and account-deletion routes.
- Move persistence from D1 to the enrolled PostgreSQL database using Kysely, versioned PostgreSQL migrations and transactional concurrency control. Move private avatars from R2 to the enrolled GCS bucket.
- Replace Cloudflare Access with Firebase Authentication using Google and Apple. Keep Uchiva's existing seven-day device/browser sessions, refresh rotation and authorization checks. Link verified existing players to Firebase UIDs while preserving their player IDs.
- Allow self-service profile requests after social sign-in. Require owner approval before a new account accesses private player and game data. Provide an authenticated web admin page to approve, reject or suspend accounts. Existing migrated players start approved unless pending deletion.
- Move live competition SSE, avatar serialization, Web Push and restartable account deletion into NestJS. Include Firebase account erasure in the deletion process.
- Preserve existing scoring, history, friendships, statistics, invitations, watch pairing, and live-update behavior across the web, Android, Wear OS, iPhone and Apple Watch surfaces.
- Use a planned maintenance window to export and migrate the production data and avatars, verify the import, and cut over together with the shared platform onboarding.
- **BREAKING**: Require a fresh sign-in at cutover and updated phone app builds for Firebase sign-in. Retire Cloudflare authentication and Worker routes after the verified cutover. Existing player and game identities remain available.

## Capabilities

### New Capabilities

- `data-continuity`: preserve existing application data, identity references and integrity through a storage migration and verified recovery.

### Modified Capabilities

- `application-sessions`: establish device sessions using verified Firebase identity, retain independent session lifecycle and invalidate legacy credentials at the migration.
- `player-registration`: self-service sign-in, durable Firebase UID links, owner approval and access administration across clients.
- `account-deletion`: verify Firebase identity and erase application-specific Firebase accounts as part of recoverable deletion.

## Impact

- `apps/backend`: PostgreSQL DAOs and migrations, Firebase verification and account lifecycle, approval administration, HTTP security, SSE, storage, notifications and deletion processing.
- `apps/web`: Firebase social sign-in, pending approval and admin flows, public pages, existing cookie sessions, and showcase review.
- `apps/android/mobile` and `apps/apple/iPhone`: native Firebase sign-in, pending approval and identity/session reconciliation. Paired Wear OS and Apple Watch continue to use their existing phone bridges and clear stale account scope after cutover.
- `deploy`, `Dockerfile`, CI, developer documentation and OpenSpec project context: replace Worker execution and D1 integration tests with native application runtime, migrations and PostgreSQL integration tests. Retain the source export/import procedure until migration has been verified.
- Coordinate with [shared `onboard-uchiva`](https://github.com/vhonta-dev/specs/tree/main/openspec/changes/onboard-uchiva) and [`prepare-application-identity`](https://github.com/vhonta-dev/specs/tree/main/openspec/changes/prepare-application-identity). Platform provisioning and production routing belong in [infra](https://github.com/vhonta-dev/infra).
