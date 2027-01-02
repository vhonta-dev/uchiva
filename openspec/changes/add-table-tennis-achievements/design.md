# Design

## Context

See [proposal.md](proposal.md) for product motivation and scope.

Current architecture and constraints shaping this design:
- **Single API & container**: NestJS 12 (strict TypeScript, Express adapter, Kysely) serves `/api` and the React 19 SPA from one container on Google Cloud K3s. There is no Redis, BullMQ, or external message broker.
- **PostgreSQL connection budget**: Cloud SQL PostgreSQL enforces a tight 7-connection budget across roles: runtime pool defaults to `PGPOOL_MAX=4`, `CompetitionEventsService` holds 1 dedicated `pg.Client` for `LISTEN uchiva_competition_revision`, and the daily housekeeping `CronJob` (`run-housekeeping.ts`) uses `PGPOOL_MAX=1`. Migrations live in `apps/backend/src/infrastructure/database/migrations/` (`0011-player-search.ts` is latest) and run under the `migration` role.
- **Game history & metrics**: `available_competition_games` filters out games involving any account in `account_deletions`. `game_metrics` is maintained atomically inside `CompetitionsDao.recordPoint` (game finish) and `CompetitionsDao.correctGame` (undo/redo/reopen), storing `winner_deficit`, `deuce`, `first_gp_saved`/`second_gp_saved`, and `first_longest_run`/`second_longest_run`. Competitors reference `competition_roster(competition_id, member_id)`, where competition guests have `player_id IS NULL`.
- **Web layout on `main`**: The signed-in player's profile section and Relationships (Friends) list both live on `apps/web/src/pages/players/ui/players.tsx` (`/players`). Notifications follow the `GameInvitationBanner` pattern (`apps/web/src/app/game-invitation-banner.tsx`) backed by TanStack Query. All first-party web strings are localized across 8 locales (`en`, `uk`, `cs`, `sk`, `pl`, `de`, `fr`, `es`) via `react-intl`.

## Goals / Non-Goals

**Goals:**
- Provide a clean, sport-keyed backend achievement rule registry starting with `sport: "table_tennis"` and 6 Match Performance & Clutches rules.
- Execute all achievement history calculations asynchronously in a crash-safe, coalescing background worker without adding external infrastructure or extra PostgreSQL connections.
- Guarantee exact consistency with committed game history across game finishes, undo/redo reopenings, silent rollout backfills, and account deletions.
- Enforce strict privacy boundaries: full progress for self only, unlocked-only badges for active approved accepted friends, and `404` for unauthorized targets.
- Deliver localized Web UI components structured cleanly for both `/players` today and any future dedicated profile route.

**Non-Goals:**
- Adding a `sport` column to `competition_games`, introducing badminton or other non-table-tennis achievement rules, or adding multi-sport match creation (deferred until another sport is added).
- Adding Android mobile, Wear OS, iPhone, or Apple Watch UI screens in this change.
- Adding Redis/BullMQ, a second `pg.Client` `LISTEN` connection, Web Push notifications, or a new SSE stream for unlocks.
- Building an admin UI or runtime database DSL for editing achievement formulas.

## Decisions

### 1. Code-Defined Sport-Keyed Rule Registry

- **Choice**: Define achievement rules as typed TypeScript objects in `apps/backend/src/achievements/rules/`, organized in a registry keyed by `sport` (`type AchievementSport = "table_tennis"`). Each rule declares `{ key, sport, category, progression: "tiered" | "one-off", tiers: readonly { tier, threshold }[], evaluate(games) }`.
- **Evaluation inputs**: Each evaluator receives the player's normalized list of eligible finished games from `available_competition_games` joined with `game_metrics` (player score, opponent score, `target`, `won`, `winnerDeficit`, `deuce`, `gpSaved`, `longestRun`, `endedAt`, `createdAt`, `opponentIsRegistered`). If a finished game's `game_metrics` row is missing (e.g. after a trigger invalidation), the evaluator service computes it on the fly from `game_commands` via `computeGameMetricsRow` so achievement results remain exact.
- **Initial Table Tennis Rules (`sport: "table_tennis"`, `category: "match_performance"`)**:
  - `comeback_kid` (tiered: `bronze: 1`, `silver: 5`, `gold: 15`): count of games where `won && winnerDeficit >= 5`.
  - `nerves_of_steel` (tiered: `bronze: 1`, `silver: 5`, `gold: 15`): count of games where `won && deuce`.
  - `wall_of_defense` (tiered: `bronze: 5`, `silver: 20`, `gold: 50`): sum of `gpSaved` across eligible finished games.
  - `unstoppable_run` (tiered: `bronze: 1`, `silver: 5`, `gold: 15`): count of games where `longestRun >= 6`.
  - `dominant_victory` (tiered: `bronze: 1`, `silver: 5`, `gold: 15`): count of games where `won && ((target === 11 && opponentScore <= 4) || (target === 21 && opponentScore <= 10))`.
  - `clean_sheet` (one-off: `milestone: 1`): count of games where `won && opponentScore === 0` (capped/evaluated against threshold `1`).
- **Alternatives considered**:
  - _DB JSON DSL_: Over-engineered for v1, harder to type-check against `game_metrics`, and adds query/parser surface.
  - _Adding `sport` column to `competition_games` now_: Unnecessary schema churn across competitions/stats/native clients before a second sport exists; tagging achievement tables and DTOs with `sport: "table_tennis"` provides clean forward compatibility.

### 2. PostgreSQL Schema & Migration (`0012-player-achievements.ts`)

Three new tables referencing `players(id) ON DELETE CASCADE` (using native `uuid` keys consistent with migration `0008`):

1. **`player_achievements`** — current evaluated progress and highest tier per `(player_id, sport, achievement_key)`:
   - `player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE`
   - `sport text NOT NULL`
   - `achievement_key text NOT NULL`
   - `progress integer NOT NULL CHECK (progress >= 0)`
   - `current_tier text` (`'bronze' | 'silver' | 'gold' | 'milestone' | null`)
   - `updated_at text NOT NULL`
   - `PRIMARY KEY (player_id, sport, achievement_key)`

2. **`player_achievement_unlocks`** — one row per currently active unlocked tier/milestone, preserving individual unlock and acknowledgement timestamps:
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE`
   - `sport text NOT NULL`
   - `achievement_key text NOT NULL`
   - `tier text NOT NULL`
   - `unlocked_at text NOT NULL`
   - `acknowledged_at text` (`NULL` = unread banner; non-null = acknowledged or silent backfill)
   - `UNIQUE (player_id, sport, achievement_key, tier)`
   - Partial index on `(player_id, sport, unlocked_at) WHERE acknowledged_at IS NULL` for fast unacknowledged banner queries.

3. **`achievement_recalculation_jobs`** — durable coalescing job queue:
   - `player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE`
   - `sport text NOT NULL`
   - `generation bigint NOT NULL DEFAULT 1`
   - `silent_backfill boolean NOT NULL DEFAULT false`
   - `available_at bigint NOT NULL` (epoch ms)
   - `lease_id uuid`
   - `lease_until bigint` (epoch ms)
   - `attempts integer NOT NULL DEFAULT 0`
   - `updated_at text NOT NULL`
   - `PRIMARY KEY (player_id, sport)`
   - Index on `(available_at, lease_until)` for efficient `FOR UPDATE SKIP LOCKED` claiming.

- **Rationale for separate `player_achievement_unlocks` table**: Tiered achievements can unlock `bronze`, `silver`, and `gold` at different times (or even in one game) and later have `gold` revoked by an undo while `silver` remains unlocked and already acknowledged. Separating unlock rows preserves each tier's `unlocked_at` and `acknowledged_at` cleanly without JSON array mutation races.

### 3. Durable Queue, Coalescing & In-Process Background Worker

- **Enqueue & Coalescing**:

  ```sql
  INSERT INTO achievement_recalculation_jobs (
    player_id, sport, generation, silent_backfill, available_at, updated_at
  ) VALUES ($1, $2, 1, $3, $4, $5)
  ON CONFLICT (player_id, sport) DO UPDATE SET
    generation = achievement_recalculation_jobs.generation + 1,
    silent_backfill = achievement_recalculation_jobs.silent_backfill AND EXCLUDED.silent_backfill,
    available_at = LEAST(achievement_recalculation_jobs.available_at, EXCLUDED.available_at),
    updated_at = EXCLUDED.updated_at
  ```

  - Note `silent_backfill = existing AND excluded`: if a player has a pending silent backfill job and finishes a live game before backfill runs, the coalesced job upgrades to `silent_backfill = false` so newly earned tiers are not silently swallowed (alternatively, only pre-existing historical unlocks are backfilled via the one-shot rollout script before live traffic).
- **Claiming & Race-Free Completion**:
  - `AchievementRecalculationWorker` runs inside the NestJS backend (`OnModuleInit` / `OnModuleDestroy`), claiming **at most 1 job at a time** via `FOR UPDATE SKIP LOCKED` where `available_at <= now AND (lease_until IS NULL OR lease_until <= now)`, setting a 30-second lease (`lease_id`, `lease_until`) and recording the claimed `generation`.
  - Reads the player's eligible finished games + `game_metrics` using the runtime `Database` pool, computes all rules for `sport`, and applies the diff inside a per-player transaction (`Database.playerStorage(playerId, ...)` or row-atomic transaction):
    - Upserts `player_achievements` for every registered rule.
    - Inserts newly qualified tiers into `player_achievement_unlocks` (`acknowledged_at = now` if `silent_backfill` is true, else `NULL`).
    - Deletes rows from `player_achievement_unlocks` for tiers that no longer qualify (revocation).
    - Completes the job atomically: `DELETE FROM achievement_recalculation_jobs WHERE player_id = $1 AND sport = $2 AND lease_id = $3 AND generation = $claimedGeneration`. If `generation` incremented during evaluation (a newer game finished concurrently), instead clears `lease_id`/`lease_until` and re-queues immediately for the next cycle.
  - On transient error, increments `attempts`, clears lease, and sets `available_at = now + backoff(attempts)` (exponential backoff, e.g. `5s * 2^(attempts-1)` capped at 5 minutes).
- **Wakeup & Connection Budget**:
  - Local `worker.wake()` call after transactional commit in `CompetitionsService` and `AccountDeletionService` gives sub-second processing on the active pod with **0 extra DB connections**.
  - A `.unref()` fallback poll timer (every 15 seconds) handles crash recovery, lease expiry, multi-pod handoff, and jobs inserted by the backfill CLI.
  - Uses existing `PGPOOL_MAX=4` runtime pool (max 1 connection while executing a job, never holding a connection while idle). No second `LISTEN` client is opened.
- **Alternatives considered**:
  - _Separate K8s CronJob only_: Introduces minutes-to-hours delay for unlock banners and requires infra manifest changes in `vhonta-dev/infra`.
  - _In-memory `setImmediate` queue_: Loses pending jobs on pod restart/deploy and has no retry durability.
  - _Dedicated `LISTEN` connection_: Violates Cloud SQL's 7-connection budget (already occupied by `CompetitionEventsService`).

### 4. Transactional Enqueue Hooks & Account Deletion Integration

- **`CompetitionsDao.recordPoint`**: Inside the existing `writeCompetition` transaction, when `command.numAffectedRows === 1n` and `updatedGame.status === "finished"`, enqueue recalculation jobs for each registered competitor (`competition_roster.player_id IS NOT NULL`) in that game; `CompetitionsService` calls `worker.wake()` after commit.
- **`CompetitionsDao.correctGame`**: Inside the existing `writeCompetition` / `writeCompetitionWithPlayers` transaction, whenever a game either was `'finished'` before the correction (reopened/abandoned) or becomes `'finished'` after the correction (redo), enqueue recalculation jobs for each registered competitor; call `worker.wake()` after commit.
- **`AccountDeletionDao.accept` & `reconcileDeletionReceipt`**: Inside the existing `database.write` transaction, query distinct active registered opponents who have at least one finished game with the deleting `playerId`, enqueue recalculation jobs (`silent_backfill = false`) for those opponents, and delete any queued jobs for `playerId` itself. Call `worker.wake()` after commit in `AccountDeletionService`.
- **`AccountDeletionDao` erasure**: `ON DELETE CASCADE` on `players(id)` guarantees removal of `player_achievements`, `player_achievement_unlocks`, and `achievement_recalculation_jobs` when `AccountDeletionDao.complete` deletes the player row; `removeRelationships` also explicitly deletes the player's achievement and job rows early in the background cleanup pass so active storage is scrubbed even before final player row removal.
- **Rollout Backfill CLI**: `apps/backend/src/achievements/run-backfill.ts` (invoked via `npm run backfill:achievements -w @uchiva/backend` under runtime role with `PGPOOL_MAX=1`) enqueues `silent_backfill = true` jobs for all active players with at least one finished game (`ON CONFLICT DO NOTHING` so live jobs are not downgraded) and supports draining queued jobs in bounded batches before exiting.

### 5. HTTP API Contracts & Authorization

All routes sit under `/api` behind `ApplicationSessionGuard` and resolve the caller via `PlayersService.resolvePlayer(identity)` (active, approved player required):

| Method & Path                                                | Purpose                                                            | Authorization                                                                                                                                                       | Response Shape                                                                                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/achievements?sport=table_tennis`                   | Read caller's full achievement list (unlocked + locked + progress) | Approved active self                                                                                                                                                | `{ sport, achievements: [{ key, sport, category, progression, tiers, progress, currentTier, nextThreshold, unlocks: [{ id, tier, unlockedAt, acknowledgedAt }] }] }` |
| `GET /api/players/:playerId/achievements?sport=table_tennis` | Read an accepted friend's unlocked achievements only               | Approved active caller + target is approved active accepted friend (`player_friendships.accepted_at IS NOT NULL`, matching `PlayersDao.avatarFor`); `404` otherwise | `{ sport, player: { id, displayName }, achievements: [{ key, sport, category, progression, currentTier, unlockedAt, unlocks: [{ tier, unlockedAt }] }] }`            |
| `GET /api/achievements/unacknowledged?sport=table_tennis`    | Read caller's unread post-rollout unlocks for banner display       | Approved active self                                                                                                                                                | `{ unlocks: [{ id, sport, achievementKey, tier, unlockedAt }] }`                                                                                                     |
| `POST /api/achievements/unlocks/:unlockId/acknowledge`       | Mark an unlock notification acknowledged                           | Approved active owner of `unlockId`; `404` otherwise                                                                                                                | `{ acknowledged: true }`                                                                                                                                             |

- Query parameter `sport` defaults to `"table_tennis"` and is validated against registered sports via `class-validator` (`400` for unsupported sport values).
- `:playerId` and `:unlockId` are validated as UUIDs (`404` / `400` consistent with existing controllers).
- Friend responses explicitly omit locked achievements, `progress`, `nextThreshold`, emails, and avatar keys.

### 6. Web App Boundaries, FSD Structure & Refresh Strategy

- **Entity layer (`apps/web/src/entities/achievement/`)**:
  - `api/achievement.client.ts`: typed `request()` wrappers for the 4 endpoints.
  - `api/achievement.queries.ts`: TanStack Query definitions:
    - `selfAchievementsQuery(viewerId, sport = "table_tennis")`
    - `friendAchievementsQuery(viewerId, friendId, sport = "table_tennis")`
    - `unacknowledgedAchievementsQuery(viewerId, sport = "table_tennis")` (`refetchOnWindowFocus: true`, `gcTime: 0`, plus refetch on route navigation via `useLocation().pathname` effect or `staleTime: 0`).
  - `ui/`: reusable, FSD-encapsulated components (`AchievementBadge`, `SelfAchievementsSection`, `FriendAchievementsDialog`).
- **Profile & Friends integration (`apps/web/src/pages/players/ui/players.tsx`)**:
  - Render `<SelfAchievementsSection viewerId={profile.id} />` inside the player's profile area on `/players` (structured as a standalone panel/widget so it can drop cleanly onto a dedicated Profile page in the future without refactoring).
  - On accepted friend rows (`status === "friends"`), render an accessible button (e.g., **View achievements**) that opens `<FriendAchievementsDialog />` (using Radix Dialog, already installed via `radix-ui`), displaying only the friend's unlocked achievements, tiers, and localized unlock dates, or a localized empty/loading/retry state. Because this uses a dialog on `/players`, no new SPA route entry in `apps/backend/src/index.ts` is required.
- **Unlock Notification Banner (`apps/web/src/app/achievement-unlock-banner.tsx`)**:
  - Rendered inside `<main>` in `apps/web/src/app/main.tsx` alongside `GameInvitationBanner` (hidden while Courtside Lock is active on a scoreboard).
  - Displays the next unacknowledged unlock with localized achievement name, tier badge, and a **Dismiss** button calling `POST /api/achievements/unlocks/:unlockId/acknowledge` with optimistic cache update (mirroring `GameInvitationBanner`).
  - Refreshes automatically on:
    1. Route navigation (`pathname` changes),
    2. Window focus (TanStack Query default `refetchOnWindowFocus`), and
    3. Game completion on the web scoreboard (when a scoring mutation or competition refresh observes a game transitioning to `finished`, invalidate `unacknowledgedAchievementsQuery` and `selfAchievementsQuery`, with a short follow-up refetch after ~1.5s if background calculation finishes slightly after the HTTP response).
- **Localization**: Add achievement titles, descriptions, tier names, progress captions, friend dialog copy, and banner messages across all 8 files in `apps/web/src/shared/i18n/messages/{en,uk,cs,sk,pl,de,fr,es}.json`, formatting numbers and unlock dates via `react-intl`.

### 7. Workspace & Target Mapping

| Workspace / Target                                       | Responsibility in This Change                                                                                                                                                                                                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/backend`                                           | Migration `0012-player-achievements.ts`, `achievements` NestJS module (rule registry, DAO, service, background worker, HTTP controller, backfill CLI), transactional enqueue hooks in `competitions` and `account-deletion`, PostgreSQL integration & unit tests. |
| `apps/web`                                               | `entities/achievement` client/queries/UI, `SelfAchievementsSection` and `FriendAchievementsDialog` on `PlayersPage`, `AchievementUnlockBanner` in `app/main.tsx`, scoreboard completion invalidation, 8-locale translations, showcase review (`about.html`).      |
| `apps/android/mobile`, `apps/android/wear`, `apps/apple` | No changes in this change (scoring continues to trigger backend recalculation transparently via `/api`).                                                                                                                                                          |

## Risks / Trade-offs

- **[Background evaluation lag after game finish]** → Local `worker.wake()` runs immediately after commit (typically <200ms), and the Web scoreboard invalidates unacknowledged unlocks immediately plus schedules one bounded delayed refetch (~1.5s) after a game finishes; navigation and window-focus refetches act as a safety net.
- **[Pool contention on 4-connection runtime pool during heavy backfill]** → Worker processes strictly 1 job sequentially per pod (`FOR UPDATE SKIP LOCKED`), queries use indexed lookups on `available_competition_games`/`game_metrics`, and initial rollout backfill can run via the standalone CLI (`PGPOOL_MAX=1`) or drain gradually in bounded batches without starving HTTP traffic.
- **[Missing `game_metrics` row after trigger invalidation]** → Evaluator checks for null joined `game_metrics` on finished games and recomputes that game's metrics from `game_commands` as a fallback, ensuring exact results.
- **[Stale unlock banner if a game is undone immediately after finishing]** → Unacknowledged banner endpoint reads live rows from `player_achievement_unlocks`; when undo revokes a tier, its row is deleted, and acknowledging a deleted `unlockId` cleanly returns `404` which the Web banner handles by removing the stale item from cache.
- **[Future Profile page reorganization (`update_navigation_stats_profile`)]** → Keeping `SelfAchievementsSection` as an isolated reusable component in `entities/achievement` makes relocating it from `/players` to a dedicated `/profile` route trivial when that navigation change lands.

## Migration Plan

1. **Apply database migration**: Build backend and run `npm run migrate -w @uchiva/backend` under the `migration` role to apply `0012-player-achievements.ts` before deploying the new container image.
2. **Deploy updated container**: Roll out the single Uchiva container image containing the `achievements` NestJS module (worker starts automatically on `OnModuleInit`) and updated Web bundle.
3. **Run silent historical backfill**: Execute `npm run backfill:achievements -w @uchiva/backend` once post-migration to enqueue/drain `silent_backfill = true` jobs for all existing active players with finished games, verifying job completion and zero unacknowledged backfill notifications.
4. **Rollback strategy**:
   - Application rollback to the previous container image is safe because migration `0012` is purely additive (new tables only, no changes to existing tables or columns).
   - If the worker needs to be paused during an incident, setting an optional env guard (e.g. `ACHIEVEMENTS_WORKER_DISABLED=true`) halts claiming while preserving queued jobs in PostgreSQL for later drain.
