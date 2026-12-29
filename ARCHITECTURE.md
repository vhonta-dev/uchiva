# Uchiva architecture

The responsive web, Android, and iPhone apps share one NestJS HTTP API under `/api`. NestJS serves the authenticated React dashboard and the public `/about`, `/privacy`, and `/delete-account` pages from a single container on the shared Google Cloud K3s cluster behind Traefik HTTPS ingress. NestJS owns authentication verification, player registration and moderation, game authorization, persistence, private avatar storage, live updates, Web Push, and account deletion acceptance, while a daily Kubernetes `CronJob` runs unified background housekeeping.

## Authentication and session boundary

Clients sign in with Google or Apple through the dedicated `vhonta-uchiva-auth` Firebase Authentication project and send the Firebase ID token to `POST /api/session/bootstrap`. NestJS verifies the token signature, issuer, audience, expiry, and account status, resolves or links the player's Firebase UID, checks approval and deletion state, and issues a seven-day Uchiva application session (one-hour signed JWT access token plus a revocable refresh token). Web clients receive same-origin `HttpOnly` `Secure` cookies; native Android and iPhone apps receive bearer credentials and store them in Android Keystore or iOS Keychain.

[`ApplicationSessionGuard`](apps/backend/src/sessions/http/application-session.guard.ts) enforces default-deny authorization across `/api`, validates same-origin headers on cookie mutations, strips forged legacy proxy headers, and attaches the full active player principal from a single `JOIN active_players` lookup so controllers reuse it without redundant database round-trips.

Verified identities without a profile receive a short-lived registration grant. When they submit a display name to `POST /api/session/registration`, NestJS creates an approved player and exchanges the grant for an application session. Existing profiles keep their saved approval status. The owner can suspend an approved player to revoke their sessions and block further access.

## Feature entitlements

The [entitlement module](apps/backend/src/entitlements/entitlements.module.ts) stores capabilities, tier composition, explicit player-to-tier assignments, and owner mutation audit records in PostgreSQL. Migration `0009-entitlements` seeds Free and its required head-to-head Stats capability. It references the native player key created by `0008-native-uuid-keys`. Apply both migrations before deploying the entitlement backend. Every approved account receives Free automatically.

The owning feature service checks the database using the verified Uchiva player ID. Effective access combines the implicit Free tier with the account's unexpired, unrevoked tier assignments. Authentication, approval, and feature-specific permissions continue to apply independently. The [owner API guide](docs/entitlements.md) describes how to manage tiers and assignments through the existing owner identity.

## Persistence and private storage

NestJS owns the database schema types, Kysely query compilation, and versioned migrations in [`apps/backend/src/infrastructure/database/migrations`](apps/backend/src/infrastructure/database/migrations). It connects directly to Cloud SQL PostgreSQL over verified TLS (`PGSSLMODE` + `PGSSLROOTCERT`) with TCP keep-alive enabled and separate runtime, migration, and housekeeping connection limits:

- Runtime connections use a bounded pool (default `4`, configurable via `PGPOOL_MAX`) plus one dedicated `LISTEN` connection for live events, while the daily housekeeping `CronJob` runs with `PGPOOL_MAX=1` inside the `7`-connection `uchiva_runtime` budget.
- Multi-query reads use `repeatable read` `read only` transactions for consistent snapshots.
- Invariant-sensitive writes use scoped transaction-level PostgreSQL advisory locks (`pg_advisory_xact_lock`) alongside database constraints and triggers: competition-local mutations lock `(81724003, hashtext(competitionId))`, cross-competition active-game transitions acquire sorted per-player locks `(81724004, hashtext(playerId))` before the competition lock, per-player avatar/deletion transitions lock `(81724002, hashtext(playerId))`, rare global identity/deletion acceptance locks `81724001`, and independent single-row tables (`push_subscriptions`, `watch_readiness`, `game_invitations`, `application_sessions`, profile updates) execute lock-free.
- Finished games persist precomputed summary rows in `game_metrics` (maintained inside the finishing/correction/reopen transaction) so head-to-head analytics aggregate without replaying full rally history across all older games.
- Schema migrations run only under the migration role via `npm run migrate -w @uchiva/backend`.

The shared [database provider](apps/backend/src/infrastructure/database/database.ts) and [PostgreSQL config](apps/backend/src/infrastructure/database/postgres.ts) wrap Kysely and `pg`. The [backend development guide](apps/backend/AGENTS.md) traces scoring from the route through the service and DAO.

Private profile photos and immutable account-deletion receipts are stored in the enrolled private Google Cloud Storage bucket (`ASSET_BUCKET`) accessed via short-lived workload identity credentials in [`AvatarStorage`](apps/backend/src/infrastructure/avatars/avatar-storage.client.ts). All GCS HTTP calls execute outside open database transactions; short per-player advisory locks guard only the database state transitions. Photo bytes may be reused from the bounded 24 MiB server cache after each request passes authorization.

Migration `0008-native-uuid-keys` converts internal PostgreSQL identities and their references to native UUIDs. The API continues to return IDs as strings. Firebase identifiers, credential digests, action and event keys, and IDs inside persisted JSON keep their existing formats. The migration rejects noncanonical UUIDs before converting data. It requires a coordinated cutover because earlier binaries still use text comparisons against converted columns.

Validate each environment by applying migrations and checking `GET /api/health` and `GET /api/db/health`. Local integration tests exercise NestJS and Kysely against isolated TLS-verified PostgreSQL containers, including concurrent scoring, session rotation, avatar caching, and daily housekeeping.

## Player discovery and photos

`POST /api/players/search` accepts `{ query }` from an approved player. PostgreSQL matches NFC-normalized names case-insensitively with a deterministic ICU collation. One-character searches require an exact name. Exact matches rank before prefixes and other literal substring matches. The endpoint returns at most 20 `{ id, displayName }` records under `players`. A PostgreSQL counter allows 30 requests per minute per player across sessions and replicas. Throttled requests return `429` with `Retry-After`. The daily worker prunes expired counters.

`GET /api/me/friendships` returns the viewer's relationships with the eligible counterparty's `playerId`, `displayName`, and `status`. `GET /api/competitions/roster-suggestions` returns at most three eligible opponents ranked by the viewer's completed games, most recent shared game creation time, and player ID. The regular session, profile, registration, and deletion responses omit verified email. Only owner moderation returns it.

`GET /api/players` keeps the legacy `{ players: [{ id, displayName }] }` response for older roster forms. It returns the signed-in player and their active, approved accepted friends with `Cache-Control: private, no-store`. The caller's entry lets older forms include the organizer when creating a competition.

`GET /api/players/:id/avatar` returns the current image to the approved player or an approved, active accepted friend. The endpoint authorizes before reading the server byte cache or private storage. An unavailable or unauthorized photo returns `404`. Responses use `Cache-Control: private, no-store` and omit image validators. Web and phone clients hold photos in the current viewer's presentation state. Regular player projections omit photo URLs and storage metadata.

### Cutover

Apply migration `0011-player-search` under the migration role before starting the new API or housekeeping worker. Verify the migration with the runtime role and check API health. The migration adds only the ICU collation and the quota table. Existing profiles, relationships, games, and photo objects need no backfill.

On the trusted staging origin, set `ALLOW_LEGACY_AVATAR_ROUTE=true` to exercise old versioned avatar requests during the overlap. They serve only the current version after the same authorization as the new endpoint and use the same non-storable image response. Test both authorized and denied reads with conditional headers. At cutover, deploy the updated web bundle with the API, coordinate native releases, and leave the overlap flag unset. The old versioned avatar route then returns a non-storable `410` to signed-in callers. The compatibility list still supplies roster choices. Older clients that require email fields may fail to decode profile and signup responses.

Keep public traffic on the privacy-restricted API while recovering from a regression. If a binary rollback is necessary, block public access to `/api` at ingress before routing traffic to the earlier binary. Keep the public information pages available while the API fence is in place. Keep migration `0011` in place and use a forward fix to restore affected flows.

## Live competition updates

Competition reads use the verified session and the visibility predicate in [`competition-visibility.queries.ts`](apps/backend/src/competitions/persistence/competition-visibility.queries.ts). The approved Uchiva owner sees all available games. Competitors and the current game organizer see their games. A spectator needs an accepted friendship with every registered competitor. The backend filters game rows and rematch links, and clients count roster wins from the returned results.

Competition details include a PostgreSQL revision committed with each game change. Inside the committing transaction, PostgreSQL emits a `NOTIFY` event with the competition ID and revision. [`CompetitionEventsService`](apps/backend/src/competitions/competition-events.service.ts) maintains one dedicated `LISTEN` connection. It coalesces updates, rechecks each session and its competition access, and sends a revision hint at `GET /api/competitions/:id/events` when the viewer's saved projection changes. Heartbeats also recheck access and catch friendship changes that do not advance the competition revision. Streams carry refresh hints, handle TCP backpressure via `drain`, and enforce subscriber limits and session-capped 14-minute leases (`840_000` ms).

The web, Android phone, and iPhone clients treat events as requests to refresh the authenticated competition detail. Only the saved snapshot advances the displayed revision. Foreground polling catches writes if a hint is missed or the stream reconnects. All game writes go through ordinary NestJS HTTP routes.

## Web Push and daily housekeeping

[`PushClient`](apps/backend/src/infrastructure/push.client.ts) encrypts and sends best-effort Web Push alerts (switch-hands and scorer takeover) after scoring commits through the configured restricted HTTPS egress proxy (`WEB_PUSH_PROXY_URL`) using VAPID keys, removing expired subscriptions on `404`/`410`.

[`AccountDeletionService`](apps/backend/src/account-deletion/account-deletion.service.ts) handles deletion acceptance synchronously (fencing the account, revoking all sessions, and writing an immutable private receipt in GCS before returning). Background completion runs in the standalone daily CLI worker [`run-housekeeping.ts`](apps/backend/src/account-deletion/run-housekeeping.ts) (`PGPOOL_MAX=1`, graceful `SIGTERM`, bounded wall-clock budget), which drains due `account_deletions` via `FOR UPDATE SKIP LOCKED`, prunes expired `firebase_deletion_tombstones`, prunes expired/revoked auth and `watch_readiness` rows, and purges eligible `avatar_cleanup` GCS objects. Restored backups reconcile accepted deletions via `reconcile-receipts.js` before opening traffic.

## Paired watch scoring

Wear OS relays through Android using the Wear OS Data Layer. Apple Watch relays through iPhone using Watch Connectivity. The Apple pairing exchanges [versioned messages](apps/apple/Sources/UchivaCore/WatchProtocol.swift) for game offers, compact snapshots, scoring actions, and invitation handoff. The [iPhone bridge](apps/apple/iPhone/Watch/PhoneWatchBridge.swift) confirms the current player and sends the same authenticated game requests used by the phone UI. Session credentials stay in the iPhone Keychain; watches hold no Firebase credentials.

Both watches persist point intents before displaying them, send them in order with stable action IDs, and derive the displayed score from the latest authorized snapshot and remaining local points. A lost reply triggers reconciliation with the phone. A different signed-in scope clears previous game data and pending actions. NestJS and PostgreSQL remain authoritative for revisions, scoring access, and results.
