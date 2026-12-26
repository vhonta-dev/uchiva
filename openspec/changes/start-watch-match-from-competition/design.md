# Design

## Context

In multi-player competitions ("party mode"), all players are already registered on a competition's roster (created once on phone or web). Between matches, players want to rotate opponents straight from Wear OS or Apple Watch without pulling out a phone.

Today:
- `POST /api/competitions/:id/games` already validates roster membership, `firstServeStrategy`, `target` (`11 | 21`), `scoringMode` (`single | two-watch`), and the one-live-game-per-player invariant, but lacks `actionId` idempotency and `?view=scoreboard` single-RTT projection.
- Watches only receive `activeGames` and `invitations` in `.offers`, so they have no knowledge of open competitions or roster members when idle or at the end of a game.

## Goals / Non-Goals

**Goals:**
- Let a roster `player` or `operator` switch opponents and start a new match in **2–3 taps** from Wear OS or Apple Watch (from Final Score or Offers/Home).
- Surface clear party context on the watch: competition win tallies, `Guest` tags, live `Playing` availability, and auto-detected `two-watch` eligibility.
- Keep watch creation single-RTT (`?view=scoreboard`) and safely idempotent across flaky Bluetooth replies (`actionId`).
- Preserve full backwards compatibility with protocol v4 watches and existing phone/web clients.

**Non-Goals:**
- Creating competitions or adding/removing guests on the watch.
- Starting `courtside` matches or operator-for-two-others matches from the watch.
- Auto-abandoning an in-progress game silently without confirmation.

## Contract & Boundary Changes

### 1. Backend API & PostgreSQL Persistence (`apps/backend`)

#### Additive Migration (`0010-game-creation-action-id.ts`)

- Applied under the migration role (`npm run migrate -w @uchiva/backend`) before deploying code that writes `creation_action_id`:
  - `ALTER TABLE competition_games ADD COLUMN creation_action_id uuid;`
  - `CREATE UNIQUE INDEX competition_games_creation_action_id ON competition_games (competition_id, creation_action_id) WHERE creation_action_id IS NOT NULL;`
- Runtime NestJS connects to PostgreSQL over verified TLS through the existing bounded Kysely/pg pool (`Database`).

#### Access Control & Locking

- Both `GET /api/competitions/watch-setup` and `POST /api/competitions/:id/games` remain guarded by `ApplicationSessionGuard` (verified active approved player principal).
- `GET /api/competitions/watch-setup`:
  - Runs in a single `repeatable read` `read only` transaction.
  - Filters strictly to `ended_at IS NULL` competitions where the caller has a `competition_roster` row with `role IN ('player', 'operator')` and `player_id = viewer.playerId`.
  - Queries per-competition roster members (excluding the caller), finished-game win totals per member in that competition, current global active-game membership (`in_progress` across all competitions) for `inActiveGame`, caller's most recent game target & opponent in that competition (`defaultTarget`, `lastOpponentId`), and evaluates `twoWatchEligible = callerWatchReady && member.role != 'guest' && memberWatchReady` using `watch_readiness` (never returning device metadata).
  - Orders competitions by `coalesce(max(game.created_at), competition.created_at) DESC, competition.id`.
  - Orders opponents within each competition: available members first (prioritizing non-last-opponent or alphabetical), busy (`inActiveGame == true`) members clearly flagged.
- `POST /api/competitions/:id/games`:
  - Extend `NewCompetitionGame` DTO with `@IsOptional() @IsUUID("4") actionId?: string;` and accept `@Query() query: GameMutationView` (`?view=scoreboard`).
  - Inside the existing transaction protected by sorted per-player advisory locks `(81724004, hashtext(playerId))` followed by competition lock `(81724003, hashtext(competitionId))`:
    - If `actionId` is provided, first query `competition_games` by `(competition_id, creation_action_id)`.
    - If found: verify `creator_id === viewer.playerId` and matching `(first_player_id, second_player_id, target, scoring_mode)` (order-insensitive on players if needed, exact on creator/target/mode). Return the existing game if matching, or throw `409 GAME_CREATION_ACTION_CONFLICT` if mismatched.
    - If not found: insert with `creation_action_id = actionId` and proceed with normal game creation, invitation creation, `NOTIFY`, and revision bump.
  - When `?view=scoreboard` is passed, return `this.competitions.scoreboard(viewer, id, created.id)` in 1 HTTP round trip.

### 2. Shared Watch Protocol v5 (`apps/apple/Sources/UchivaCore`, `apps/android/shared`)

Bump `scoringProtocolVersion` / `scoringVersion` from `4` to `5` (v4 watches continue working identically):

- **Compact `WatchCompetitionSetup` payload** (returned on a new `.watchSetup` operation and/or embedded as optional `openCompetitions: [WatchCompetitionSetup]?` in `.offers`):

  ```json
  {
    "competitionId": "uuid",
    "competitionName": "Saturday Ping-Pong",
    "defaultTarget": 11,
    "lastOpponentId": "uuid-or-null",
    "opponents": [
      {
        "id": "uuid",
        "name": "Liam",
        "role": "player",
        "wins": 2,
        "inActiveGame": false,
        "twoWatchEligible": true
      }
    ]
  }
  ```
- **New `createGame` watch operation** (request from Watch → Phone Bridge):

  ```json
  {
    "operation": "createGame",
    "account": { "scope": "...", "playerId": "..." },
    "createGame": {
      "actionId": "uuid",
      "competitionId": "uuid",
      "opponentId": "uuid",
      "target": 11,
      "scoringMode": "two-watch"
    }
  }
  ```
- **Phone Bridge handling (`PhoneWatchBridge.swift` & `WatchScoreboardBridge.kt`):**
  - Verifies signed-in `account` matches request; submits `POST /api/competitions/:competitionId/games?view=scoreboard` with `{ firstPlayerId: account.playerId, secondPlayerId: opponentId, target, scoringMode, actionId }`.
  - On success: remembers the created game (`rememberCreated` / `publish`), subscribes to competition SSE, updates Live Activity policy (suppressed when watch-active), and replies with `status: .saved`, `actionId`, and the 0–0 `WatchSnapshot`.
  - On `409 PLAYER_ALREADY_IN_GAME` or `400/403`: returns `status: .rejected` with the server's human-readable message so the watch refreshes setup availability and displays the reason clearly.

### 3. Watch UI Architecture & Selected Option (`apps/android/wear`, `apps/apple/Watch`)

**Selected Direction — Option 2: Party Roster & Live Hub** (`openspec/changes/start-watch-match-from-competition/mockups/option-2-competition-hub.html`):

- **Final Score:**
  - **Wear OS (Round Chord-Safe Layout):** Score hero (`Nazar wins`, `11 – 8`, competition subtitle) sits in the upper-middle band; primary **`Rematch Maya`** sits as a chord-safe pill (`<= 76%` width, `>= 10dp` bezel clearance) at the lower-middle equator; **`Next · 3 free`** is anchored in Wear Compose Material 3's concentric curved **`EdgeButton`** (`EdgeButtonSize.Small`, tonal navy `#203457` container) hugging the bottom bezel with zero clipped corners.
  - **Apple Watch (Rectangular):** Stacked Liquid Glass `Rematch Maya` (prominent cranberry) + `Next opponent (3 free)` (glass secondary).
- **Party Roster Deck (1-Tap Launch):**
  - Inline rules pill (`To 11` / `To 21` and `Auto 2-Watch` / `One scorer`) sits as the first scrollable item so tapping any free opponent launches the new `0–0` match immediately.
  - Each roster card shows avatar initials, name, `Guest` badge when applicable, win count (`4W`), `2W` watch-ready badge, or dimmed live status (`vs Sam · 6–4`) for busy players.
  - **Wear OS Round List Rule:** Rendered inside `TransformingLazyColumn` / `ScalingLazyColumn` with circular-chord scaling (`SurfaceTransformation` / scaling params), curved right-edge `ScrollIndicator`, and `>= 20%` screen-height top/bottom `contentPadding` (`~46dp`) so the top rules pill and last roster card scroll cleanly to the widest equator and smoothly scale inward near the circular arcs without clipping.
- **Idle / Competition Hub Home:**
  - **Wear OS:** Centered unboxed equatorial competition hero (`OPEN COMPETITION · 3 free`, title, avatar stack, night leader) paired with a concentric curved cranberry **`EdgeButton("Pick opponent")`** at the bottom rim—avoiding rectangular card corners colliding with the round bezel.
  - **Apple Watch:** Rounded navy Competition Hub card with Liquid Glass `Pick opponent` CTA and secondary open competitions below.
- **Persistent Wear OS Round Geometry Standard:** Documented in [DESIGN.md](../../../DESIGN.md) and [apps/android/AGENTS.md](../../../apps/android/AGENTS.md) so all future Wear OS screens enforce chord-safe mid-band pills, concentric bottom `EdgeButton`s, and chord-scaled scrollable lists.

## Data Ownership & Failure Handling

- NestJS and PostgreSQL own competition membership, win counts, active-game conflict enforcement, `firstServeStrategy`, and game creation.
- Watches persist a pending `createGame` action (`actionId`, payload) while in flight so a transient Bluetooth timeout retries the exact same `actionId` safely (never creating two games).
- If the wearer is already in an active game, the watch surfaces `Resume game` first and only starts a new match once no active game blocks them.

## Target Mapping

- `apps/backend/src/infrastructure/database/migrations/0010-game-creation-action-id.ts`
- `apps/backend/src/competitions/`: `http/competition.dto.ts`, `http/competitions.controller.ts`, `competitions.service.ts`, `persistence/competitions.dao.ts`
- `apps/apple/`: `Sources/UchivaCore/WatchProtocol.swift`, `iPhone/Competitions/CompetitionClient.swift`, `iPhone/Watch/PhoneWatchBridge.swift`, `Watch/WatchStore.swift`, `Watch/UchivaWatchApp.swift`, `Watch/WatchGameView.swift`, `Watch/WatchMatchSetupView.swift`
- `apps/android/`: `shared/.../WatchScoreboardProtocol.kt`, `mobile/.../WatchScoreboardApiClient.kt`, `mobile/.../WatchScoreboardBridge.kt`, `wear/.../WatchScoreboardState.kt`, `wear/.../WatchScoreboard.kt`
