# Uchiva architecture

The responsive web, Android, and iPhone apps share one NestJS HTTP API under `/api`. NestJS serves the authenticated React dashboard and the public `/about`, `/privacy`, and `/delete-account` pages from a single container on the shared Google Cloud K3s cluster behind Traefik HTTPS ingress. NestJS owns authentication verification, owner-managed player approval, game authorization, persistence, private avatar storage, live updates, Web Push, and account deletion processing.

## Authentication and session boundary

Clients sign in with Google or Apple through the dedicated `vhonta-uchiva-auth` Firebase Authentication project and send the Firebase ID token to `POST /api/session/bootstrap`. NestJS verifies the token signature, issuer, audience, expiry, and account status, resolves or links the player's Firebase UID, checks approval and deletion state, and issues a seven-day Uchiva application session (one-hour signed JWT access token plus a revocable refresh token). Web clients receive same-origin `HttpOnly` `Secure` cookies; native Android and iPhone apps receive bearer credentials and store them in Android Keystore or iOS Keychain.

[`ApplicationSessionGuard`](apps/backend/src/sessions/http/application-session.guard.ts) enforces default-deny authorization across `/api`, validates same-origin headers on cookie mutations, and strips any forged legacy proxy headers.

## Persistence and private storage

NestJS owns the database schema types, Kysely query compilation, and versioned migrations in [`apps/backend/src/infrastructure/database/migrations`](apps/backend/src/infrastructure/database/migrations). It connects directly to Cloud SQL PostgreSQL over verified TLS (`PGSSLMODE` + `PGSSLROOTCERT`) with separate runtime and migration roles:

- Runtime connections use a bounded pool (up to four connections) plus one dedicated `LISTEN` connection for live events, staying within the shared five-connection budget.
- Multi-query reads use `repeatable read` `read only` transactions for consistent snapshots.
- Invariant-sensitive writes serialize short database transactions using transaction-scoped PostgreSQL advisory locks (`pg_advisory_xact_lock`) alongside database constraints and triggers.
- Schema migrations run only under the migration role via `npm run migrate -w @uchiva/backend`.

The shared [database provider](apps/backend/src/infrastructure/database/database.ts) and [PostgreSQL config](apps/backend/src/infrastructure/database/postgres.ts) wrap Kysely and `pg`. The [backend development guide](apps/backend/AGENTS.md) traces scoring from the route through the service and DAO.

Private profile photos and immutable account-deletion receipts are stored in the enrolled private Google Cloud Storage bucket (`ASSET_BUCKET`) accessed via short-lived workload identity credentials in [`AvatarStorage`](apps/backend/src/infrastructure/avatars/avatar-storage.client.ts). Per-player database advisory locks serialize avatar uploads against account-deletion prefix purges.

Validate each environment by applying migrations and checking `GET /api/health` and `GET /api/db/health`. Local integration tests exercise NestJS and Kysely against isolated TLS-verified PostgreSQL containers, including concurrent closure, session rotation, and account deletion.

## Live competition updates

Competition details include a PostgreSQL revision committed with each game change. Inside the committing transaction, PostgreSQL emits a `NOTIFY` event with the competition ID and revision. [`CompetitionEventsService`](apps/backend/src/competitions/competition-events.service.ts) maintains a single dedicated `LISTEN` connection and dispatches lightweight revision hints to authenticated SSE subscribers at `GET /api/competitions/:id/events`. Streams hold no game data and enforce bounded subscriber capacity and session-capped two-minute leases.

The web, Android phone, and iPhone clients treat events as requests to refresh the authenticated competition detail. Only the saved snapshot advances the displayed revision. Foreground polling catches writes if a hint is missed or the stream reconnects. All game writes go through ordinary NestJS HTTP routes.

## Web Push and account deletion

[`PushClient`](apps/backend/src/infrastructure/push.client.ts) encrypts and sends best-effort Web Push alerts (switch-hands and scorer takeover) after scoring commits through the configured restricted HTTPS egress proxy (`WEB_PUSH_PROXY_URL`) using VAPID keys, removing expired subscriptions on `404`/`410`.

[`AccountDeletionService`](apps/backend/src/account-deletion/account-deletion.service.ts) runs a bounded in-process interval processor with durable PostgreSQL claims and leases. Accepted deletions fence the account, revoke all sessions, write an immutable private receipt in GCS before returning, delete database records and GCS avatar objects, and remove the exact Firebase user. Restored backups reconcile accepted deletions via `reconcile-receipts.js` before opening traffic.

## Paired watch scoring

Wear OS relays through Android using the Wear OS Data Layer. Apple Watch relays through iPhone using Watch Connectivity. The Apple pairing exchanges [versioned messages](apps/apple/Sources/UchivaCore/WatchProtocol.swift) for game offers, compact snapshots, scoring actions, and invitation handoff. The [iPhone bridge](apps/apple/iPhone/Watch/PhoneWatchBridge.swift) confirms the current player and sends the same authenticated game requests used by the phone UI. Session credentials stay in the iPhone Keychain; watches hold no Firebase credentials.

Both watches persist point intents before displaying them, send them in order with stable action IDs, and derive the displayed score from the latest authorized snapshot and remaining local points. A lost reply triggers reconciliation with the phone. A different signed-in scope clears previous game data and pending actions. NestJS and PostgreSQL remain authoritative for revisions, scoring access, and results.
