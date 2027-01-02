# Tasks

## 1. Backend Persistence & Table Tennis Rule Engine (`apps/backend`)

- [x] 1.1 Add PostgreSQL migration `apps/backend/src/infrastructure/database/migrations/0012-player-achievements.ts` creating `player_achievements`, `player_achievement_unlocks`, and `achievement_recalculation_jobs` (with `ON DELETE CASCADE` on `players(id)` and supporting indexes), update `apps/backend/src/infrastructure/database/schema.ts`, and verify migration application and rollback-free compatibility against a fresh PostgreSQL container via `npm test`.
- [x] 1.2 Implement the sport-keyed achievement rule registry and pure evaluators under `apps/backend/src/achievements/rules/` for the 6 initial `table_tennis` Match Performance & Clutches rules (`comeback_kid`, `nerves_of_steel`, `wall_of_defense`, `unstoppable_run`, `dominant_victory`, `clean_sheet`), and verify unit tests cover 11-point/21-point rules, guest games, tier thresholds, one-off completion, and progress reductions.

## 2. Backend Background Worker, Transactional Hooks & Backfill (`apps/backend`)

- [x] 2.1 Implement `AchievementsDao` (`apps/backend/src/achievements/persistence/achievements.dao.ts`) for reading eligible finished games from `available_competition_games` + `game_metrics` (with `computeGameMetricsRow` fallback when a metrics row is absent), persisting progress and unlock diffs (including tier revocation), coalescing job enqueues with `generation` tracking, `FOR UPDATE SKIP LOCKED` lease claiming, and unlock acknowledgement; verify via PostgreSQL integration tests covering coalescing, concurrent `generation` bumps, revocation, and re-earning a revoked tier.
- [x] 2.2 Implement `AchievementRecalculationWorker` (`apps/backend/src/achievements/achievement-recalculation.worker.ts`) running sequentially on the existing runtime pool (`PGPOOL_MAX=4`) with local `wake()`, a 15-second `.unref()` fallback poll timer, exponential retry backoff, `ACHIEVEMENTS_WORKER_DISABLED` kill switch, and graceful `OnModuleDestroy` shutdown; verify via integration tests confirming async processing, retry backoff on transient failure, and lease recovery after simulated crash.
- [x] 2.3 Wire transactional job enqueueing and post-commit `worker.wake()` into `CompetitionsDao.recordPoint` (game finish), `CompetitionsDao.correctGame` (undo/reopen/redo touching finished games), `AccountDeletionDao.accept`, and `reconcileDeletionReceipt` (queuing registered opponents and clearing the deleting player's pending jobs), and explicitly scrub achievement and job rows during `AccountDeletionDao` erasure; verify existing and new competition and account-deletion PostgreSQL integration tests pass.
- [x] 2.4 Implement the one-shot silent rollout backfill CLI (`apps/backend/src/achievements/run-backfill.ts`) and `backfill:achievements` script in `apps/backend/package.json` using `PGPOOL_MAX=1` to enqueue/drain `silent_backfill = true` jobs for active players with finished games; verify via an integration test that backfilled unlocks are pre-acknowledged and re-running the CLI is idempotent without downgrading live jobs.

## 3. Backend HTTP API & Authorization (`apps/backend`)

- [x] 3.1 Implement `AchievementsService`, `AchievementsController`, and `class-validator` DTOs under `apps/backend/src/achievements/` exposing `GET /api/achievements`, `GET /api/players/:playerId/achievements`, `GET /api/achievements/unacknowledged`, and `POST /api/achievements/unlocks/:unlockId/acknowledge`, and register `AchievementsModule` in `apps/backend/src/app.module.ts`; verify via HTTP integration tests covering self full progress, accepted-friend unlocked-only responses (omitting locked rules, progress, emails, and avatar keys), `404` responses for non-friends/pending requests/suspended/pending-deletion accounts, and idempotent unlock acknowledgement.

## 4. Web Achievements UI, Notifications & Localization (`apps/web`)

- [x] 4.1 Create the `apps/web/src/entities/achievement/` FSD slice (typed API client, TanStack Query definitions, and reusable `AchievementBadge`, `SelfAchievementsSection`, and `FriendAchievementsDialog` components) and verify type-checking and component unit tests pass via `npm run check`.
- [x] 4.2 Integrate `<SelfAchievementsSection />` into the signed-in player's profile panel and add an accessible **View achievements** control opening `<FriendAchievementsDialog />` on accepted friend rows in `apps/web/src/pages/players/ui/players.tsx`; verify component tests cover unlocked/locked display, tier progress bars, friend unlocked-only display, empty states, and retryable request errors.
- [x] 4.3 Add `<AchievementUnlockBanner />` to `apps/web/src/app/main.tsx` alongside `GameInvitationBanner` (suppressed while Courtside Lock is active), wire navigation/focus refresh and scoreboard game-completion cache invalidation (with a bounded follow-up refetch), and verify component tests cover banner rendering, dismiss/acknowledge optimistic removal, and Courtside Lock suppression.
- [x] 4.4 Add translations for all achievement titles, descriptions, tier labels, progress captions, friend dialog copy, and unlock banner messages across all 8 locale files in `apps/web/src/shared/i18n/messages/{en,uk,cs,sk,pl,de,fr,es}.json` using locale-aware `react-intl` date and number formatting, and verify `npm run check` and i18n key-parity checks pass.
- [x] 4.5 Review `apps/web/about.html` and `apps/web/src/pages/about/assets/` for any outdated copy or affected visuals; update if affected and verify `/about` renders cleanly at desktop and phone widths.

## 5. Cross-App End-to-End Verification

- [x] 5.1 Run full repository checks (`npm run check`, `npm test`, `npm run build`, and `npm run build:about -w @uchiva/web`) and verify every lint, typecheck, token check, build, and PostgreSQL integration test passes.
- [x] 5.2 Run an end-to-end flow against the local NestJS API and Web app: finish a qualifying table tennis game on the web scoreboard, verify background recalculation unlocks the expected tier and surfaces the dismissible unlock banner, dismiss the banner and confirm reload does not re-show it, inspect own full progress on `/players` and unlocked-only badges from an accepted friend's session, then undo the winning point and confirm the revoked tier disappears from both views.

## Workflow follow-up

- Apply migration `0012-player-achievements.ts` under the migration role before rolling out the updated container image, then run `npm run backfill:achievements -w @uchiva/backend` once post-migration.
- Archive the OpenSpec change after implementation and review requirements are satisfied.
