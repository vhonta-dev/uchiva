# Tasks

## 1. Design Selection

- [x] 1.1 Lock in Option 2 (**Party Roster & Live Hub**) with Wear OS round chord-safe `EdgeButton` + chord-scaled list geometry (codified in `DESIGN.md` and `apps/android/AGENTS.md`).

## 2. Backend Migration & Watch Setup API (`apps/backend`)

- [x] 2.1 Add migration `apps/backend/src/infrastructure/database/migrations/0010-game-creation-action-id.ts` adding nullable `creation_action_id uuid` and unique partial index `(competition_id, creation_action_id) WHERE creation_action_id IS NOT NULL` on `competition_games`.
- [x] 2.2 Implement `GET /api/competitions/watch-setup` in `competitions.controller.ts`, `competitions.service.ts`, and `competitions.dao.ts` returning open competitions for roster `player`/`operator` callers with per-opponent `role`, `wins`, `inActiveGame`, and privacy-preserving `twoWatchEligible`.
- [x] 2.3 Extend `POST /api/competitions/:id/games` (`NewCompetitionGame` DTO + service/DAO) with optional `actionId` idempotency (inside the existing advisory-locked transaction) and optional `?view=scoreboard` single-RTT projection.
- [x] 2.4 Add PostgreSQL integration tests in `deploy/watch-scoreboard-contracts.test.js` verifying `GET /api/competitions/watch-setup` authorization/sorting/availability, `actionId` retry idempotency, conflicting `actionId` `409`, busy-opponent `409`, and `?view=scoreboard` responses.

## 3. Apple Watch & iPhone (`apps/apple`)

- [x] 3.1 Bump `WatchRequest.scoringProtocolVersion` to `5` and add `WatchCompetitionSetup`, `WatchOpponentOption`, and `createGame` request/reply types in `apps/apple/Sources/UchivaCore/WatchProtocol.swift`.
- [x] 3.2 Add `watchSetup()` and `createGameScoreboard(...)` to `apps/apple/iPhone/Competitions/CompetitionClient.swift` and wire `.watchSetup` / `.createGame` (plus optional `openCompetitions` in `.offers`) in `PhoneWatchBridge.swift`.
- [x] 3.3 Implement watch opponent switching & match creation state (including idempotent `actionId` retry on lost reply) in `apps/apple/Watch/WatchStore.swift` and build the chosen UI across `UchivaWatchApp.swift`, `WatchGameView.swift` (Final Score **Next opponent**), and `WatchMatchSetupView.swift`.
- [x] 3.4 Add unit tests in `apps/apple/Tests/UchivaCoreTests/WatchTests.swift` and `apps/apple/iPhoneTests/PhoneWatchBridgeTests.swift`, then run `swift test --package-path apps/apple` and `bash apps/apple/check.sh`.

## 4. Wear OS & Android Phone (`apps/android`)

- [x] 4.1 Bump `WatchScoreboardProtocol.scoringVersion` to `5` and add `WatchCompetitionSetup`, `WatchOpponentOption`, and `create_game` payloads in `apps/android/shared/src/main/kotlin/dev/vhonta/uchiva/shared/scoreboard/WatchScoreboardProtocol.kt`.
- [x] 4.2 Add `watchSetup()` and `createGameScoreboard(...)` in `WatchScoreboardApiClient.kt` and handle `watch_setup` / `create_game` (plus `openCompetitions` in `offers`) in `WatchScoreboardBridge.kt`.
- [x] 4.3 Implement opponent switching & idempotent `createGame` handling in `WatchScoreboardState.kt` and build the chosen Wear OS Compose UI in `WatchScoreboard.kt` (Final Score **Next** concentric `EdgeButton`, idle **Pick opponent** `EdgeButton`, and chord-scaled Party Roster Deck).
- [x] 4.4 Add unit tests in `apps/android/shared/src/test/kotlin/dev/vhonta/uchiva/shared/scoreboard/WatchScoreboardProtocolTest.kt`, then run `(cd apps/android && ./gradlew :mobile:testDebugUnitTest :wear:testDebugUnitTest :mobile:assembleDebug :wear:assembleDebug :mobile:lintDebug :wear:lintDebug)`.

## 5. End-to-End Party Rotation Verification & Showcase Review

- [x] 5.1 Run `npm test` with Docker running to execute all 37 PostgreSQL integration tests including `deploy/watch-scoreboard-contracts.test.js`, `deploy/postgres-foundation.test.js`, and `deploy/entitlements.test.js`.
- [x] 5.2 Visually verify and capture real Wear OS (`Uchiva_Wear_API_34`) and Apple Watch (`Apple Watch Series 12 46mm`) emulator/simulator screenshots for the Competition Hub, Final Score (`Rematch` + `Next` / `Next opponent`), and Party Roster Deck, and verify end-to-end API/bridge contracts across backend, Swift, and Kotlin tests.
- [x] 5.3 Review `apps/web/about.html` and `apps/web/src/pages/about/assets` and update the watch showcase copy to reflect opponent switching from open competitions.
