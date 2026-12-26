# Proposal

## Why

At a multi-player table tennis gathering or party (4–8 players sharing one open competition), players frequently rotate opponents after every game. Today, paired Wear OS and Apple Watch apps only support **Rematch** (against the exact same opponent) or **Resume** (opening a game created elsewhere). Switching from Opponent A to Opponent B forces a player to walk away from the table, unlock their phone, navigate to the competition, pick the new opponent, and start the game before returning to their watch.

Because the competition, roster (registered players, operators, and guests), `firstServeStrategy`, and watch-readiness signals already exist on the backend, watches can start a new match against any available roster member in as few as two taps without touching the phone.

## What Changes

- **Backend Watch Setup & Idempotent Game Creation (`apps/backend`):**
  - Add a compact authenticated read route `GET /api/competitions/watch-setup` returning the signed-in player's open competitions (where they are a roster `player` or `operator`, ordered by most recent game activity / creation), including each roster member's `id`, `displayName`, `role`, competition `wins`, `inActiveGame` status, and privacy-preserving `twoWatchEligible` flag (boolean derived from existing pair watch readiness without exposing device details), plus `defaultTarget` and `lastOpponentId`.
  - Extend `POST /api/competitions/:id/games` with:
    - Optional `actionId` (UUIDv4) persisted via a lightweight additive PostgreSQL migration (`creation_action_id` on `competition_games` with unique partial index `(competition_id, creation_action_id)`) so a lost watch-to-phone reply retries idempotently without creating duplicate games.
    - Optional `?view=scoreboard` query parameter returning the authoritative 0–0 `WatchSnapshot` in **1 HTTP round trip**.
- **Watch Protocol v5 & Phone Bridges (`apps/apple`, `apps/android`):**
  - Extend the shared watch protocol (`WatchProtocol.swift` / `WatchScoreboardProtocol.kt`, protocol version `5`, backwards-compatible with v4 watches):
    - Include compact `openCompetitions` summaries in watch offers/setup reads.
    - Add a `createGame` watch request (`competitionId`, `opponentId`, `target`: `11 | 21`, `scoringMode`: `single | two-watch`, `actionId`) that submits `POST /api/competitions/:id/games?view=scoreboard` through the paired phone, subscribes to live competition updates, remembers the created game, and returns the ready 0–0 `WatchSnapshot` directly.
- **Wear OS & Apple Watch Opponent Switching UX (`apps/android/wear`, `apps/apple/Watch`):**
  - **Final Score screen:** Offer **Next opponent** alongside **Rematch** (for open competitions with 3+ roster members), opening the current competition's roster immediately.
  - **Idle / Offers home screen:** When the wearer has no active game but belongs to one or more open competitions, replace the dead-end `"Start a match on phone or Web"` CTA with a direct **New match / Pick opponent** path (jumping directly to the roster when 1 open competition exists, or offering a compact competition picker when multiple are open).
  - **Opponent picker & quick setup:** Display roster members with competition win counts, `Guest` badges, `Playing` busy indicators (for players already in another active game), smart defaults (`target` from previous game or `11`, `two-watch` preselected when `twoWatchEligible`, `single` otherwise), and one-tap toggles for `11 / 21` and `Two watches / One scorer`.
  - **Three interactive HTML mockup options** (`mockups/option-1-quick-flow.html`, `mockups/option-2-competition-hub.html`, `mockups/option-3-radial-carousel.html`) are provided for design selection before native UI implementation.

### Out of Scope

- Creating brand-new competitions or adding/removing roster guests from the watch (remains on phone and web).
- Starting `courtside` games or operator-for-two-others pairings from the watch (can follow later if needed; initial scope starts a game between the wearer and a chosen roster opponent).
- Automatically abandoning an in-progress game to switch opponents without explicit user confirmation (existing one-live-game-per-player rule remains enforced).

## Affected Surfaces

- **Backend (`apps/backend`):** `competitions.controller.ts`, `competition.dto.ts`, `competitions.service.ts`, `competitions.dao.ts`, new migration `0010-game-creation-action-id.ts`, and backend integration tests.
- **iPhone & Apple Watch (`apps/apple`):** `Sources/UchivaCore/WatchProtocol.swift`, `iPhone/Competitions/CompetitionClient.swift`, `iPhone/Watch/PhoneWatchBridge.swift`, `Watch/WatchStore.swift`, `Watch/UchivaWatchApp.swift`, `Watch/WatchGameView.swift`, and new opponent-picker view.
- **Android Phone & Wear OS (`apps/android`):** `shared/.../WatchScoreboardProtocol.kt`, `mobile/.../WatchScoreboardApiClient.kt`, `mobile/.../WatchScoreboardBridge.kt`, `wear/.../WatchScoreboardState.kt`, `wear/.../WatchScoreboard.kt`.
- **Web (`apps/web`):** No functional change required (new watch-created games appear automatically via existing SSE/list updates).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `watch-game-scoreboard`: Allow roster members on Wear OS and Apple Watch to browse open competitions, pick an available roster opponent, configure target and eligible scoring mode, and start a new match directly from the watch.
- `competitions`: Support idempotent game creation (`actionId`), compact `?view=scoreboard` game-creation responses, and compact watch competition-roster discovery (`GET /api/competitions/watch-setup`).

## Impact

- Cuts opponent switching at multi-player parties from pulling out and unlocking a phone down to **2–3 taps on the wrist**.
- Automatically notifies and surfaces the new match on the chosen opponent's watch through existing active-game discovery and live hints.
- Preserves server authority over roster eligibility, one-live-game-per-player invariants, `firstServeStrategy`, and watch-readiness privacy.
