# Design

## Context

Uchiva runs as a single NestJS + static web container on a shared K3s `e2-medium` node backed by a `db-f1-micro` Cloud SQL PostgreSQL 17 instance (`PD_SSD`). The database schema in [`0001-baseline.ts`](../../../../apps/backend/src/infrastructure/database/migrations/0001-baseline.ts) through `0004-firebase-deletions.ts` preserved the Cloudflare D1 schema directly, including SQLite workarounds (single global writer lock, manual `competition_point_actions` table, BINARY string-range prefix deletes, 15s polling loop, 2-minute SSE leases).

## Goals / Non-Goals

**Goals:**
- Optimize PostgreSQL indexing, query plans, locking granularity, and connection-pool usage without breaking existing client API contracts or rewriting column types.
- Move all periodic cleanup (account deletions, tombstones, expired sessions/grants/readiness, retired avatars) into a single daily K8s `CronJob` CLI worker (`run-housekeeping.js`) so the web pod runs zero idle DB polling.
- Fix backend HTTP/SSE/avatar caching inefficiencies (immutable avatar & static headers, LRU avatar cache, Node keep-alive alignment, 14-minute SSE leases, TCP backpressure handling).

**Non-Goals:**
- Changing column data types (`TEXT` timestamps, `TEXT` UUIDs, `TEXT` JSON) — tracked as a separate future schema modernization change.
- Changing watch-to-phone or client-to-API scoring payloads (handled in `optimize-watch-and-mobile-scoring`).

## Architecture & Persistence Design

### 1. PostgreSQL Connection, Access & Migration Boundary

- NestJS connects to Cloud SQL PostgreSQL over verified TLS (`PGSSLMODE=verify-ca|verify-full` + `PGSSLROOTCERT`) via [`postgres.ts`](../../../../apps/backend/src/infrastructure/database/postgres.ts).
- **Pool configuration:**
  - Support `PGPOOL_MAX` env override (default `4` for `runtime`, `2` for `migration`, `1` for `housekeeping` CLI worker) and enable TCP `keepAlive: true` with `keepAliveInitialDelayMillis: 10_000`.
  - Keep `idle_in_transaction_session_timeout: 15_000` (down from `30_000` once GCS HTTP calls no longer run inside transactions) and log unexpected PostgreSQL errors (SQLSTATE/code, never credentials or SQL parameters) in [`Database.execute`](../../../../apps/backend/src/infrastructure/database/database.ts) before throwing `503`.
- **Migration delivery (`0005-performance-indexes.ts`):**
  - Applied strictly under `uchiva_migration` (`npm run migrate -w @uchiva/backend` via the `uchiva-operations` migration Job) **before** deploying the new application image and enabling the daily `CronJob`.
  - `uchiva_runtime` keeps DML-only grants (`SELECT, INSERT, UPDATE, DELETE`) via PostgreSQL default privileges configured by `provision.sh`.
  - Migration `0005` verifies `competition_point_actions` contains zero rows before dropping it, updates `available_competition_games` and `delete_game_dependencies`, creates/replaces indexes, sets `ALTER TABLE competition_games SET (fillfactor = 85)`, and creates + backfills `game_metrics`.

### 2. Index & Schema Refinements (`0005-performance-indexes.ts`)

- **Foreign-key & deletion-path indexes:**
  - `competition_games(first_server_id) WHERE first_server_id IS NOT NULL`
  - `game_scoring_mode_actions(actor_id)`
  - `player_approval_decisions(actor_id) WHERE actor_id IS NOT NULL`
  - `player_identity_recoveries(player_id)` and `(actor_id) WHERE actor_id IS NOT NULL`
  - `application_sessions(firebase_uid) WHERE firebase_uid IS NOT NULL`
- **Query-driven indexes:**
  - `competition_games` head-to-head pair index: `(LEAST(first_player_id, second_player_id), GREATEST(first_player_id, second_player_id), created_at DESC, id DESC)` — `StatsDao.pairHistory` & `olderFinishedGames` rewrite their pair predicate to match `LEAST(...) = $1 AND GREATEST(...) = $2`.
  - `competitions(created_at DESC, id ASC)` for `CompetitionsDao.list`.
  - `avatar_cleanup(eligible_at)` and `avatar_cleanup(object_key text_pattern_ops)` for prefix deletion (`LIKE $1 ESCAPE '\'`).
  - `players(avatar_key) WHERE avatar_key IS NOT NULL` and `players(display_name, id) INCLUDE (avatar_key) WHERE approval_status = 'approved'`.
  - `firebase_deletion_tombstones(expires_at)`.
  - Partial indexes: `competition_games(competition_id) WHERE status = 'in_progress'`, `game_events(game_id, sequence) WHERE kind = 'rematch_started'`, `game_events(game_id, sequence DESC) INCLUDE (command_id) WHERE kind = 'point_awarded'`.
- **Stale/suboptimal index replacements:**
  - Replace `account_deletions_available(available_at, player_id)` with `(available_at, job_id)`.
  - Replace `game_invitations_pending_by_recipient(recipient_id, created_at, id)` with `(recipient_id, invitation_sequence DESC) WHERE acknowledged_at IS NULL`.
  - Convert nullable indexes (`rematch_of_id`, `target_command_id`, `actor_id`, `account_deletions.game_id`) to partial `WHERE ... IS NOT NULL` indexes (and include `(competition_id, created_revision, id)` on `rematch_of_id`).
  - Expand `game_events_by_command` to `(game_id, command_id, kind, sequence) INCLUDE (occurred_at)` and `push_subscriptions_player` to `(player_id, last_success_at DESC NULLS LAST, created_at DESC)`.
  - Add partial active session index `application_sessions(player_id, expires_at) WHERE revoked_at IS NULL` and covering `competition_games` player indexes (`INCLUDE (status, second_player_id)` / `INCLUDE (status, first_player_id)`).
- **Double-increment bug fix:** Remove explicit `revision = revision + 1` in `AccountDeletionDao.resolveOneCompetition` when `ended_at` is set (since `competition_end_revision` trigger already increments `revision`).

### 3. Scoped Locking & Transaction Boundaries

- **Competition/Game invariants:** Replace global `pg_advisory_xact_lock(81724001)` with `pg_advisory_xact_lock(81724003, hashtext(competitionId))` for competition-local writes (scoring, corrections, mode switches, takeovers, dismissals, closure). For cross-competition invariants (single-live-game-per-player check when starting/rematching/reopening a game), acquire deterministic ordered per-player advisory locks `pg_advisory_xact_lock(81724004, hashtext(playerId))` on both participants (sorted by `playerId` to prevent deadlocks).
- **Account deletion acceptance & claims:** Use `FOR UPDATE SKIP LOCKED` in `AccountDeletionDao.claim`; keep per-player lock `81724002` only for short DB-only transitions, **never** spanning GCS HTTP requests:
  - **`AvatarsService.uploadAvatar`:** Upload the new `<playerId>/<uuid>.webp` object to GCS **before** opening the DB transaction. Inside a short DB transaction (holding `81724002`), verify the player is still active (not pending deletion) and update `players.avatar_key`; if the player entered deletion concurrently, best-effort delete the just-uploaded GCS key after rollback (any leftover object is still swept by `purgePlayer` or `avatar_cleanup`).
  - **`AccountDeletionService` GCS purge:** Verify lease in DB, release the DB connection, run `storage.purgePlayer(playerId)` against GCS, then re-verify lease in a short DB write on completion. Because `account_deletions` already fences `uploadAvatar` inside its DB check, no new avatar can be committed for a deleting player.
- **Lock-free single-row writes:** Drop advisory locks from `PushDao.*`, `PlayersDao.updateProfile`, `GameInvitationsDao.acknowledge`, `SessionsDao.rotate`/`revoke`, `watch_readiness`, and housekeeping pruning deletes.

### 4. Request, Scoring & Analytics Hot Paths

- **Single-query auth + player principal:** Rewrite `SessionsDao.findActiveIdentity` to `JOIN active_players AS p ON p.id = s.player_id` returning full `PlayerRecord` fields; attach the loaded player to `request[applicationPrincipal]` so controllers skip `PlayersService.require()`'s second DB query.
- **SSE connect check:** `GET /api/competitions/:id/events` queries only `SELECT revision FROM competitions WHERE id = $1` (verifying existence without running the 4-query `detail()` transaction).
- **Scoring write compaction:** `CompetitionsService.awardPoint` delegates validation directly to the atomic `recordPoint` write transaction, skips `historyWrites.finished` when `status === 'in_progress'`, and returns the updated game state via `RETURNING *` / writable CTEs (reducing 10 locked RTTs to 2–3).
- **Correction target summary on `GET /api/competitions/:id`:** Instead of fetching and replaying every `game_commands` row for every unlocked game on every competition detail load, compute only the latest eligible undo/redo pointers per unlocked game (either via a compact lateral query / stored summary columns updated on point/undo/redo, keeping `replayCorrections` for single-game history/correction validation).
- **Precomputed `game_metrics` table:** Store per-finished-game summary metrics (winner, scores, duration, deuce flag, lead changes, biggest lead, winner deficit, game-point stats, longest runs, turning point, start/end timestamps) keyed by `game_id` (`ON DELETE CASCADE`). Upsert synchronously when a game finishes or is corrected (`undo`/`redo`), delete if a finished game is reopened via undo. `StatsService.headToHead` reads compact `game_metrics` rows + SQL `COUNT(*) FILTER (WHERE status <> 'finished')` for `excludedGames`, only fetching rally progressions for the latest page (`GAME_PAGE_SIZE = 10`).

### 5. Daily Unified Housekeeping CLI (`run-housekeeping.ts`)

- New entrypoint `apps/backend/src/account-deletion/run-housekeeping.ts` compiled to `apps/backend/dist/account-deletion/run-housekeeping.js`.
- Instantiates `Database` with `PGPOOL_MAX=1` (no HTTP server, no `LISTEN` client), `AccountDeletionDao`, `AvatarStorage`, `FirebaseIdentityService`, `SessionsDao`, and `PlayersDao`.
- Execution order on each daily run (bounded by configurable wall-clock budget, default `480_000` ms inside the 600s K8s `activeDeadlineSeconds`, handling `SIGTERM` gracefully):
  1. **Drain pending `account_deletions`:** Loop claiming due rows (`available_at <= now` and expired/null lease), executing bounded DB/GCS/Firebase steps while releasing locks between steps and renewing leases before the 45s expiry, until no due jobs remain or the time budget is reached.
  2. **Prune expired `firebase_deletion_tombstones`** (`expires_at <= now`, batched).
  3. **Prune expired/revoked auth state:** Delete rows older than retention grace (`> 7 days` past `expires_at` or `revoked_at` to preserve recent audit/replay diagnostics) from `application_sessions`, `application_session_consumed_tokens`, `application_registration_grants`, `application_session_recoveries`, and expired `watch_readiness`.
  4. **Purge retired avatars:** Process eligible `avatar_cleanup` rows (`eligible_at <= now`), deleting unreferenced GCS objects outside DB transactions and removing completed rows.
- Emit structured JSON summary logs (counts of deletions processed, tombstones/sessions/avatars pruned, duration, errors — zero PII or secrets) and exit non-zero only on fatal unhandled failures so K8s tracks failed jobs accurately.
- Remove `setInterval(..., 15_000)` from `AccountDeletionService.onModuleInit()`. Keep `runScheduled()` / `runBatch()` callable for integration tests and optional local-dev invocation.

### 6. HTTP, SSE & Avatar Caching

- **HTTP server (`apps/backend/src/index.ts`):** Configure `server.keepAliveTimeout = 65_000`, `server.headersTimeout = 66_000`, `app.disable("x-powered-by")`. Set `Cache-Control: public, max-age=31536000, immutable` for hashed Vite `/assets/*` while keeping `no-cache` on HTML entrypoints.
- **Avatar caching (`avatars.controller.ts` & `avatars.service.ts`):** Override guard's `no-store` header on `GET /api/players/:id/avatar/:version` with `Cache-Control: private, max-age=31536000, immutable` and `ETag: "${version}"`; return `304 Not Modified` immediately when `If-None-Match` matches (after auth + active player check, before touching GCS). Add a bounded in-memory LRU cache (max 24 MiB total bytes) keyed by `avatarKey`, avoiding `Uint8Array.from(bytes)` extra buffer copy in `avatar-storage.client.ts`.
- **SSE (`competition-events.service.ts`):** Raise `leaseMs` from `120_000` to `840_000` (14m, under Traefik's 900s `writeTimeout`, still capped by session `expiresAt`); on `response.write(frame) === false`, wait for `drain` (closing only if a subscriber stalls across consecutive heartbeats); add capped exponential backoff + warning logs on `LISTEN` reconnects.
- **JWT key parsing (`access-token.ts`, `refresh-sessions.service.ts`):** Memoize parsed signing and recovery keys keyed by raw `process.env` string value so tests overriding `process.env` keep working with zero per-request `JSON.parse`.

## Risks / Trade-offs

- **Daily deletion completion window:** Deleting an account still fences it and revokes sessions immediately in HTTP `202`, but competition handoffs and Firebase user removal wait until the next daily `04:30 UTC` CronJob run (acceptable at current scale; operators can trigger an ad-hoc Job via `kubectl create job --from=cronjob/uchiva-housekeeping` anytime).
- **In-memory avatar LRU vs pod RAM (`384Mi` limit):** Capping the LRU strictly at `24 MiB` (~1,200 256×256 WebP avatars) keeps Node heap well below `--max-old-space-size=256`.
- **Backfilling `game_metrics`:** Migration `0005` computes `game_metrics` for existing finished games using the exact same TypeScript/domain rules or SQL backfill script during migration, verified against `StatsService` tests so zero metric drift occurs.
