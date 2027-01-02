# Proposal

## Why

Uchiva records detailed per-game outcomes and clutch rally metrics (`game_metrics`), but players currently have no milestone or badge progression recognizing notable table tennis performances across their game history. Adding sport-scoped achievements evaluated asynchronously in the background rewards standout match performances without adding latency to live scoring or changing the real-time scoreboard experience.

## What Changes

- Introduce a code-defined, sport-scoped achievement rule registry in the NestJS backend, starting with `sport: "table_tennis"` (badminton and other sports are deferred until Uchiva supports them) and an initial **Match Performance & Clutches** catalog of 6 rules (5 tiered Bronze/Silver/Gold rules and 1 one-off milestone):
  1. **Comeback Kid** (tiered: 1 / 5 / 15): win a finished game after trailing by 5 or more points.
  2. **Nerves of Steel** (tiered: 1 / 5 / 15): win a finished game that reached deuce.
  3. **Wall of Defense** (tiered: 5 / 20 / 50): cumulative game points saved across finished games.
  4. **Unstoppable Run** (tiered: 1 / 5 / 15): record a consecutive run of 6 or more points in a finished game.
  5. **Dominant Victory** (tiered: 1 / 5 / 15): win an 11-point game holding the opponent to 4 points or fewer, or a 21-point game holding the opponent to 10 points or fewer.
  6. **Clean Sheet** (one-off: 1): win a finished game without conceding a point.
- Evaluate eligible history across all finished, non-abandoned games in `available_competition_games` (11-point and 21-point games, against both registered players and guests), while keeping individual rules free to apply stricter criteria.
- Add a PostgreSQL-backed durable recalculation queue and an in-process NestJS background worker that evaluates each affected player's table tennis history asynchronously off the HTTP request path, coalescing duplicate jobs per `(player_id, sport)` and staying within Uchiva's 7-connection PostgreSQL runtime budget (no external broker or additional dedicated `LISTEN` connection).
- Support retroactive history backfill on rollout (with backfill unlocks pre-marked as acknowledged so players are not flooded with banners) and full recomputation with tier/milestone revocation when a past game is undone/reopened, abandoned, or excluded via account deletion.
- Expose authenticated backend endpoints under `/api/achievements` for reading a player's own achievements and progress, reading an accepted friend's unlocked achievements only, and fetching/acknowledging newly unlocked tiers.
- Update the React web app (localized across all 8 supported languages) to:
  - Display the signed-in player's achievements section (unlocked and locked items, current tier, progress toward the next tier, and unlock dates) in their profile area on `/players`, built as a reusable component ready for future dedicated profile layouts.
  - Let accepted friends view a friend's unlocked achievements only (badge, tier, and unlock date; locked/in-progress progress stays private) from the Friends list on `/players`.
  - Surface newly unlocked post-rollout achievements via a dismissible in-app notification banner refreshed on navigation, window focus, and game completion.
- Extend account deletion handling so a deleting player's achievement state and queued jobs are erased, and registered opponents whose history changes when that player's games are hidden have their achievements recalculated asynchronously.

## Capabilities

### New Capabilities

- `player-achievements`: Sport-scoped achievement catalog, history-relative rule evaluation, durable background recalculation with backfill and revocation, self and friend-only visibility APIs, and web profile/friend views with dismissible unlock notifications.

### Modified Capabilities

- `account-deletion`: Include achievement records and queued recalculation jobs in account erasure, and trigger asynchronous achievement recalculation for registered opponents whose shared finished games become unavailable when a player requests deletion.

## Impact

- **Backend (`apps/backend`)**:
  - New NestJS `achievements` feature module (sport-keyed rule registry, pure evaluators, `AchievementsService`, `AchievementsDao`, `AchievementRecalculationWorker`, HTTP controller/DTOs, and a one-shot backfill CLI entry point).
  - New PostgreSQL migration `0012-player-achievements.ts` adding `player_achievements` (current progress, unlocked tier, unlock/acknowledgement state) and `achievement_recalculation_jobs` (durable queue with `FOR UPDATE SKIP LOCKED` leases and coalescing).
  - Transactional job enqueue hooks in `apps/backend/src/competitions/persistence/competitions.dao.ts` (game finish, undo/reopen, redo) and `apps/backend/src/account-deletion/persistence/account-deletion.dao.ts` (deletion request recording and erasure).
  - **Architecture change**: Introduces the first in-process PostgreSQL-backed asynchronous worker loop in the NestJS API container, reusing the existing runtime connection pool (`PGPOOL_MAX=4`) with local wakeups plus a bounded fallback poll timer so Cloud SQL connection budgets and single-container deployment remain unchanged.
- **Web (`apps/web`)**:
  - New `entities/achievement` client/query layer and reusable achievements UI components rendered in the player's profile section and friend detail view on `apps/web/src/pages/players/ui/players.tsx`.
  - New dismissible `AchievementUnlockBanner` in `apps/web/src/app/` alongside `GameInvitationBanner`, plus cache invalidation when games finish on the scoreboard.
  - Localized strings added across all 8 locale bundles (`cs`, `de`, `en`, `es`, `fr`, `pl`, `sk`, `uk`).
  - Public showcase (`apps/web/about.html` and screenshots) reviewed during implementation for any affected web profile copy or visuals.
- **Native Phone & Watch Surfaces (`apps/android/mobile`, `apps/android/wear`, `apps/apple`)**:
  - Out of scope for this change. Android mobile, Wear OS, iPhone, and Apple Watch UIs are unchanged; their scoring actions automatically trigger backend achievement recalculation through the shared `/api` competition endpoints, and the new `/api/achievements` endpoints are designed for future native adoption.
