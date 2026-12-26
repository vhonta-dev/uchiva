# Proposal

## Why

With `operator` and `guest` roster roles live, two practical gaps remain in casual friend-group sessions:

1. **Operators cannot play:** Today `operator` and `player` roles are mutually exclusive, so a host who joins or creates a competition as an `operator` (to start and score games for guests or other friends) is blocked from playing games themselves, omitted from competition standings, and unable to use `two-watch` scoring against registered friends.
2. **Concurrent play + courtside scoring collides with the operator's watch and phone:** In a multi-table or group session, a playing operator often plays Table 1 themselves (scoring on their Apple Watch or Wear OS watch) while handing their signed-in phone or tablet (Android tablet or iPad) to a guest to score Table 2 for other players. Today, starting Table 2 in `single` mode pushes Table 2 into the operator's watch offers and overwrites their iPhone Live Activity, the phone/tablet has no full-screen landscape courtside scoreboard or accidental-exit lock, and the Apple app is locked to iPhone-only (`TARGETED_DEVICE_FAMILY = 1`).

## What Changes

- **Playing Operators across Backend, Web, and Native Apps (`apps/backend`, `apps/web`, `apps/android`, `apps/apple`):**
  - Every `operator` on a competition roster is also an eligible competitor: operators count toward the minimum two-competitor requirement on competition creation, appear in standings with their competition win total (alongside an `Operator` badge), and can be selected as a competitor by themselves or any other roster member.
  - When an `operator` plays their own game against another registered user (`player` or `operator`), watch readiness and `two-watch` scoring work just like any registered player match.
  - Registered `player`s already on an open competition roster can promote themselves to `operator` via `POST /api/competitions/:id/operators/join`; stepping down via `DELETE /api/competitions/:id/operators/me` demotes an operator who has played games in the competition back to `player` (preserving game history, wins, and any active game they are playing themselves) instead of failing on foreign keys, while still blocking departure if they are actively operating an in-progress game for two other competitors.
  - Game invitations (`inviteGamePlayers`), switch-hands Web Push alerts (`registeredCompetitors`), and head-to-head `Stats` include registered `operator` competitors alongside `player` competitors (while still excluding `guest` competitors).
- **New `courtside` Game Counting Mode (`apps/backend`, `apps/web`, `apps/android`, `apps/apple`):**
  - Introduce a third game `scoring_mode` value — `courtside` (**Courtside device**) — alongside `single` (**One scorer**) and `two-watch` (**Each player scores their own points**) via PostgreSQL migration `0007-playing-operators-and-courtside-mode.ts`.
  - `courtside` games are single-authority games scored on a phone, tablet, or web screen by `creator_id` (and eligible for scoring takeover from another phone/tablet/web device or live mode switching to/from `single` or eligible `two-watch`).
  - **Watch & Live Activity isolation:** `GET /api/competitions/active-games` excludes `courtside` games so the operator's paired watch stays dedicated to their own match. Phone watch bridges (`WatchScoreboardBridge` / `PhoneWatchBridge`) never push watch hints or remember `courtside` games as active watch games, and continue relaying watch traffic for the operator's own game in the background even while the phone displays a `courtside` game for another pair. iPhone `LiveActivityManager` never starts or overwrites a Live Activity for a `courtside` game, preserving the Live Activity for the operator's own match.
  - **Smart game-setup defaults:** When an operator starts a game for two other competitors while already playing an in-progress game of their own, game setup preselects **Courtside device** (`courtside`); otherwise `single` (or `two-watch` when eligible and both watches are ready) remains the default, with **Courtside device** selectable on any open-competition game.
  - **Watch protocol v4:** Bump watch scoring protocol from `v3` to `v4`. Watches on protocol `< 4` attempting to open a `courtside` game directly receive a clear rejection message (`"This game is scored on a courtside device."`) without crashing enum decoders; protocol `v4` watches render `courtside` games read-only (`canScore: false`) with a clear courtside status notice.
- **Courtside Scoreboard Layout, Optional Courtside Lock, and Native iPad / Android Tablet Support (`apps/web`, `apps/android/mobile`, `apps/apple/iPhone`):**
  - **Full-bleed split-court Courtside UI:** When viewing an in-progress `courtside` game as the scorer on web, Android phone/tablet, or iPhone/iPad, present a dedicated side-by-side split-court scoreboard (adapting cleanly to landscape tablets, landscape phones, and portrait screens) with oversized tabular score numerals, full-panel `+1` tap halves, serving highlights, `Guest` badges, high-contrast `Switch hands` callouts, local `⇄ Swap sides`, one-tap `Undo` / `Redo`, and screen wake lock while active.
  - **Optional Courtside Lock (client-local):** Offer a **Lock screen** toggle on the Courtside scoreboard so the operator can hand their signed-in phone or tablet to a guest. While locked, navigation chrome, back gestures, settings, and competition switching are suppressed while `+1`, `Swap sides`, `Undo`, `Redo`, and post-game `Rematch` / `Finish` stay usable; exiting requires an intentional 2-second **Hold to unlock** gesture.
  - **Native iPad & Android tablet layouts:** Enable universal iPhone + iPad support (`TARGETED_DEVICE_FAMILY = "1,2"`, all iPad orientations, and landscape iPhone support for Courtside mode) in `apps/apple/Uchiva.xcodeproj`, and add adaptive/landscape tablet layouts across `apps/apple/iPhone`, `apps/android/mobile`, and `apps/web`.

### Out of Scope

- Unauthenticated guest-device scoring via shareable links or QR codes (guests score on the operator's signed-in phone, tablet, or web browser).
- Allowing a guest inside Courtside Lock to browse the competition roster and start arbitrary pairings beyond rematching the current match (unlocking returns full competition access to the operator).
- Recapturing public `/about` showcase screenshots (`apps/web/src/pages/about/assets/`) — deferred until implementation is verified across web, phone, tablet, and watch targets.

## Affected Surfaces & Architecture Changes

| Surface                     | Path                                                                                                               | Summary of Changes                                                                                                                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PostgreSQL & Migrations** | `apps/backend/src/infrastructure/database/migrations/`                                                             | New migration `0007-playing-operators-and-courtside-mode.ts` expanding `scoring_mode` / `game_scoring_mode_actions.mode` CHECK constraints to include `'courtside'` and updating `prevent_pending_game_creation` / `enforce_game_scoring_roles` triggers so `operator` is a valid competitor and `two-watch` allows playing operators.   |
| **Backend API**             | `apps/backend/src/competitions/`                                                                                   | Add `'courtside'` to `scoringModes`; allow operators as competitors in creation, game setup, `two-watch`, invitations, and switch-hands push; allow `player` → `operator` promotion and safe `operator` → `player` demotion; exclude `courtside` from `active-games` and return read-only watch `scoreboard` snapshots for `courtside`.  |
| **Web Dashboard**           | `apps/web/src/entities/competition/`, `apps/web/src/pages/competitions/`                                           | Include operators in competitor counts, standings wins, and game pickers; add `Enable operator` / `Leave operator` controls; add **Courtside device** mode in game setup and mode switch; build full-viewport split-court Courtside view with Wake Lock and 2s Hold-to-unlock Courtside Lock.                                            |
| **Android Phone & Tablet**  | `apps/android/mobile/`, `apps/android/shared/`                                                                     | Add `ScoringMode.Courtside` and protocol `v4`; show operators in standings and pickers; skip watch hint publishing for `courtside`; add landscape/tablet adaptive layouts, full-bleed Courtside scoreboard, `FLAG_KEEP_SCREEN_ON`, and `BackHandler`-guarded Courtside Lock.                                                             |
| **Wear OS**                 | `apps/android/wear/`, `apps/android/shared/`                                                                       | Protocol `v4` decoding for `ScoringMode.Courtside` (read-only courtside status if opened directly); confirm operator's own game remains discoverable and scorable while another `courtside` game runs concurrently.                                                                                                                      |
| **iPhone & iPad**           | `apps/apple/Uchiva.xcodeproj`, `apps/apple/Configuration/`, `apps/apple/iPhone/`, `apps/apple/Sources/UchivaCore/` | Enable native iPad (`TARGETED_DEVICE_FAMILY = "1,2"`) and landscape orientations; add `ScoringMode.courtside` and protocol `v4`; keep `PhoneWatchBridge` hints and `LiveActivityManager` isolated from `courtside` games; add iPad/landscape Courtside split-court view with `isIdleTimerDisabled` and 2s Hold-to-unlock Courtside Lock. |
| **Apple Watch**             | `apps/apple/Watch/`, `apps/apple/Sources/UchivaCore/`                                                              | Protocol `v4` decoding for `ScoringMode.courtside` (read-only courtside status if opened directly); confirm operator's own match stays clean on watch while another match runs courtside.                                                                                                                                                |

## Lightweight Visual Mockups

### 1. Competition Roster & Start Game (Playing Operator with Concurrent Live Match)

```text
ROSTER                                              [ + Add guest ]
┌─────────────────────────────────────────────────────────────────┐
│ (A)  Alice · Organizer  [Operator]  [● Playing]         3 wins  │
│ (B)  Bob                                                2 wins  │
│ (C)  Charlie            [Guest]                         1 win   │
│ (D)  Dave               [Guest]                         0 wins  │
└─────────────────────────────────────────────────────────────────┘

Start a game (Alice is already playing Alice vs Bob on her watch)
┌─────────────────────────────────────────────────────────────────┐
│ Start a game                                                 ✕  │
│ Player A: [ Charlie (Guest)     ▾ ]                             │
│ Player B: [ Dave (Guest)        ▾ ]                             │
│ Play to:  [ ● 11 pts ] [ 21 pts ]                               │
│                                                                 │
│ Scoring mode:                                                   │
│ ( ) One scorer — score on your watch, phone, or web             │
│ (●) Courtside device — big split screen on this device;         │
│     stays off your watch (preselected while you're in a game)   │
│                                                                 │
│ [                 Start courtside game                  ]       │
└─────────────────────────────────────────────────────────────────┘
```

### 2. Landscape Courtside Scoreboard (iPad / Android Tablet / Landscape Phone / Web)

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│  Friday Table Tennis · First to 11   [ ● Live 03:14 ]   [ 🔒 Lock screen ]  │
├──────────────────────────────────────┬──────────────────────────────────────┤
│                                      │                                      │
│         Charlie  [Guest]             │            Dave  [Guest]             │
│         ● Serves next (2 left)       │                                      │
│                                      │                                      │
│                 7                    │                  5                   │
│                                      │                                      │
│           ( +1 point )               │            ( +1 point )              │
│   ════════════════════════════════   │                                      │
├──────────────────────────────────────┴──────────────────────────────────────┤
│   [ ⇄ Swap sides ]      [ ↶ Undo: Charlie ]      [ ↷ Redo ]                 │
└─────────────────────────────────────────────────────────────────────────────┘

When Courtside Lock is ON (handed to a guest):
┌─────────────────────────────────────────────────────────────────────────────┐
│  Courtside · Locked    [ ● Live 03:14 ]     [ 🔒 Hold 2s to unlock (○○○) ]  │
├──────────────────────────────────────┬──────────────────────────────────────┤
│         Charlie  [Guest]             │            Dave  [Guest]             │
│                 7                    │                  5                   │
│           ( +1 point )               │            ( +1 point )              │
├──────────────────────────────────────┴──────────────────────────────────────┤
│   [ ⇄ Swap sides ]      [ ↶ Undo: Charlie ]      [ ↷ Redo ]                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `competitions`: Allow competition `operator`s to play games as full competitors (including standings wins, competition creation counts, two-watch eligibility in their own matches, and safe role promotion/demotion); add the `courtside` scoring mode with full-bleed landscape/tablet split-court scoring, screen wake lock, optional hold-to-unlock Courtside Lock, Live Activity isolation, and concurrent scoring alongside an operator's own active match.
- `watch-game-scoreboard`: Exclude `courtside` games from watch active-game discovery and phone watch hints so a playing operator's watch stays focused on their own match while a guest scores another match on the operator's phone or tablet; bump watch scoring protocol to `v4` with read-only courtside handling and backwards-compatible rejection on older watches.
- `game-invitations`: Include registered `operator` competitors (alongside `player` competitors) when generating game invitations for matches started by another player or operator, while still omitting `guest` competitors and the game creator.
- `switch-hands-alerts`: Include registered `operator` competitors (alongside `player` competitors) when fanning out switch-hands Web Push alerts for boundary points, while still skipping the scorer and `guest` competitors.
- `app-navigation`: Extend native Apple app navigation to run natively on iPad alongside iPhone, adapt Android tablet navigation/layouts for wider viewports, and suppress navigation chrome while Courtside Lock is active until intentionally unlocked.

## Impact

- **Database:** Additive migration `0007-playing-operators-and-courtside-mode.ts` must run under the migration role before rolling out the updated NestJS application. Existing `single` and `two-watch` games and existing `player`/`operator`/`guest` roster rows remain valid with zero data backfill required.
- **API & Wire Compatibility:** `scoringMode` gains `"courtside"` across `POST /api/competitions/:id/games`, `POST /api/competitions/:id/games/:gameId/scoring-mode`, competition detail responses, and watch scoreboard responses. Older watch apps (`protocol < 4`) never see `courtside` games in `active-games` and receive a clear message if opening one directly; all `single` and `two-watch` watch flows remain backwards-compatible.
- **Apple Packaging & CI:** Enabling `TARGETED_DEVICE_FAMILY = "1,2"` makes the existing `Uchiva` iOS app a universal iPhone + iPad build under the same App ID and provisioning profile; `apps/apple/check.sh` and App Store Connect screenshots/metadata should verify iPad compatibility cleanly.
