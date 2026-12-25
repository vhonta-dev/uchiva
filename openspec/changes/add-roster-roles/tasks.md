# Tasks

## 1. Backend Persistence & Migration (`apps/backend`)

- [x] 1.1 Create PostgreSQL migration `apps/backend/src/infrastructure/database/migrations/0006-roster-roles.ts` adding `member_id`, `role`, nullable `player_id`, and `guest_name` to `competition_roster`, updating composite foreign keys on `competition_games`, dropping the redundant `first_server_id REFERENCES players(id)` FK, adding the unique guest-name partial index, and enforcing competitor/operator role integrity in triggers; verify migration applies cleanly on an isolated PostgreSQL container via `npm run migrate -w @uchiva/backend` and existing data preserves `role = 'player'`.
- [x] 1.2 Update `CompetitionsDao`, `game-history.queries.ts`, `active-games.queries.ts`, `scoring-mode.queries.ts`, and `AccountDeletionDao` to read/write `competition_roster` roles and resolve guest display names via `COALESCE(p.display_name, r.guest_name)`; verify backend TypeScript build passes with `npm run build -w @uchiva/backend`.

## 2. Backend API, Authorization & Notifications (`apps/backend`)

- [x] 2.1 Extend `NewCompetition` DTO, `CompetitionsController`, and `CompetitionsService` to support `operatorIds` and `guests` on `POST /api/competitions`, add `POST /api/competitions/:id/operators/join`, `DELETE /api/competitions/:id/operators/me`, and `POST /api/competitions/:id/guests`, and include `role` on all roster responses; verify legacy `playerIds`-only creation still works.
- [x] 2.2 Update game creation, watch readiness, scoring-mode change, scoring takeover (capturing actual `previous_creator_id`), abandonment, shared dismissal, rematch, switch-hands push fan-out, invitations (`inviteGamePlayers`), `active-games`, and `scoreboard` endpoints for `operator` and `guest` roles; verify `StatsDao` excludes guests from cross-competition head-to-head opponents while preserving rally history and `game_metrics`.
- [ ] 2.3 Add PostgreSQL integration tests in `deploy/database.test.js` covering competition creation with roles/guests, operator join/leave (including live-game leave rejection), organizer add-guest validation, operator game creation/scoring/correction/takeover/rematch/abandon/finish, guest scoring-mode restriction, invitation filtering, switch-hands & takeover push fan-out, Stats exclusion, and account-deletion handoff (excluding guests, allowing operators); verify full suite passes with `npm test` and `npm run check`.

## 3. Web Dashboard (`apps/web`)

- [x] 3.1 Update `apps/web/src/entities/competition` models, query/mutation clients, and `useScoreboardNavigation` for roster roles (`player`, `operator`, `guest`), operator join/leave, adding guests, and operator rematch/dismissal following; verify types with `npm run check -w @uchiva/web`.
- [x] 3.2 Update `CreateCompetitionForm` (`competitions-page.tsx`) with organizer role choice (`Player` / `Operator`), registered member role assignment, guest name composer with chips, and competitor-only matchup suggestions; verify desktop and mobile widths in browser.
- [x] 3.3 Update `CompetitionDetail` (`detail.tsx`) with the `Join as operator` banner for non-roster viewers, `Leave` action for idle operators, `+ Add guest` form for organizers, separated/badged Competitors (with `Guest` pills & wins) and Operators roster sections, and role-aware `AddGameForm` (operator dual-player picker, guest `One scorer` lock); verify live SSE updates across two browser sessions.
- [x] 3.4 Implement the web Operator Scorecard in `scoreboard.tsx` (operator role indicator, `Guest` badge & distinct fallback avatar, local `Swap sides` control, hiding two-watch controls when operator or guest is involved, and operator `Take over scoring`); verify with `npm run check -w @uchiva/web` and `npm run build -w @uchiva/web`.

## 4. Android Phone & Shared Watch Protocol (`apps/android/shared`, `apps/android/mobile`)

- [ ] 4.1 Update `apps/android/shared` (`WatchScoreboardProtocol.kt`, `WatchSnapshot`, `WatchActiveGame`) to protocol v3 with `viewerRole`, `isGuest`, and operator active-game fields; verify shared JVM tests pass via `(cd apps/android && ./gradlew :shared:test)`.
- [x] 4.2 Update `apps/android/mobile` data models, `CompetitionApiClient`, `CompetitionRepository`, `CompetitionScreenState`, and `WatchScoreboardBridge` for roster roles, operator join/leave, adding guests, protocol v3 operator snapshot gating, and operator rematch/dismissal navigation.
- [ ] 4.3 Update Android Material 3 UI (`CompetitionScreens.kt`, `CompetitionScoreboard.kt`) for role-aware competition creation sheet, open-competition `Join as operator` / `Add guest` controls, Competitors/Operators roster display, role-aware `CompetitionGameForm`, and the Operator Scorecard (role badge, `Guest` badge, local `Swap sides` chip, overflow cleanup); verify with `(cd apps/android && ./gradlew :mobile:assembleDebug :mobile:lintDebug)`.

## 5. Wear OS Companion (`apps/android/wear`)

- [ ] 5.1 Update `ScoringGesture.kt`, `ScoringSurface.kt`, `WatchScoreboardState.kt`, and `WatchScoreboard.kt` for protocol v3 operator mode: `OPERATING` offer cards (`Player A vs Player B`), split-court direct left/right tap scoring with 10% center deadzone and distinct 1-pulse / 2-pulse haptics, horizontal-swipe ignore, hold-to-undo, local `Swap sides` on management page, and neutral operator finish screen; add unit tests for operator tap classification and local side swap, then verify with `(cd apps/android && ./gradlew :wear:testDebugUnitTest :wear:assembleDebug :wear:lintDebug)`.

## 6. iPhone & Apple Watch (`apps/apple`)

- [x] 6.1 Update `apps/apple/Sources/UchivaCore` (`WatchProtocol.swift`, `WatchGesture.swift`, `WatchOutbox.swift`) to protocol v3 with `viewerRole`, `isGuest`, operator active-game fields, and operator card-tap gesture classification; add unit tests in `apps/apple/Tests/UchivaCoreTests` and verify with `swift test --package-path apps/apple`.
- [x] 6.2 Update `apps/apple/iPhone` (`Competition.swift`, `CompetitionClient.swift`, `CompetitionStore.swift`, `CompetitionViews.swift`, `GameScoreboard.swift`, `LiveActivityManager.swift`, `PhoneWatchBridge.swift`) with role-aware SwiftUI create/detail/game-setup sheets, `Join as operator` and `Add guest` controls, Operator Scorecard with Liquid Glass `Swap sides` pill and `Guest` badges, Live Activity operator order, and protocol v3 watch gating; verify with `xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme Uchiva -destination 'generic/platform=iOS Simulator' build` and iPhone XCTest.
- [x] 6.3 Update `apps/apple/Watch` (`WatchStore.swift`, `WatchGameView.swift`) for operator mode: `OPERATING` offer cards, stacked-card direct top/bottom tap scoring with distinct `.directionUp` / `.directionDown` haptics, horizontal-swipe ignore, hold-to-undo, local `Swap players` on vertical page 2, and neutral operator finish screen; verify with `xcodebuild -project apps/apple/Uchiva.xcodeproj -scheme UchivaWatch -destination 'generic/platform=watchOS Simulator' build` and `bash apps/apple/check.sh`.

## 7. End-to-End Verification

- [ ] 7.1 Run an end-to-end cross-app walkthrough against a local/staging backend verifying: (a) creating a competition as operator with registered + guest competitors, (b) a second registered viewer joining as operator and taking over scoring mid-match, (c) scoring and swapping sides on Web, Android Phone + Wear OS, and iPhone + Apple Watch while verifying switch-hands push alerts reach only registered playing participants and invitations skip guests, and (d) completing a rematch, shared Finish dismissal, and verifying Stats excludes guests while rally history renders on every client.
- [ ] 7.2 Review `apps/web/about.html` and `/about` showcase copy/screenshots for any wording affected by roster roles, and run `npm run check` and `npm test` from the repository root to confirm green checks across the workspace.
