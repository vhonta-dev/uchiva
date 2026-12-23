# Tasks

## 1. PostgreSQL Migration & Schema Optimization (`apps/backend`)

- [x] 1.1 Create `apps/backend/src/infrastructure/database/migrations/0005-performance-indexes.ts` and register it in the migration runner:
  - Add indexes for the 5 unindexed FKs (`competition_games.first_server_id`, `game_scoring_mode_actions.actor_id`, `player_approval_decisions.actor_id`, `player_identity_recoveries.player_id`, `player_identity_recoveries.actor_id`) and `application_sessions.firebase_uid`.
  - Add missing query indexes (`competition_games` `LEAST/GREATEST` pair index, `competitions(created_at DESC, id ASC)`, `avatar_cleanup(eligible_at)` + `text_pattern_ops`, `players(avatar_key)`, `players(display_name, id) INCLUDE (avatar_key)`, `firebase_deletion_tombstones(expires_at)`, partial indexes for `in_progress` games, `rematch_started`, and `point_awarded`).
  - Replace stale/suboptimal indexes (`account_deletions_available`, `game_invitations_pending_by_recipient`, nullable partial indexes, covering `game_events_by_command`, `competition_games` player indexes, active `application_sessions`, sorted `push_subscriptions`).
  - Verify `competition_point_actions` is empty, drop it and its index, simplify `available_competition_games` and `delete_game_dependencies`, and set `fillfactor = 85` on `competition_games`.
  - Create `game_metrics` summary table (`ON DELETE CASCADE` on `game_id`).
- [x] 1.2 Fix the SQLite collation range bug in `AccountDeletionDao.complete` (`object_key LIKE $1 ESCAPE '\'`) and remove the double revision increment in `AccountDeletionDao.resolveOneCompetition`.
- [x] 1.3 Update `StatsDao.pairHistory` / `olderFinishedGames` to use `LEAST/GREATEST` pair predicates and SQL `COUNT(*) FILTER (WHERE status <> 'finished')` for `excludedGames`.

## 2. Scoped Locks, Pool Safety & Hot-Path Query Rewrites (`apps/backend`)

- [x] 2.1 Update `apps/backend/src/infrastructure/database/postgres.ts` and `database.ts`: add `keepAlive: true`, env-configurable `PGPOOL_MAX`, scoped advisory lock helpers (per-competition & sorted per-player), remove global `81724001` from lock-free single-row DAOs, and log unexpected DB errors before returning `503`.
- [x] 2.2 Remove GCS HTTP calls from open DB transactions in `AvatarsService.uploadAvatar` and `AccountDeletionService`; remove synchronous `cleanRetiredAvatars()` from `AvatarsService.updateAvatar`.
- [x] 2.3 Collapse `SessionsDao.findActiveIdentity` to a single `JOIN active_players` returning the full player principal and reuse it in controllers to drop redundant `PlayersService.require()` DB roundtrips.
- [x] 2.4 Replace the discarded `competitions.detail()` call in `GET /api/competitions/:id/events` with a lightweight existence/revision query.
- [x] 2.5 Streamline `CompetitionsService.awardPoint` / `CompetitionsDao.recordPoint` (drop redundant pre-read, skip `finished` event while `in_progress`, return saved state via `RETURNING *`) and avoid replaying full rally history for every unlocked game on `GET /api/competitions/:id`.
- [x] 2.6 Wire `game_metrics` upsert/delete on game finish/correction/reopen (plus backfill script/migration step) and update `StatsService.headToHead` to aggregate from `game_metrics` while fetching rally progressions only for the latest page.

## 3. Unified Daily Housekeeping Worker (`apps/backend`)

- [x] 3.1 Implement `apps/backend/src/account-deletion/run-housekeeping.ts` (`PGPOOL_MAX=1`, graceful `SIGTERM`, bounded wall-clock budget) draining due `account_deletions` (using `FOR UPDATE SKIP LOCKED`), pruning expired `firebase_deletion_tombstones`, pruning expired/revoked auth & `watch_readiness` rows, and purging eligible `avatar_cleanup` GCS objects.
- [x] 3.2 Remove the unconditional 15-second `setInterval` from `AccountDeletionService.onModuleInit()`, retaining explicit test/manual batch invocation.
- [x] 3.3 Review `apps/web/delete-account.html`, `apps/web/privacy.html`, and `docs/release/account-deletion.md` and update copy if needed to reflect daily scheduled deletion completion.

## 4. Backend HTTP, SSE & Avatar Caching (`apps/backend`)

- [x] 4.1 Set `server.keepAliveTimeout = 65_000`, `server.headersTimeout = 66_000`, `app.disable("x-powered-by")`, and `maxAge: "1y", immutable: true` for Vite `/assets/*` in `apps/backend/src/index.ts`.
- [x] 4.2 Override `Cache-Control: private, max-age=31536000, immutable` and `ETag` (`304`) on `GET /api/players/:id/avatar/:version`, add a bounded 24 MiB in-memory LRU avatar cache, and remove the redundant `Uint8Array.from` copy in `avatar-storage.client.ts`.
- [x] 4.3 Extend `CompetitionEventsService` `leaseMs` to `840_000`, fix TCP backpressure handling (`drain`), and add exponential backoff + warning logs on `LISTEN` reconnects.
- [x] 4.4 Memoize JWT signing and recovery key parsing in `access-token.ts` and `refresh-sessions.service.ts` keyed by raw env string.

## 5. Verification & Docs (`deploy/`, root docs)

- [x] 5.1 Add/update PostgreSQL integration tests in `deploy/` covering migration `0005` (`EXPLAIN` index usage spot-checks, FK delete cascade without seq scans), concurrent scoring in separate competitions under scoped locks, `game_metrics` parity with undo/redo, avatar `304`/LRU caching, and `run-housekeeping.js` draining deletions + tombstones + expired sessions + retired avatars.
- [x] 5.2 Update `ARCHITECTURE.md` and `apps/backend/AGENTS.md` to document scoped locking, daily housekeeping `CronJob`, and updated pool/SSE contracts.
- [x] 5.3 Run `npm run check`, `npm test` (against isolated TLS PostgreSQL container), and `npm run build` end-to-end.
