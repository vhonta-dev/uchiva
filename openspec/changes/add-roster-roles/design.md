# Design

## Context

See `proposal.md` for motivation and visual mockups, and `specs/*/spec.md` for the behavioral contracts.

Today, Uchiva enforces a uniform roster model across PostgreSQL, NestJS, React web, Android/Wear OS, and iPhone/Apple Watch:
- `competition_roster (competition_id, player_id)` references `players(id)` strictly; every roster member is an approved registered user and a playing competitor.
- `competition_games` requires `creator_id IN (first_player_id, second_player_id)` in `competitions.dao.ts` and `competitions.service.ts`.
- `active-games.queries.ts` returns only games where the caller is `first_player_id` or `second_player_id`.
- Wear OS (`WatchScoreboard.kt`, `WatchScoreboardState.kt`) and Apple Watch (`WatchGameView.swift`, `WatchStore.swift`) resolve the wearer via `players.first { id == accountId }` and bind `Tap = wearer`, `Swipe left = opponent`.
- Push fan-out in `CompetitionsService.awardPoint`, `correct`, and `takeOverScoring` computes the recipient by flipping `callerId === first_player_id ? second_player_id : first_player_id`.

This design introduces three mutually exclusive competition roster roles (`player`, `operator`, `guest`) without polluting the registered `players` table or breaking backwards compatibility with older clients.

## Goals / Non-Goals

**Goals:**
- Keep `players` strictly registered Firebase/Uchiva accounts so auth, sessions, friendships, directory, admin approval, and account-deletion handoffs remain schema-isolated from guests.
- Support additive wire compatibility for existing clients creating registered-only competitions and older watch apps playing player-mode games.
- Provide a dedicated, error-resistant operator scorecard on web, phones, Wear OS, and Apple Watch with local table-side orientation swapping.
- Preserve all PostgreSQL concurrency invariants (scoped advisory locks, single-active-game enforcement per competitor, atomic revision bumps, idempotent command retries).

**Non-Goals:**
- Global or cross-competition guest profiles, guest avatars, or merging historical guest stats into a future registered account.
- Allowing a single user to hold both `player` and `operator` roles simultaneously in the same competition.
- Changing `two-watch` scoring semantics for registered-player matches.

## Decisions

### 1. Store Guests and Roster Roles Directly on `competition_roster` (Not in `players`)

**Decision:** Evolve `competition_roster` via migration `0006-roster-roles.ts` to own competition-scoped `member_id`, `role`, nullable `player_id`, and nullable `guest_name`:

```sql
-- Target shape of competition_roster after 0006-roster-roles.ts
competition_id text NOT NULL REFERENCES competitions(id)
member_id      text NOT NULL CHECK (member_id ~ uuid_v4_regex)
player_id      text NULL     REFERENCES players(id)
role           text NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'operator', 'guest'))
guest_name     text NULL
PRIMARY KEY (competition_id, member_id)
UNIQUE (competition_id, player_id) -- PostgreSQL allows multiple NULLs for guests
```

Invariants enforced at the database layer:
- `CHECK ((role IN ('player', 'operator') AND player_id IS NOT NULL AND member_id = player_id AND guest_name IS NULL) OR (role = 'guest' AND player_id IS NULL AND guest_name IS NOT NULL AND btrim(guest_name) <> '' AND char_length(btrim(guest_name)) <= 160))`
- Unique partial expression index `competition_roster_unique_guest_name ON competition_roster (competition_id, lower(btrim(guest_name))) WHERE role = 'guest'` to reject case-insensitive duplicate guest names within the same competition.
- Drop `competition_games.first_server_id REFERENCES players(id)` while keeping `CHECK (first_server_id IN (first_player_id, second_player_id))`. Keep composite foreign keys `(competition_id, first_player_id)` and `(competition_id, second_player_id)` referencing `competition_roster(competition_id, member_id)`.
- Add `BEFORE INSERT ON competition_games` trigger check (extending `prevent_pending_game_creation`) ensuring both `first_player_id` and `second_player_id` exist in `competition_roster` with `role IN ('player', 'guest')` (rejecting `operator` as a playing competitor) and that `creator_id` is either one of the two registered playing competitors or an `operator` on `competition_roster` for that competition.
- Update `prevent_pending_roster_addition` trigger to skip the `account_deletions` check when `NEW.player_id IS NULL` (guest).
- Update `competition_roster_by_player` index to `WHERE player_id IS NOT NULL` so account deletion and player lookups stay fast.

**Alternatives Considered:**
- _Guest rows in `players` (`kind = 'guest'`, nullable `email`):_ Rejected because every read/write query against `players` or `active_players` (sessions, Firebase linking, directory, friendships, admin approval, push subscriptions, account deletion) would need defensive `kind = 'registered'` filters, increasing security and maintenance risk.
- _Separate `competition_guests` table:_ Rejected because `competition_games.first_player_id` / `second_player_id` could no longer enforce a single composite foreign key to `competition_roster`.

### 2. Backwards-Compatible Client-to-API Contracts

All writes run through NestJS `ApplicationSessionGuard` (`@VerifiedPlayer()`) and verify authorization in `CompetitionsService` + SQL guards inside `CompetitionsDao`:

1. **Create Competition (`POST /api/competitions`)**
   - Request DTO (`NewCompetition`):
     - `name: string` (required, trimmed non-blank)
     - `firstServeStrategy?: FirstServeStrategy`
     - `playerIds?: string[]` (optional if `guests` supplies >= 2 competitors; defaults to `[]`; existing clients sending `playerIds` with >= 2 UUIDs continue unchanged)
     - `operatorIds?: string[]` (optional UUID v4 array)
     - `guests?: { name: string }[]` (optional array; each trimmed non-blank `1..160` chars, distinct case-insensitively)
   - Validation:
     - `playerIds.length + guests.length >= 2` (at least 2 competitors).
     - `organizerId` must be present in either `playerIds` or `operatorIds` (for legacy clients sending only `playerIds` without `operatorIds` or `guests`, keep existing behavior where the submitted `playerIds` are validated; UI always includes `organizerId` in either `playerIds` or `operatorIds`).
     - No duplicate UUIDs within or across `playerIds` and `operatorIds`; all UUIDs must be approved rows in `active_players`.
   - Persistence: Single `Database.transactionBatch` inserting `competitions`, registered `competition_roster` rows (`player` and `operator`), and generated-UUID `guest` rows.

2. **Open-Competition Roster Mutations (Locked via `Database.writeCompetition(competitionId)`)**
   - `POST /api/competitions/:id/operators/join`
     - Allowed for any approved active player when `competitions.ended_at IS NULL` and caller has no existing row in `competition_roster` for `:id`.
     - Inserts `(id, actorId, actorId, 'operator', NULL)` and increments `competitions.revision` (triggering PostgreSQL `NOTIFY` for SSE clients).
     - Returns updated competition detail (same shape as `GET /api/competitions/:id`).
     - Errors: `404 COMPETITION_NOT_FOUND`, `409 COMPETITION_ENDED`, `409 ALREADY_ON_ROSTER`.
   - `DELETE /api/competitions/:id/operators/me`
     - Allowed when `competitions.ended_at IS NULL`, caller has `role = 'operator'` on `:id`, and caller is NOT `creator_id` of any `status = 'in_progress'` game in `:id`.
     - Deletes caller's `competition_roster` row and increments `competitions.revision`.
     - Returns updated competition detail.
     - Errors: `409 OPERATOR_ACTIVE_GAME`, `409 COMPETITION_ENDED`, `404 NOT_COMPETITION_OPERATOR`.
   - `POST /api/competitions/:id/guests`
     - Body: `{ name: string }` (trimmed, `1..160` chars).
     - Allowed only for `competition.organizer_id === actorId` when `ended_at IS NULL`.
     - Inserts `(id, randomUUID(), NULL, 'guest', trimmedName)` and increments `competitions.revision`.
     - Returns updated competition detail.
     - Errors: `403 NOT_COMPETITION_ORGANIZER`, `409 COMPETITION_ENDED`, `409 DUPLICATE_GUEST_NAME`.

3. **Roster & Game Read Shapes (Additive)**
   - Every item in `competition.roster` gains `role: "player" | "operator" | "guest"`:
     `{ id, displayName, avatarUrl, role }`.
   - `CompetitionsDao.rosterView`:

     ```sql
     SELECT r.competition_id, r.member_id AS id, r.role,
       COALESCE(p.display_name, r.guest_name) AS display_name,
       p.avatar_key
     FROM competition_roster AS r
     LEFT JOIN active_players AS p ON p.id = r.player_id
     WHERE r.role = 'guest' OR p.id IS NOT NULL
     ```
   - `gamePlayers` and `correctionCommands` / `correctionTargets` resolve competitor display names via `LEFT JOIN competition_roster` + `LEFT JOIN players` using `COALESCE(p.display_name, r.guest_name)`.

4. **Game Creation, Scoring Mode, Takeover, Rematch, Abandonment & Push Fan-out**
   - **Game creation (`POST /api/competitions/:id/games`)**:
     - Both `firstPlayerId` and `secondPlayerId` must be distinct `competition_roster` rows with `role IN ('player', 'guest')`.
     - Caller (`creatorId`) must either have `role = 'player'` AND be one of `[firstPlayerId, secondPlayerId]`, OR have `role = 'operator'` on the competition roster.
     - If `scoringMode === "two-watch"` and either (a) caller is an `operator` or (b) either competitor is a `guest`, reject with `400 SCORING_MODE_UNAVAILABLE`.
     - Cross-competition active-game lock (`Database.writeCompetitionWithPlayers(competitionId, [firstId, secondId])`) continues to guard both competitors (including guest `member_id`s) against overlapping live games while not artificially blocking an operator from creating games for different pairs.
     - `inviteGamePlayers` joins `competition_roster` with `r.role = 'player' AND r.player_id IS NOT NULL AND r.player_id <> g.creator_id` so guests never get invitations and both registered players get invitations when an operator starts their game.
   - **Watch readiness (`GET /api/competitions/:id/watch-readiness`)**:
     - Returns `{ bothReady: false }` immediately when caller is an `operator` or either competitor is a `guest` (no `watch_readiness` query needed).
   - **Change scoring mode (`POST /api/competitions/:id/games/:gameId/scoring-mode`)**:
     - Reject switching to `two-watch` if either competitor has `role = 'guest'` or `creator_id NOT IN (first_player_id, second_player_id)`.
   - **Take over scoring (`POST /api/competitions/:id/games/:gameId/scorer`)**:
     - Allowed when `scoring_mode = 'single'`, `status = 'in_progress'`, competition is open, `creator_id <> callerId`, and `callerId` is either a registered playing competitor (`callerId IN (first_player_id, second_player_id)`) OR a roster `operator` (`EXISTS (SELECT 1 FROM competition_roster WHERE competition_id = ... AND player_id = callerId AND role = 'operator')`).
     - Capture `previous_creator_id` via CTE/RETURNING before updating `creator_id`, and send the `takeover` Web Push notification to `previous_creator_id` (instead of assuming the other player was the former scorer).
   - **Switch-hands Web Push (`awardPoint` and `redo`)**:
     - Compute eligible push recipients as `[first_player_id, second_player_id]` filtered to registered `player`s (`role = 'player'`) whose `id !== actorId`. Notify each recipient (0 for guest-only matches, 1 for player-vs-player or operator-on-player-vs-guest, 2 for operator-on-player-vs-player).
   - **Rematch (`POST /api/competitions/:id/games/:gameId/rematch`)**:
     - Allow `creator_id === actorId` when `actorId` is either one of the two registered competitors OR still holds `role = 'operator'` on `competition_roster`.
   - **Abandon (`POST /api/competitions/:id/games/:gameId/abandon`)**:
     - Allow `competition.organizer_id === actorId`, `participates(game, actorId)`, OR `game.creator_id === actorId` (active operator).
   - **Account Deletion (`AccountDeletionDao`)**:
     - `options()` and `resolveOneCompetition()` join `competition_roster` with `active_players` on `r.player_id` — guests (`player_id IS NULL`) are automatically excluded, while registered `operator`s remain valid handoff candidates.
     - `removeOneGame()` already deletes games where `creator_id = playerId` or `game_commands.actor_id = playerId`, so operated games are erased when an operator deletes their account.

### 3. Watch-to-Phone & Active-Games Contracts (Protocol v3)

1. **`GET /api/competitions/active-games`**
   - Include games where `g.first_player_id = actorId OR g.second_player_id = actorId OR g.creator_id = actorId`.
   - Join `competition_roster` + `LEFT JOIN active_players` for both competitors so guest names resolve cleanly.
   - Return additive fields alongside legacy fields:

     ```json
     {
       "gameId": "...",
       "competitionId": "...",
       "competitionName": "...",
       "role": "player" | "operator",
       "firstPlayerName": "Alex",
       "secondPlayerName": "Jordan",
       "firstScore": 7,
       "secondScore": 5,
       "opponentName": "Jordan",
       "ownScore": 7,
       "opponentScore": 5
     }
     ```

     (For `role: "operator"`, legacy `opponentName` carries `"Alex vs Jordan"` and `ownScore`/`opponentScore` carry `firstScore`/`secondScore`.)

2. **`GET /api/competitions/:id/games/:gameId/scoreboard`**
   - Authorize when `actorId` is a playing competitor, `game.creator_id`, or a roster `operator` for `:id`.
   - Add additive fields:
     - `viewerRole: "player" | "operator"` (`actorId` in players ? `"player"` : `"operator"`).
     - Each entry in `players`: `{ id, name, score, isGuest }`.
     - `canChangeScoringMode`: `organizer && inProgress && viewerRole === "player" && players.every(p => !p.isGuest)`.
     - `canTakeOver`: `!organizer && inProgress && scoringMode === "single" && (participates || isRosterOperator)`.
     - `canAbandon`: `inProgress && (participates || organizer || competition.organizer_id === actorId)`.
     - `canRematch`: `organizer && competitionOpen && status === "finished" && winnerId !== null && !successor && (participates || isRosterOperator)`.

3. **Watch Protocol Versioning (`v3`) & Failure Handling**
   - Bump `WatchScoreboardProtocol.scoringVersion` (Android `apps/android/shared`) and `WatchRequest.scoringProtocolVersion` (Apple `UchivaCore`) from `2` to `3`.
   - On both phone bridges (`WatchScoreboardBridge.kt` and `PhoneWatchBridge.swift`):
     - If a watch with `protocol < 3` requests a snapshot whose `viewerRole == "operator"`, reject with `"Update Uchiva on your watch to operate this game."`
     - Player-mode snapshots (including playing against a `guest`) remain compatible with `protocol >= 2` because the wearer is still in `players`.
   - **Data ownership & offline resilience:**
     - Watch point commands (`WatchCommand`) continue to carry the explicit target `playerId` UUID (`first_player_id` or `second_player_id`), so swapping sides locally on the watch ONLY changes display order and hit-region mapping; every queued point remains bound to its immutable player UUID across offline queues, restarts, and retries.
     - `WatchOutbox` (Apple) and `PointQueue` (Wear OS) require zero wire-format changes for point delivery.

### 4. Dedicated Operator Watch Scorecard Interaction Model

- **Player mode (`viewerRole == "player"`):** Completely unchanged — eyes-free whole-face Tap = wearer, Swipe left = opponent, Hold = undo (and configured gesture in `two-watch`).
- **Operator mode (`viewerRole == "operator"`):**
  - Display order defaults to `[players[0], players[1]]` and can be toggled locally via a `swappedSides: Boolean` state scoped to `(gameId)` on the watch Management page (`Swap sides` on Wear OS, `Swap players` on Apple Watch).
  - **Wear OS (`ScoringSurface.kt` + `WatchScoreboard.kt` + `WatchScoreboardState.kt`):**
    - `PointsPage` displays Left player (`displayedPlayers[0]`, cranberry arc/half) and Right player (`displayedPlayers[1]`, cobalt arc/half).
    - In operator mode, `ScoringGesture` classifies taps by normalized horizontal touch coordinate `x / width`:
      - `x < 0.45 * width` → `TapLeft` → record point for `displayedPlayers[0].id` (1 short pulse).
      - `x > 0.55 * width` → `TapRight` → record point for `displayedPlayers[1].id` (2 short pulses).
      - `0.45..0.55` center seam → ignored (prevents ambiguous boundary taps).
      - Horizontal swipe → ignored for scoring.
      - Hold anywhere → undo last eligible rally.
    - All existing guards (1s lockout, palm/multi-touch rejection, ambient lockout, local-win pause) remain active.
  - **Apple Watch (`WatchGameView.swift` + `WatchStore.swift` + `WatchGesture.swift`):**
    - `WatchGameView` displays Top card (`displayedPlayers[0]`, cranberry) and Bottom card (`displayedPlayers[1]`, cobalt).
    - In operator mode, `WatchGesture` classifies taps by vertical touch coordinate within the two-card container (ignoring the inter-card gap and bottom status pill):
      - Tap inside Top card bounds → record point for `displayedPlayers[0].id` (`.directionUp` haptic).
      - Tap inside Bottom card bounds → record point for `displayedPlayers[1].id` (`.directionDown` haptic).
      - Horizontal swipe → ignored for scoring.
      - Hold anywhere → undo last eligible rally.
  - **Confirmed finish for operators:** `confirmedWearerWin` evaluates `false` when `viewerRole == "operator"`, preventing personal victory celebration aura while still displaying the winner result, final score, and `Rematch` / `Finish` actions.

### 5. Web, Android Phone, and iPhone UI Boundaries

- **Web (`apps/web/src/entities/competition/` & `apps/web/src/pages/competitions/`):**
  - Add `role: "player" | "operator" | "guest"` to `RosterMember` model and add API client helpers for `joinAsOperator`, `leaveOperator`, and `addGuest`.
  - Update `CreateCompetitionForm` (role selector for self & registered members, guest name composer + chips, competitor-only matchup suggestion), `CompetitionDetail` (Join as operator banner, Add guest form for organizer, Competitors vs Operators roster sections, `AddGameForm` operator/guest branching), and `Scoreboard` (operator banner, `Guest` badge, local `Swap sides` toggle, `canFollow` includes `game.creatorId === playerId`).
- **Android Phone (`apps/android/mobile/`):**
  - Update `Competition.kt`, `CompetitionApiClient.kt`, `CompetitionRepository.kt`, `CompetitionScreenState.kt`, `CompetitionScreens.kt`, and `CompetitionScoreboard.kt` mirroring the Material 3 sheets and scoreboard patterns in `DESIGN.md`.
- **iPhone (`apps/apple/iPhone/` & `apps/apple/Sources/UchivaCore/`):**
  - Update `Competition.swift`, `CompetitionClient.swift`, `CompetitionStore.swift`, `CompetitionViews.swift`, `GameScoreboard.swift`, and `LiveActivityManager.swift` following SwiftUI + iOS 26 Liquid Glass patterns (`UchivaGlass.swift`) with iOS 18 fallbacks.

## Risks / Trade-offs

- **PostgreSQL migration alters `competition_roster` primary key (`player_id` → `member_id`) and composite FKs on `competition_games`** → Execute atomically in a single migration transaction (`0006-roster-roles.ts`) under the migration role before rolling out the new application image. Backfill `member_id = player_id` and `role = 'player'` for all existing rows so zero existing data is lost or rewritten semantically.
- **Ambiguous operator taps near the divider on small watches** → Enforce a 10% center deadzone on Wear OS (between 45% and 55% width) and card-bounds hit-testing excluding the inter-card gap on Apple Watch, paired with distinct 1-pulse / 2-pulse (Wear OS) or `.directionUp` / `.directionDown` (Apple Watch) haptics and hold-to-undo.
- **Guests with the same display name as a registered player in the same competition** → Keep `Guest` badge visible beside guest names in roster, game setup, game rows, and scoreboards so players and operators can always distinguish a guest from a registered user.
- **Older watch binaries encountering operator games** → Gate operator snapshots behind watch protocol v3 with a clear update prompt, while preserving v2 compatibility for all player-mode games (including player vs guest).

## Migration Plan

1. Deploy and run `npm run build -w @uchiva/backend && npm run migrate -w @uchiva/backend` under the PostgreSQL migration role to apply `0006-roster-roles.ts`.
2. Verify `GET /api/health`, `GET /api/db/health`, and existing competition reads.
3. Roll out the updated container image (NestJS API + React web dashboard).
4. Ship updated Android (phone + Wear OS) and Apple (iPhone + Apple Watch) builds via the normal release tags; existing v2 watch builds continue working for player-mode games until updated.
5. **Rollback:** If rolling back application code before any guest/operator rows are created, the `0006` schema remains backwards-compatible with queries reading `player_id` (since `player_id` column is preserved on `competition_roster`). If guest rows already exist, rollback requires restoring from pre-migration backup or keeping the updated backend.
