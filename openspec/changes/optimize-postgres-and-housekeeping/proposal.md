# Proposal

## Why

After migrating Uchiva from Cloudflare Workers/D1/R2 onto the shared Google Cloud K3s cluster (`db-f1-micro` Cloud SQL PostgreSQL 17, private GCS, and always-on NestJS), an end-to-end backend and database audit revealed major PostgreSQL, concurrency, and HTTP bottlenecks inherited from the D1 architecture:

- **Global write serialization & pool starvation:** Every mutation acquires a single global advisory lock (`pg_advisory_xact_lock(81724001)`) on a `max: 4` pool, while avatar uploads and account deletions hold open DB transactions across remote GCS HTTPS calls.
- **Constant idle database polling:** `AccountDeletionService` runs an unconditional 15-second `setInterval` inside the web pod (11,520 global-locked write transactions/day even with zero active deletions), while expired `application_sessions` and `application_session_consumed_tokens` accumulate indefinitely.
- **Missing, stale, and dead schema artifacts:** Five foreign keys have no index (causing full sequential scans on player deletion), key query paths (`StatsDao.pairHistory`, `CompetitionsDao.list`, `PlayersDao.listPlayers`, `avatar_cleanup`, `firebase_deletion_tombstones`) lack indexes, `account_deletions_available` and `game_invitations_pending_by_recipient` index stale/wrong columns, the dead `competition_point_actions` table is still anti-joined inside `available_competition_games` 8+ times per point, and `avatar_cleanup` deletion relies on a SQLite BINARY collation range (`'${id}/' .. '${id}0'`).
- **Hot-path query & HTTP waste:** Every authenticated request queries `players` twice (4 subqueries/roundtrips); `GET /api/competitions/:id/events` runs and discards the full 4-query `detail()` on every 2-minute SSE reconnect; `POST /points` runs ~16 DB statements; `GET /api/competitions/:id` replays every rally command of every unlocked game to compute `{ undo, redo }`; `StatsService.headToHead` streams full rally history and computes Arquero tables synchronously on the event loop; versioned immutable avatars are served with `Cache-Control: private, no-store` and no LRU cache; Vite `/assets/*` ship with `max-age=0`; and Node's default 5s `keepAliveTimeout` risks 502s behind Traefik.

## What Changes

- **PostgreSQL Migration `0005-performance-indexes.ts` (additive & non-breaking):**
  - Add indexes for all 5 unindexed foreign keys and `application_sessions(firebase_uid)`.
  - Add missing query indexes for `StatsDao.pairHistory` (pair expression index using `least/greatest`), `competitions(created_at DESC, id ASC)`, `avatar_cleanup(eligible_at)` + `text_pattern_ops`, `players(avatar_key)`, `players(display_name, id) INCLUDE (avatar_key)`, `firebase_deletion_tombstones(expires_at)`, and partial indexes for `in_progress` games, `rematch_started`, and `point_awarded` events.
  - Replace stale/suboptimal indexes (`account_deletions_available`, `game_invitations_pending_by_recipient`, nullable partial indexes, covering `game_events_by_command` and `competition_games` player indexes, active `application_sessions`, sorted `push_subscriptions`).
  - Drop the unused `competition_point_actions` table and simplify `available_competition_games` and `delete_game_dependencies`; set `fillfactor = 85` on `competition_games`.
  - Add a `game_metrics` summary table (populated on game finish/correction and backfilled for existing finished games) so head-to-head statistics aggregate compact per-game rows instead of replaying every historical rally on Node's event loop.
- **Scoped Locking, Pool Safety & Hot-Path Query Rewrites (`apps/backend`):**
  - Replace the global `81724001` write lock with competition-scoped advisory locks (`hashtext(competitionId)`), `FOR UPDATE SKIP LOCKED` for account deletion claiming, and lock-free single-row writes for independent tables (`push_subscriptions`, `watch_readiness`, `game_invitations`, `application_sessions`, profile updates).
  - Stop holding PostgreSQL transactions open across GCS HTTP calls in `AvatarsService.uploadAvatar` and `AccountDeletionService`; remove synchronous `cleanRetiredAvatars()` from avatar upload/removal responses; fix the `avatar_cleanup` collation query (`LIKE ... ESCAPE '\'`).
  - Collapse auth + player loading in `ApplicationSessionGuard` / `SessionsDao.findActiveIdentity` (`JOIN active_players`) so controllers reuse the loaded player without a second DB query.
  - Replace the discarded `detail()` call in `GET /api/competitions/:id/events` with a lightweight existence/revision check.
  - Streamline `CompetitionsService.awardPoint` (drop redundant pre-read, skip `finished` event write while `in_progress`, combine writes with `RETURNING *`), avoid replaying full rally history for every game on `GET /api/competitions/:id`, enable `keepAlive: true` and env-configurable `PGPOOL_MAX` in `postgres.ts`, and log unexpected DB errors before returning `503`.
- **Daily Unified Housekeeping CLI Worker (for K8s `CronJob`):**
  - Introduce a standalone entrypoint `apps/backend/src/account-deletion/run-housekeeping.ts` (`PGPOOL_MAX=1`, no Express/LISTEN) designed to run once daily as the `uchiva-housekeeping` Kubernetes `CronJob` (configured in `vhonta-dev/specs` -> `optimize-platform-and-uchiva-runtime`).
  - Drain all due `account_deletions` in bounded slices (retrying GCS receipts, applying competition handoffs, deleting games/rosters/relationships, purging GCS avatar prefixes outside DB transactions, deleting Firebase users, writing 2h tombstones), prune expired `firebase_deletion_tombstones`, prune expired/revoked `application_sessions`, `application_session_consumed_tokens`, `application_registration_grants`, `application_session_recoveries`, and `watch_readiness`, and purge eligible `avatar_cleanup` GCS objects.
  - Remove the unconditional 15-second `setInterval` from `AccountDeletionService.onModuleInit()`, while keeping the batch processor directly callable for integration tests and optional local dev triggers.
- **HTTP, SSE & Avatar Caching Quick Wins (`apps/backend`):**
  - Set `server.keepAliveTimeout = 65_000`, `server.headersTimeout = 66_000`, and `app.disable("x-powered-by")`.
  - Extend SSE `leaseMs` from 2 minutes (`120_000`) to 14 minutes (`840_000`, safely within Traefik's 900s `writeTimeout` and still capped by session `expiresAt`), handle TCP backpressure via `drain` instead of dropping subscribers, and add exponential backoff + logging on `LISTEN` reconnects.
  - Serve versioned immutable avatars (`GET /api/players/:id/avatar/:version`) with `Cache-Control: private, max-age=31536000, immutable`, `ETag` (`304` before touching GCS), and a bounded in-memory LRU cache (16–32 MB); serve Vite `/assets/*` with `maxAge: "1y", immutable: true`; memoize JWT signing/recovery key parsing.

### Out of Scope

- Native PostgreSQL column type migrations (`TEXT` timestamps -> `TIMESTAMPTZ`, `TEXT` IDs -> `uuid`, `TEXT` JSON -> `JSONB`) — deferred to a dedicated follow-up change after these additive optimizations are verified.
- Watch and mobile client hot-path refactors (covered in the companion `optimize-watch-and-mobile-scoring` change).
- Platform Terraform/GitOps manifests (`vhonta-dev/specs` -> `optimize-platform-and-uchiva-runtime`).

## Affected Surfaces

- **Backend (`apps/backend`):** Architecture change moving background account deletion and retired-avatar/session housekeeping out of the web process into a standalone daily CLI worker (`run-housekeeping.js`), alongside migration `0005`, scoped advisory locking, query optimizations, precomputed `game_metrics`, SSE lease/backpressure fixes, and avatar/static caching headers.
- **Web (`apps/web`):** Automatically benefits from `immutable` `/assets/*` and avatar caching, longer SSE leases, and lower API latency; update `/delete-account` and `/privacy` copy if needed to reflect daily scheduled deletion processing (no API breaking changes).
- **Android / Wear OS (`apps/android`):** No required code changes in this change (clients remain wire-compatible and benefit immediately from faster backend/DB responses and avatar caching).
- **Apple / iPhone / Apple Watch (`apps/apple`):** No required code changes in this change (clients remain wire-compatible; client-side caching & watch hot-path optimizations follow in `optimize-watch-and-mobile-scoring`).
- **Deploy, Tests & Docs (`deploy/`, `ARCHITECTURE.md`, `apps/backend/AGENTS.md`):** Update PostgreSQL integration tests for `0005` migration, `PGPOOL_MAX`, scoped locks, `game_metrics`, and the standalone housekeeping runner.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `account-deletion`: Clarify that durable background erasure executes via a scheduled daily housekeeping worker (outside the HTTP request server's idle loop) while preserving synchronous fencing, session revocation, immutable GCS receipts, and bounded restartable retries.
- `application-sessions`: Prune expired/revoked sessions, consumed refresh tokens, registration grants, and recovery challenges during scheduled housekeeping without affecting active sessions or replay detection for live tokens.
- `competitions`: Preserve live update guarantees over longer, Traefik-aligned SSE leases without discarding full competition snapshots on connect or dropping slow mobile clients on transient TCP backpressure.
- `game-analytics`: Maintain precomputed per-game metrics synchronized with game completion and undo/redo corrections so head-to-head analytics stay consistent without replaying full rally history on every read.

## Impact

- Eliminates 11,520 idle write transactions/day and removes global write-lock contention across unrelated competitions.
- Cuts per-request DB queries on authenticated endpoints by 1–4 queries, cuts scoring write roundtrips by >50%, and eliminates redundant GCS reads on cached avatars.
- Coordinates with `vhonta-dev/specs` (`optimize-platform-and-uchiva-runtime`), which bumps `uchiva_runtime` connections (`5 -> 7`), configures Cloud SQL SSD flags, enables Traefik compression, and schedules the daily `uchiva-housekeeping` `CronJob`.
