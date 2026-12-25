# Proposal

## Why

Uchiva currently assumes every person on a competition roster is an approved, registered user who plays their own matches and owns a phone or watch. In real table-tennis sessions, two common situations break down under that assumption:

1. **Non-watch players need a dedicated scorer (`operator`):** A registered viewer sitting courtside (or running a table) wants to join an open competition's roster, start games between two other players, and keep score on their phone, web browser, or watch without being one of the two playing competitors.
2. **Casual visitors without Uchiva accounts want to play (`guest`):** A non-registered friend at the table needs to be added to a competition roster by name so either a registered opponent or an operator can score their games, track competition wins, and review rally history without requiring Firebase sign-in or owner approval.

Because an operator is not one of the two playing competitors, the current "Me vs Opponent" scoreboard model (especially eyes-free tap-for-me / swipe-for-opponent watch gestures, fixed viewer-first layout, and player-only game creation/rematch guards) does not fit operator scoring.

## What Changes

- **Competition Roster Roles (`player`, `operator`, `guest`) & PostgreSQL Schema (`apps/backend`):**
  - Evolve `competition_roster` from `(competition_id, player_id)` to `(competition_id, member_id)` with `role IN ('player', 'operator', 'guest')`, nullable `player_id REFERENCES players(id)` (set for `player` and `operator`, `NULL` for `guest`), and nullable `guest_name` (set for `guest`). The `players` table remains exclusively registered accounts, preventing guests from leaking into authentication, sessions, directory, friendships, push subscriptions, or account deletion handoffs.
  - Drop the redundant `REFERENCES players(id)` foreign key on `competition_games.first_server_id` (retaining `CHECK (first_server_id IN (first_player_id, second_player_id))` and the composite roster foreign keys) and enforce via database constraints/triggers that game competitors have `role IN ('player', 'guest')` while `creator_id` is a registered user (`player` in the game or `operator` on the roster).
  - Extend `POST /api/competitions` (backwards-compatible with `playerIds`) with optional `operatorIds` and `guests: [{ name }]`, requiring at least two competitors (`player` + `guest`) and placing the organizer on the roster as either `player` (default) or `operator`.
  - Add open-competition roster mutation endpoints:
    - `POST /api/competitions/:id/operators/join` (any approved registered viewer not yet on the roster joins as `operator`) and `DELETE /api/competitions/:id/operators/me` (leave when not scoring a live game).
    - `POST /api/competitions/:id/guests` (competition organizer adds a guest by display name to an open competition).
  - Update game creation, rematch, takeover, abandonment, shared dismissal, active-game discovery, watch scoreboard snapshots, invitations, and push notifications:
    - Operators can start games for any two distinct competitors, rematch games they operated, undo/redo, finish (dismiss), and abandon games they score.
    - Games involving an operator or a guest are restricted to `single`-scorer mode (`two-watch` and watch-readiness checks are disabled/skipped).
    - In `single`-scorer live games, any registered playing participant or any roster `operator` can take over scoring; takeover push notifications target the actual previous scorer (`creator_id`).
    - When an operator records (or redoes) a switch-hands boundary point, switch-hands Web Push alerts go to every registered playing participant with alerts enabled (guests are skipped).
    - Game invitations are created only for registered playing participants other than `creator_id` (guests receive no invitations; when an operator starts a game between two registered players, both players receive invitations).
    - `GET /api/competitions/active-games` and `GET /api/competitions/:id/games/:gameId/scoreboard` include games operated by the caller with additive `role` / `viewerRole` (`player` | `operator`) and `isGuest` metadata, bumping watch scoring protocol to `v3`.
    - Cross-competition head-to-head `Stats` continue to scope strictly to registered player pairs (guests are excluded from the Stats opponent picker while retaining full competition win counts, rally timelines, and finished-game score progression charts on the scoreboard).
- **Web Dashboard (`apps/web`), Android Phone (`apps/android/mobile`), and iPhone (`apps/apple/iPhone`):**
  - **Competition Creation:** Allow the creator to pick their own role (`Player` default or `Operator`), assign other registered users as `Player` or `Operator`, and add/remove `Guest` entries by name before submitting. Matchup name suggestions include guests and unlock at 2+ competitors.
  - **Competition Detail & Roster:** Group or badge roster entries clearly (`Player` + wins, `Guest` badge + wins, `Operator` badge without win counts). Show a **Join as operator** action on open competitions for signed-in viewers not on the roster (and **Leave operator role** when idle), plus an **Add guest** action for the competition organizer.
  - **Game Setup:** For `operator` viewers, show a two-player picker (`Player A` and `Player B` from all competitors, fixed pair when only 2 competitors exist) and lock scoring mode to `Operator scoring`. For `player` viewers selecting a `guest` opponent, display the `Guest` badge and lock scoring mode to `One scorer`.
  - **Operator Scorecard:** Adapt the live scoreboard when an operator is scoring:
    - Prominent **`Operator · You are keeping score`** role indicator (and **`Operator: <Name>`** for spectators/players).
    - Local **`⇄ Swap sides`** control so the operator can flip left/right card order to match physical table ends without mutating server state.
    - Equal-weight whole-card tap / `+1` scoring panels with `Guest` badges and distinct guest fallback avatars, paired Undo/Redo bar, high-visibility `Switch hands` callout, and no `Enable two-watch scoring` action.
    - iPhone Live Activity cleanly renders `Player A vs Player B` in API/table order when the viewer is an operator.
- **Paired Watch Apps (`apps/android/wear` & `apps/apple/Watch`):**
  - **Offers Screen:** Surface active matches the wearer is operating with an `OPERATING` badge and `Player A vs Player B` title alongside their current score.
  - **Dedicated Operator Watch Scorecard (Protocol v3):** Because neither player is "me", replace blind `Tap = Me / Swipe = Opponent` with direct spatial half/card tapping while keeping accidental-input protection (1s lockout, palm/multi-touch rejection) and hold-to-undo:
    - **Wear OS (Round Split Court):** Tap **left half** = `+1` Left player (1 short pulse), tap **right half** = `+1` Right player (2 short pulses), **hold anywhere** = undo last rally, horizontal swipe ignored for scoring. Management page adds local **`Swap sides`** and omits two-watch options.
    - **Apple Watch (Stacked Cards):** Tap **top card** = `+1` Top player (`.directionUp` haptic), tap **bottom card** = `+1` Bottom player (`.directionDown` haptic), **hold anywhere** = undo last rally, horizontal swipe ignored for scoring. Management page adds local **`Swap players`** and omits two-watch options.
  - Older watch apps (`protocol < 3`) receive an explicit update message if attempting to open an operator match; player-mode games remain backwards-compatible.

### Out of Scope

- Cross-competition guest identity, guest avatars, or merging/claiming historical guest results into a newly registered Uchiva account (planned as a potential future enhancement).
- Allowing a `player` on the roster to act simultaneously as both competitor and operator in the same competition (roles are mutually exclusive per competition to keep standings and game setup unambiguous).
- Recapturing public `/about` showcase screenshots (`apps/web/src/pages/about/assets/`) — deferred until implementation is verified on all targets.

## Affected Surfaces & Architecture Changes

| Surface                     | Path                                                                     | Summary of Changes                                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PostgreSQL & Migrations** | `apps/backend/src/infrastructure/database/migrations/`                   | New migration `0006-roster-roles.ts` updating `competition_roster` (`member_id`, `role`, nullable `player_id`, `guest_name`), dropping redundant `first_server_id` FK to `players`, and adding role-integrity constraints/triggers.                      |
| **Backend API**             | `apps/backend/src/competitions/`, `apps/backend/src/account-deletion/`   | Roster roles in `CompetitionsController` / `CompetitionsService` / `CompetitionsDao`, new operator join/leave and add-guest routes, operator/guest game creation, takeover, rematch, push fan-out, and `active-games` / `scoreboard` protocol v3 fields. |
| **Web Dashboard**           | `apps/web/src/entities/competition/`, `apps/web/src/pages/competitions/` | Role-aware competition creation, open-competition Join as operator / Add guest controls, operator dual-player game setup, and Operator Scorecard with `Swap sides` and `Guest` badges.                                                                   |
| **Android Phone**           | `apps/android/mobile/`, `apps/android/shared/`                           | Updated Material 3 create/detail/start-game sheets, roster role & guest badges, Operator Scorecard with local `Swap sides`, and `WatchScoreboardBridge` protocol v3 support.                                                                             |
| **Wear OS**                 | `apps/android/wear/`, `apps/android/shared/`                             | `OPERATING` offer cards, split-court direct left/right tap scoring in operator mode, local `Swap sides` on management page, and hold-to-undo.                                                                                                            |
| **iPhone**                  | `apps/apple/iPhone/`, `apps/apple/Sources/UchivaCore/`                   | Updated SwiftUI create/detail/game-setup sheets, roster role & guest badges, Operator Scorecard with Liquid Glass `Swap sides` pill, Live Activity order handling, and `PhoneWatchBridge` protocol v3 support.                                           |
| **Apple Watch**             | `apps/apple/Watch/`, `apps/apple/Sources/UchivaCore/`                    | `OPERATING` offer cards, stacked-card direct top/bottom tap scoring in operator mode, local `Swap players` on vertical page 2, and hold-to-undo.                                                                                                         |

## Lightweight Visual Mockups

### 1. Create Competition (Web / Android Sheet / iPhone Sheet)

```text
┌─────────────────────────────────────────────────────────┐
│  New competition                                    ✕   │
├─────────────────────────────────────────────────────────┤
│  Competition name                                       │
│  [ Friday Table Tennis                              ]   │
│  ┌───────────────────────────────────────────────────┐  │
│  │ Spark: Alex vs Jordan (Guest) · Dec 25            │  │
│  └───────────────────────────────────────────────────┘  │
│                                                         │
│  Your role                                              │
│  ┌────────────────────────┬──────────────────────────┐  │
│  │  ( ) Player            │  (●) Operator            │  │
│  │      Play & score      │      Score for others    │  │
│  └────────────────────────┴──────────────────────────┘  │
│                                                         │
│  First serve:  [ Alternate ▾ ]                          │
│                                                         │
│  Registered members                                     │
│  ┌───────────────────────────────────────────────────┐  │
│  │ [✓] Alex           [ Player ▾ ]  (Friend)         │  │
│  │ [ ] Sam            [ Player ▾ ]                   │  │
│  │ [✓] Leo            [ Operator ▾ ]                 │  │
│  └───────────────────────────────────────────────────┘  │
│                                                         │
│  Guests (no Uchiva account needed)                      │
│  [ Guest display name…             ]  [ + Add guest ]   │
│  ┌─────────────────────┐  ┌──────────────────────────┐  │
│  │ ○ Jordan · Guest  × │  │ ○ Riley · Guest        × │  │
│  └─────────────────────┘  └──────────────────────────┘  │
│                                                         │
│  Summary: 3 competitors (1 player, 2 guests) · 2 ops    │
│  ┌───────────────────────────────────────────────────┐  │
│  │                 Create competition                │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

### 2. Competition Detail & Start Game (Web / Android / iPhone)

```text
┌─────────────────────────────────────────────────────────┐
│ ←  Friday Table Tennis                       [ ● Open ] │
├─────────────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────────────┐  │
│  │ Watching courtside? Help keep score for players.  │  │  ← shown only to signed-in
│  │                             [ Join as operator ]  │  │    viewers not on the roster
│  └───────────────────────────────────────────────────┘  │
│                                                         │
│  LIVE GAMES                                             │
│  ┌───────────────────────────────────────────────────┐  │
│  │ (A)(J)  Alex vs Jordan [Guest]            7 – 5   │  │
│  │         [● Live] · To 11 · Op: Maya          ›    │  │
│  └───────────────────────────────────────────────────┘  │
│                                                         │
│  ROSTER                               [ + Add guest ]   │  ← + Add guest for organizer
│  ┌───────────────────────────────────────────────────┐  │
│  │ (A)  Alex                                  2 wins │  │
│  │ (J)  Jordan  [Guest]                       1 win  │  │
│  │ (R)  Riley   [Guest]                       0 wins │  │
│  ├───────────────────────────────────────────────────┤  │
│  │ OPERATORS                                         │  │
│  │ (M)  Maya · Organizer  [Operator]         [Leave] │  │
│  │ (L)  Leo               [Operator]                 │  │
│  └───────────────────────────────────────────────────┘  │
│                                       [ + Start game ]  │
└─────────────────────────────────────────────────────────┘

  Start Game Sheet (Operator View)          Start Game Sheet (Player vs Guest)
┌─────────────────────────────────────┐   ┌─────────────────────────────────────┐
│ Start a game                     ✕  │   │ Start a game                     ✕  │
│ ┌─────────────────────────────────┐ │   │                                     │
│ │ ★ Operating · You keep score    │ │   │ You:      (A) Alex                  │
│ └─────────────────────────────────┘ │   │ Opponent: [ Jordan (Guest)     ▾ ]  │
│ Player A: [ Alex               ▾ ]  │   │                                     │
│ Player B: [ Jordan (Guest)     ▾ ]  │   │ Play to:  [ ● 11 pts ][ 21 pts ]    │
│ Play to:  [ ● 11 pts ][ 21 pts ]    │   │                                     │
│ Scoring:  Operator (single scorer)  │   │ Scoring:  One scorer                │
│           (Two-watch unavailable)   │   │           (Guest has no device)     │
│ [           Start game            ] │   │ [           Start game            ] │
└─────────────────────────────────────┘   └─────────────────────────────────────┘
```

### 3. Operator Scorecard (Web / Android Phone / iPhone)

```text
┌─────────────────────────────────────────────────────────┐
│ ←            [ ● Live · 04:48 ]                   ↻  ⋮  │  ← Overflow: Abandon game
├─────────────────────────────────────────────────────────┤     (no Two-watch toggle)
│                    Alex vs Jordan                       │
│            [ ★ Operator · Keeping score ]               │
│          Friday Table Tennis · First to 11              │
│                                                         │
│  ┌─────────────────────┐    ┌─────────────────────┐     │
│  │     (A)             │    │     (J)  dashed     │     │
│  │      Alex           │    │     Jordan          │     │
│  │  ● Serves next      │    │     [ Guest ]       │     │
│  │                     │    │                     │     │
│  │        7            │    │        5            │     │  ← Equal-weight whole-card
│  │                     │    │                     │     │    tap targets (Cranberry
│  │    ( +1 point )     │    │    ( +1 point )     │     │    left / Cobalt right)
│  └─────────────────────┘    └─────────────────────┘     │
│  ══════════ serving border                              │
│                                                         │
│               ( ⇄ Swap table sides )                    │  ← Local-only orientation
│                                                         │    flip to match table ends
│  ┌─────────────────────┐    ┌─────────────────────┐     │
│  │        Undo         │    │        Redo         │     │
│  │   Point for Alex    │    │        None         │     │
│  └─────────────────────┘    └─────────────────────┘     │
│                                                         │
│  ┌───────────────────────────────────────────────────┐  │
│  │                ⇄  Switch hands                    │  │  ← High-contrast cue for
│  └───────────────────────────────────────────────────┘  │    operator to call out
│                                                         │
│  ▸ Rally history                                        │
└─────────────────────────────────────────────────────────┘
```

### 4. Operator Watch Scorecards (Wear OS Round & Apple Watch Square)

```text
       Wear OS (Round — Split Court)              Apple Watch (Square — Stacked Cards)
              ╭───────────────╮                       ┌───────────────────────┐
          ╭───╯   19:04       ╰───╮                   │                 19:04 │
        ╭─╯ ╭─────╮   ╷   ╭─────╮ ╰─╮                 │ ┌───────────────────┐ │
       │  ┃ │Alex │   │   │Jord…│  ┃ │                │ │ Alex        ● ●   │ │
       │  ┃ │  7  │   │   │  5  │  ┃ │  ← Tap Left    │ │ SERVES         7  │ │ ← Tap Top
       │  ┃ │ ● ● │   │   │Guest│  ┃ │    = +1 Alex   │ │ ━━━━━━━━━━━────── │ │   = +1 Alex
        ╰─╮ ╰─────╯   ╵   ╰─────╯ ╭─╯     Tap Right   │ └───────────────────┘ │
          ╰───╮ [OP·Tap side] ╭───╯       = +1 Jordan │ ┌───────────────────┐ │
              ╰───────────────╯           Hold = Undo │ │ Jordan [Guest]    │ │
                                                      │ │ to 11          5  │ │ ← Tap Bottom
  Wear OS Page 2 (Swipe Up):                          │ │ ━━━━━━━────────── │ │   = +1 Jordan
  • [ ⇄ Swap sides ]  (local flip)                    │ └───────────────────┘ │   Hold = Undo
  • [ Undo: Point for Alex ]                          │   ( OP · Tap player ) │
  • [ Redo ]                                          └───────────────────────┘
  • [ Abandon game ] / [ Finish ] / [ Rematch ]
  • [ Games ]                                         Apple Watch Page 2 (Swipe Up):
                                                      • [ ⇄ Swap players ] (local flip)
  Watch Offers Card (Operator):                       • [ Undo / Redo / Abandon / Finish / Rematch ]
  ┌─────────────────────────┐
  │  ● OPERATING            │
  │  Alex vs Jordan         │
  │  Friday Table Tennis    │
  │         7 – 5           │
  │       [ Resume ]        │
  └─────────────────────────┘
```

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `competitions`: Support `player`, `operator`, and `guest` competition roster roles; allow viewers to join/leave open competitions as operators and organizers to add guests; allow operators to start, score, correct, take over, abandon, dismiss, and rematch games between any two competitors; restrict `two-watch` scoring away from operator/guest matches; adapt web and phone scoreboards for operator mode (role indicator, guest badges, local side swap); keep guests out of account-deletion ownership handoffs.
- `watch-game-scoreboard`: Discover and label operated live games on Wear OS and Apple Watch; introduce a dedicated operator watch scorecard with direct half/card tap scoring, local side/player swapping, and hold-to-undo under watch scoring protocol v3; support operator rematch/finish/abandon without misattributing a personal wearer win.
- `game-invitations`: Limit game invitations to registered playing participants (`role = 'player'`) other than the creator, omitting guests and inviting both registered players when an operator starts a match.
- `switch-hands-alerts`: Fan out switch-hands Web Push alerts to every registered playing participant with alerts enabled when an operator records or redoes a boundary point, and skip guests.
- `game-analytics`: Clarify that cross-competition head-to-head Stats remain scoped to registered player pairs and exclude competition-scoped guests, while preserving on-scoreboard rally history and score progression for finished guest games.

## Impact

- **Database:** Additive migration `0006-roster-roles.ts` must run under the migration role before rolling out the updated NestJS application. Existing competitions migrate cleanly with all existing roster members defaulted to `role = 'player'` and `member_id = player_id`.
- **API & Wire Compatibility:** Existing `POST /api/competitions` payloads with `playerIds` continue to work unchanged. Roster items gain an additive `role` field (`"player" | "operator" | "guest"`). Watch clients older than protocol v3 are gracefully rejected with an update prompt only when opening an operator game; player-mode games remain backwards-compatible.
- **Cross-Platform UX:** Unlocks realistic club/casual play where non-watch players can be umpired by a courtside operator and friends without accounts can join any competition roster immediately.
