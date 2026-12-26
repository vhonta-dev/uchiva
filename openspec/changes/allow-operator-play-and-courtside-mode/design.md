# Design

## Context

See `proposal.md` for motivation and visual mockups, and `specs/*/spec.md` for behavioral contracts.

Following `add-roster-roles` (migration `0006-roster-roles.ts`), `competition_roster` stores `(competition_id, member_id, player_id, role, guest_name)` with `role IN ('player', 'operator', 'guest')`, and `competition_games` enforces:
- `scoring_mode IN ('single', 'two-watch')` (baseline migration `0001-baseline.ts`).
- `prevent_pending_game_creation` and `enforce_game_scoring_roles` triggers rejecting `role = 'operator'` as `first_player_id` or `second_player_id`, and restricting `two-watch` to `first_role = 'player' AND second_role = 'player'`.
- `CompetitionsDao.inviteGamePlayers`, `CompetitionsDao.registeredCompetitors`, and `scoringModeQueries.recordChange` all filter strictly on `role = 'player'`.
- `CompetitionsDao.leaveOperator` executes `DELETE FROM competition_roster`, which assumes an operator has never played a game referenced by `competition_games_first_roster_fk` / `competition_games_second_roster_fk`.
- `activeGameQueries.forPlayer` returns every live game where the caller is a competitor or `creator_id`, so operating a second match in `single` mode pushes it into watch offers; `PhoneWatchBridge.rememberCreated`, `WatchScoreboardBridge.publish`, and `LiveActivityManager.sync` similarly react to every created/opened live game regardless of intent.
- `apps/apple/Uchiva.xcodeproj/project.pbxproj` sets `TARGETED_DEVICE_FAMILY = 1` (iPhone-only), and `WatchProtocol.swift` / `WatchScoreboardProtocol.kt` decode `ScoringMode` as a closed enum (`single`, `two-watch`).

## Goals / Non-Goals

**Goals:**
- Make every `operator` a full playing competitor without adding a fourth roster role or breaking existing `competition_roster` rows.
- Support safe `player` → `operator` promotion and FK-safe `operator` → `player` demotion on open competitions.
- Add the `courtside` scoring mode across PostgreSQL, NestJS, React web, Android phone/tablet, Wear OS, iPhone/iPad, and Apple Watch while keeping watch active-game discovery, watch hints, and iPhone Live Activities isolated from `courtside` games.
- Keep concurrent play-on-watch + courtside-on-paired-phone/tablet conflict-free end to end.
- Deliver native iPad support (`TARGETED_DEVICE_FAMILY = "1,2"`), adaptive Android tablet & responsive web layouts, and an optional client-local 2-second hold-to-unlock **Courtside Lock**.

**Non-Goals:**
- Unauthenticated or token-scoped scoring links for a guest's personal device.
- Multi-match tournament kiosk navigation inside Courtside Lock (guests inside Courtside Lock score, undo/redo, swap sides, finish, and rematch the active court match; unlocking restores full competition controls).
- Server-persisted Courtside Lock state or PIN storage (lock state is purely device-local UI protection).

## Decisions

### 1. Keep `role IN ('player', 'operator', 'guest')` and Treat `operator` as "Player + Operate"

**Decision:** Do not introduce a fourth role (`player_operator`). Keep `competition_roster.role IN ('player', 'operator', 'guest')` and broaden competitor eligibility in PostgreSQL triggers, NestJS services/DAOs, and client UIs so **every `operator` is also a competitor**:
- Competitor set = `role IN ('player', 'operator', 'guest')` (i.e. every row in `competition_roster`).
- Registered competitor set = `role IN ('player', 'operator') AND player_id IS NOT NULL`.
- Creation validation in `CompetitionsService.create`: `playerIds.length + operatorIds.length + guests.length >= 2`.
- Role promotion & safe demotion on open competitions (locked via `Database.writeCompetition(competitionId)`):
  - `POST /api/competitions/:id/operators/join`:
    - No existing roster row → `INSERT (competition_id, actorId, actorId, 'operator', NULL)` + bump `competitions.revision`.
    - Existing row with `role = 'player'` → `UPDATE competition_roster SET role = 'operator'` + bump `competitions.revision`.
    - Existing row with `role = 'operator'` → `409 ALREADY_ON_ROSTER`.
  - `DELETE /api/competitions/:id/operators/me`:
    - Check if `actorId` is `creator_id` of any `status = 'in_progress'` game in `:id` where `actorId NOT IN (first_player_id, second_player_id)` (actively operating another pair's game) → if so, reject with `409 OPERATOR_ACTIVE_GAME`.
    - Check if `actorId` appears as `first_player_id` or `second_player_id` in ANY row of `competition_games` for `:id` → if so, `UPDATE competition_roster SET role = 'player'` + bump `competitions.revision`; otherwise `DELETE FROM competition_roster` + bump `competitions.revision`.

**Alternatives Considered:**
- _Separate `player_operator` role or boolean `can_operate` column:_ Rejected because it doubles role UI permutations across 3 clients and complicates roster badges while friend groups never asked for a non-playing referee restriction.

### 2. Add `courtside` as a First-Class `scoring_mode` in PostgreSQL (`0007-playing-operators-and-courtside-mode.ts`)

**Decision:** Add `'courtside'` alongside `'single'` and `'two-watch'` in PostgreSQL migration `0007-playing-operators-and-courtside-mode.ts` (applied via `npm run migrate -w @uchiva/backend` under the migration role before rolling out the NestJS image):

```sql
-- Drop & recreate scoring_mode / mode CHECK constraints dynamically by column lookup
-- (matching 0006's safe pg_constraint lookup pattern)
ALTER TABLE competition_games
  ADD CONSTRAINT competition_games_scoring_mode_check
  CHECK (scoring_mode IN ('single', 'two-watch', 'courtside'));

ALTER TABLE game_scoring_mode_actions
  ADD CONSTRAINT game_scoring_mode_actions_mode_check
  CHECK (mode IN ('single', 'two-watch', 'courtside'));
```

Update triggers `prevent_pending_game_creation()` and `enforce_game_scoring_roles()`:
- Competitors (`first_role`, `second_role`): valid when `IN ('player', 'operator', 'guest')`.
- Creator (`creator_role`): valid when `(creator_role = 'player' AND NEW.creator_id IN (NEW.first_player_id, NEW.second_player_id)) OR creator_role = 'operator'`.
- `two-watch` guard: valid only when `first_role IN ('player', 'operator') AND second_role IN ('player', 'operator') AND NEW.creator_id IN (NEW.first_player_id, NEW.second_player_id)`.
- `courtside` guard: valid for any authorized creator and competitor pair.

NestJS persistence & service updates (`apps/backend/src/competitions/`):
- `scoring-mode.ts`: `scoringModes = ["single", "two-watch", "courtside"] as const`.
- `competitions.dao.ts`:
  - `createGame`: set `scoring_mode_version = CASE WHEN ${game.scoringMode} <> 'single' THEN 1 ELSE 0 END` so `gameView()` emits `scoringMode: "courtside"` and `modeVersion: 1` immediately upon creation. Allow `role IN ('player', 'operator', 'guest')` for competitors and `role IN ('player', 'operator')` for `two-watch`.
  - `inviteGamePlayers` and `registeredCompetitors`: change `r.role = 'player'` to `r.role IN ('player', 'operator')`.
  - `takeOverScoring`: change `scoring_mode = 'single'` to `scoring_mode IN ('single', 'courtside')`.
- `game-history.queries.ts`:
  - `historyWrites.award`: change `g.scoring_mode = 'single'` to `g.scoring_mode IN ('single', 'courtside')`.
- `scoring-mode.queries.ts`:
  - `recordChange`: change `r1.role = 'player'` / `r2.role = 'player'` to `r1.role IN ('player', 'operator')` / `r2.role IN ('player', 'operator')`.
- `active-games.queries.ts`:
  - `activeGameQueries.forPlayer`: add `AND g.scoring_mode <> 'courtside'` so watch discovery excludes all `courtside` games.
- `competitions.service.ts`:
  - `gamePair`: treat `role IN ('player', 'operator', 'guest')` as competitors; compute `canUseTwoWatch = (creatorId === firstId || creatorId === secondId) && first?.role !== "guest" && second?.role !== "guest"`.
  - `awardPoint`: treat `current.scoring_mode === "single" || current.scoring_mode === "courtside"` identically for organizer-only scoring authorization.
  - `scoreboard` (watch snapshot endpoint): when `game.scoring_mode === "courtside"`, return `canScore: false`, `canTakeOver: false`, `canChangeScoringMode: false` (read-only on watches) while returning `scoringMode: "courtside"`.
  - `takeOverScoring`: accept `saved.scoring_mode === "single" || saved.scoring_mode === "courtside"`.
  - All mutations remain behind `ApplicationSessionGuard` (`@VerifiedPlayer()`), using NestJS's verified-TLS Kysely pool (`Database.writeCompetition` / `Database.writeCompetitionWithPlayers` advisory locks). Note that `activeGameConflict(firstId, secondId)` already locks only playing competitors (`first_player_id`, `second_player_id`), so an operator playing Game 1 can concurrently create and score Game 2 without lock contention or conflict.

**Alternatives Considered:**
- _Client-only "Courtside view" toggle without a backend `scoring_mode`:_ Rejected because the backend `active-games` endpoint and paired watch bridges need authoritative knowledge that Game 2 is courtside so it is never offered on the operator's watch, never replaces their iPhone Live Activity, and persists across refreshes and rematches (`rematch` inherits `source.scoring_mode`).

### 3. Watch-to-Phone Isolation & Protocol v4 Contract

**Data Ownership & Concurrency:**
- NestJS/PostgreSQL remains the sole authority for game scores, revisions, and scoring mode.
- Both `PhoneWatchBridge` (iOS) and `WatchScoreboardBridge` (Android) key watch sessions by `GameReference` (`competitionId`, `gameId`) and operate independently of the foreground phone UI route. Thus, while the phone UI renders Game 2 (`courtside`) with Courtside Lock enabled, background WatchConnectivity / Wear OS Data Layer messages for Game 1 (`single` or `two-watch`) continue relaying cleanly to `/api/competitions/:id/games/:game1Id/...`.

**Bridge & Watch Protocol Changes (`v3` → `v4`):**
- Bump `WatchScoreboardProtocol.scoringVersion` (Android `apps/android/shared`) and `WatchRequest.scoringProtocolVersion` (Apple `UchivaCore`) from `3` to `4`.
- Add `ScoringMode.Courtside("courtside", "Courtside device")` (Kotlin) and `ScoringMode.courtside = "courtside"` (Swift).
- **Hint suppression:**
  - iOS `CompetitionStore` / `PhoneWatchBridge`: do NOT call `bridge.rememberCreated(game)` or `bridge.publish(game, revision:)` when `game.scoringMode == .courtside`.
  - Android `CompetitionScreenState` / `WatchScoreboardBridge`: do NOT call `watchBridge.publish(competitionId, saved)` when `saved.scoringMode == ScoringMode.Courtside`.
- **Legacy watch gating & failure handling:**
  - In `PhoneWatchBridge.receive(.snapshot)` and `WatchScoreboardBridge.snapshot`: if `saved.scoringMode == .courtside` and incoming watch `protocolVersion < 4`, return `rejected` with `"This game is scored on a courtside device."` BEFORE sending the snapshot payload (preventing enum decoding crashes on v2/v3 watches).
  - Protocol `v4` watches (Wear OS `WatchScoreboard.kt`, Apple Watch `WatchGameView.swift`) decode `ScoringMode.courtside`, see `canScore == false`, disable tap/swipe scoring, and display a concise `"Scored courtside"` badge if the wearer opens the game via an invitation.
- **iPhone Live Activity isolation (`LiveActivityManager.swift`):**
  - In `LiveActivityManager.sync(competition:game:viewerId:)`: if `game.scoringMode == .courtside`, never call `Activity.request(...)` and never terminate activities for *other* games. If an existing activity matches this exact `game.id` (e.g., switched from `single` → `courtside`), end only that matching activity.

### 4. Courtside UI, Optional Courtside Lock, and Native iPad / Android Tablet Adaptation

- **Game Setup Smart Default (Web, Android, iPhone/iPad):**
  - Derive `viewerIsPlayingLive` from the already-loaded `competition.games` (any `in_progress` game where `game.players` includes `viewerId`) — zero extra API calls needed for same-competition play, and optional check against active games if desired.
  - When `viewerIsOperator && !viewerInDraftPair && viewerIsPlayingLive`, preselect `scoringMode = "courtside"`; otherwise preserve existing defaults (`two-watch` when eligible & ready, else `single`), with `courtside` always available in the scoring mode picker.
- **Full-Bleed Split-Court Layout & Screen Wake Lock:**
  - Triggered automatically when viewing an in-progress `courtside` game as its active scorer (`gameOrganizer && live && scoringMode == "courtside"`), with an option to toggle between Courtside split view and standard detail (e.g. rally history drawer) when unlocked.
  - **Web (`apps/web/src/pages/competitions/ui/scoreboard.tsx`):** Full-viewport layout (`min-h-dvh`), responsive CSS grid (`grid-cols-2` on landscape / `>= 640px`, stacked equal halves on narrow portrait) with fluid `clamp()` Barlow Condensed numerals, best-effort `navigator.wakeLock?.request("screen")` (re-acquired on `visibilitychange`), optional Fullscreen API button, and local `swappedSides` + `courtsideLocked` state.
  - **Android (`apps/android/mobile`):** Adaptive `BoxWithConstraints` layout switching cleanly between tablet/landscape side-by-side split court and portrait stacked halves; `DisposableEffect` applying `window.addFlags(FLAG_KEEP_SCREEN_ON)` while active; `BackHandler(enabled = courtsideLocked)` suppressing system/gesture back while locked; adaptive wide-screen layout for competition list/detail on tablets (`maxWidth >= 600.dp`).
  - **Apple (`apps/apple`):**
    - Update `apps/apple/Uchiva.xcodeproj/project.pbxproj`: set `TARGETED_DEVICE_FAMILY = "1,2"` for `Uchiva`, `UchivaLiveActivity`, and `UchivaTests` (keeping `UchivaWatch` at `4`).
    - Update `apps/apple/Configuration/iPhone.plist`: add `UISupportedInterfaceOrientations` (portrait + landscapeLeft + landscapeRight) and `UISupportedInterfaceOrientations~ipad` (all four orientations).
    - In `Dashboard.swift`, `CompetitionViews.swift`, and `GameScoreboard.swift`: adapt to `horizontalSizeClass` / `GeometryReader` for spacious iPad layouts and full-bleed edge-to-edge Courtside split court; manage `UIApplication.shared.isIdleTimerDisabled = true` via `.onAppear`/`.onDisappear`/`.onChange(of: scenePhase)` while viewing a live Courtside match; hide tab bar (`.toolbar(.hidden, for: .tabBar)`), navigation bar (`.navigationBarBackButtonHidden(true)` + `.toolbar(.hidden, for: .navigationBar)`), and disable interactive pop gesture while `courtsideLocked` is true.
- **2-Second Hold-to-Unlock Gesture (All Three Clients):**
  - Client-local boolean `courtsideLocked` (default `false`; enabled via a `Lock screen` button on the Courtside top bar).
  - Unlock control displays a compact pill (`Hold to unlock`) with a live circular/linear progress fill over `2000ms` continuous press; releasing early resets progress. Accessible fallback button semantics (`accessibilityAction`) allow assistive technologies to unlock cleanly.
  - When a locked game finishes, `Rematch` and `Finish` stay accessible on the locked overlay alongside `Hold to unlock`; if the game is abandoned or the competition closes remotely, the locked overlay shows the saved outcome and a direct `Unlock` button so a guest is never stranded.

### 5. Workspace & Native Target Mapping

- `apps/backend`: Migration `0007-playing-operators-and-courtside-mode.ts`, `scoring-mode.ts`, `competition.dto.ts`, `competitions.service.ts`, `competitions.dao.ts`, `active-games.queries.ts`, `game-history.queries.ts`, `scoring-mode.queries.ts`, plus integration tests in `deploy/database.test.js`.
- `apps/web`: `apps/web/src/entities/competition/` (models, API clients, `isCompetitor` helper including `operator`) and `apps/web/src/pages/competitions/ui/` (`competitions-page.tsx`, `detail.tsx`, `scoreboard.tsx`).
- `apps/android/shared`: `WatchScoreboardProtocol.kt` (protocol `v4`, `ScoringMode.Courtside`).
- `apps/android/mobile`: `Competition.kt`, `CompetitionScreenState.kt`, `CompetitionScreens.kt`, `CompetitionScoreboard.kt`, `WatchScoreboardBridge.kt`.
- `apps/android/wear`: `WatchScoreboardState.kt`, `WatchScoreboard.kt` (read-only courtside status for protocol `v4`).
- `apps/apple/Sources/UchivaCore`: `WatchProtocol.swift` (protocol `v4`, `ScoringMode.courtside`).
- `apps/apple/iPhone` + `Uchiva.xcodeproj` + `Configuration/iPhone.plist`: universal iPad target settings, `Dashboard.swift`, `Competition.swift`, `CompetitionStore.swift`, `CompetitionViews.swift`, `GameScoreboard.swift`, `LiveActivityManager.swift`, `PhoneWatchBridge.swift`.
- `apps/apple/Watch`: `WatchStore.swift`, `WatchGameView.swift` (read-only courtside status for protocol `v4`).

## Risks / Trade-offs

- **PostgreSQL migration modifies `competition_games` and `game_scoring_mode_actions` CHECK constraints and triggers** → Use `pg_constraint` dynamic constraint lookup (matching `0006-roster-roles.ts`) inside a single migration transaction under the migration role so constraint names match cleanly across fresh and upgraded databases with zero data rewrite.
- **Older v2/v3 watches encountering a `courtside` game via an invitation** → Exclude `courtside` from `active-games` and gate `courtside` snapshots behind watch protocol `v4` in both phone bridges so older watches receive a clean rejection string instead of crashing enum decoding.
- **Screen wake lock left enabled if app backgrounds or navigates away** → Tie wake lock strictly to lifecycle/visibility (`visibilitychange` on web, `DisposableEffect` on Android, `onDisappear` + `scenePhase` on iOS/iPadOS) so idle timer always restores when leaving Courtside mode or backgrounding the app.
- **Enabling iPad in Xcode (`TARGETED_DEVICE_FAMILY = "1,2"`) affects App Store Connect submission requirements** → App Store Connect may require iPad screenshots when submitting a new universal version to the App Store (TestFlight internal builds upload seamlessly under the existing App ID and provisioning profile); capture iPad simulator screenshots before the next App Store release.
- **Guest accidentally exiting or reaching account settings on the operator's device** → Optional 2-second hold-to-unlock Courtside Lock hides all navigation chrome and blocks system/gesture back while keeping match scoring, undo/redo, swap sides, rematch, and finish frictionless.

## Migration Plan

1. Run `npm run build -w @uchiva/backend && npm run migrate -w @uchiva/backend` under the PostgreSQL migration role to apply `0007-playing-operators-and-courtside-mode.ts`.
2. Verify `GET /api/health` and `GET /api/db/health` succeed and existing competitions/games read unchanged.
3. Roll out the updated NestJS + React web container image.
4. Ship updated Android (`mobile` + `wear`) and Apple (`Uchiva` universal iPhone/iPad + `UchivaWatch`) builds via the normal `v*` release pipeline; older v2/v3 watches continue working for `single` and `two-watch` games until updated.
5. **Rollback:** Before any `courtside` games or operator-played games exist, application code can roll back cleanly while keeping migration `0007` in place. Once `courtside` games exist, older backend/client binaries would reject `'courtside'` values, so rollback would require either keeping `0007` + updated backend or converting live `courtside` rows back to `'single'`.
