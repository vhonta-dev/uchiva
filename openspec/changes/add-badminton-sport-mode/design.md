# Design

## Context

See [proposal.md](proposal.md) for product motivation and capability scope.

Today, Uchiva encodes Table Tennis assumptions across five layers:
1. PostgreSQL `CHECK` constraints on `competition_games` (`target IN (11, 21)`, `first_score >= target AND abs(first_score - second_score) >= 2`) and strictly 2-player columns (`first_player_id`, `second_player_id`).
2. Duplicated stateless rule helpers in TypeScript (`apps/backend/src/competitions/game-rules.ts`), Kotlin (`apps/android/shared/.../GameRules.kt`), and Swift (`apps/apple/Sources/UchivaCore/ScoringRules.swift`) that derive `nextServer` solely from `(firstServer, score0, score1, target)`.
3. A single hardcoded `switchHands: boolean` cue on API responses, watch snapshots, and Web Push payloads.
4. `game_commands`, `game_events`, and `game_metrics` keyed to individual `player_id` awards and `1v1` head-to-head pairs.
5. Watch layouts (`WatchScoreboard.kt`, `WatchGameView.swift`) and phone/web views designed for single-game `1v1` scores only.

This design lifts those boundaries into a pluggable multi-sport engine, normalized two-side participation (`1v1` and `2v2`), and hierarchical multi-period match projection—shipping **Badminton** across all platforms now while keeping **Tennis** and **Padel** drop-in extensions later.

## Goals / Non-Goals

**Goals:**
- Introduce a pure, deterministic `SportEngine` contract mirrored in TypeScript, Kotlin, and Swift and verified by one shared golden fixture file (`deploy/fixtures/sport-rules.json`).
- Support Badminton (`1v1` and `2v2`, Best of 1 and Best of 3, `21 (cap 30, midpoint 11)` and `15 (cap 21, midpoint 8)`, rally-winner serves, `R`/`L` service court, automatic game transitions, cross-game Undo/Redo, `change_ends` cues).
- Preserve 100% wire backwards compatibility for existing deployed phone and watch clients playing Table Tennis `1v1` during rolling upgrades.
- Lock in the approved visual design layouts (Option D `42°` diagonal-axis sport SVGs, Broadcast Scoreboard Ledger replacing `G1`/`G2` pills, zero-overlap Wear OS inset split court + bottom-pill watch cues, and interactive `/about` sport showcase switcher).
- Ensure future Tennis and Padel modes require zero database schema migrations and zero watch transport protocol changes.

**Non-Goals:**
- Implementing Tennis or Padel scoring engines or exposing disabled "Coming soon" Tennis/Padel UI entries in this change (only their architectural hooks and ready-made Option D SVGs are staged).
- Enabling `2v2` doubles for Table Tennis in this change (Table Tennis stays `1v1`, though powered by the same side model).
- Individual partner left/right court rotation tracking in Badminton `2v2` (we track serving side + `R`/`L` service box derived from the serving side's score, avoiding per-game starting-court setup friction).

---

## Decisions

### 1. Pluggable `SportEngine` & Unified `MatchState` Projection

**Decision:** Model every match across all sports as a pure reduction of `(sport, rulesConfig, firstServingSide, rallies: Array<0 | 1>) -> MatchState`, with an incremental `applyRally(state, side)` step for O(1) live updates and optimistic watch taps.

```
+-------------------------------------------------------------------------+
|                       Pluggable SportEngine Registry                    |
|   Mirrored in TS (backend/web), Kotlin (android/wear), Swift (apple)    |
|   Verified by one shared golden fixture suite in deploy/fixtures/       |
+-------------------------------------------------------------------------+
|  table-tennis       |  badminton           |  [future] tennis / padel   |
|  - teamSizes: [1]   |  - teamSizes: [1, 2] |  - teamSizes: [1,2] / [2]  |
|  - bestOf: [1]      |  - bestOf: [1, 3]    |  - bestOfSets: [1, 3]      |
|  - targets: 11, 21  |  - 21(30), 15(21)    |  - games(6+TB), 0/15/30/40 |
|  - 2/5 rotation     |  - rally-winner +R/L |  - alternating game serve  |
|  - cue: switch_hands|  - cue: change_ends  |  - cue: change_ends (odd)  |
+-------------------------------------------------------------------------+
                                   |
        reduce(rulesConfig, firstServingSide, rallies[side: 0|1])
                                   v
+-------------------------------------------------------------------------+
|                        Unified MatchState Projection                    |
|  completedPeriods: [number, number][] (Badminton games / Tennis sets)   |
|  periodsWon:       [number, number]                                     |
|  currentPeriod: {                                                       |
|    index: number,                     (0-based: Game 1=0, Game 2=1...)  |
|    subScores: [number, number] | null,(null for TT/BD; games in Tennis) |
|    rawPoints: [number, number],       (integer points in current game)  |
|    displayPoints: [string, string],   ("14"/"11" or "40"/"AD" later)    |
|  }                                                                      |
|  serve: {                                                               |
|    side: 0 | 1 | null,                                                  |
|    court: "R" | "L" | null,           (Badminton even=R, odd=L)         |
|    turn: { total, remaining } | null, (Table Tennis 2/5/1 serve pips)   |
|  }                                                                      |
|  cue:         "switch_hands" | "change_ends" | null                     |
|  pointStatus: "game_point" | "match_point" | null                       |
|  outcome:     "in_progress" | "finished"                                |
|  winnerSide:  0 | 1 | null                                              |
+-------------------------------------------------------------------------+
```

**Why this over a mutable per-sport score table:**
- Badminton serve ownership depends on who won the *last rally*, not just numeric scores (e.g., `1–1` has a different server depending on whether the rally order was `0→1` or `1→0`). Pure rally reduction guarantees exact serve, court (`R`/`L`), and `change_ends` state across normal scoring, cross-game Undo/Redo, and offline watch reconciliation.
- Automatic between-game transitions (`20–18` -> `+1 Side 0` -> `completedPeriods: [[21,18]]`, `currentPeriod: [0,0]`, `cue: "change_ends"`) keep `award_point` as the sole gameplay command—eliminating manual "Start Game 2" taps on watches and matching Tennis/Padel game/set transitions natively.
- Alternative considered: storing a separate `competition_game_sets` child table with explicit `start_set` commands. Rejected because it complicates Undo across set boundaries, adds watch friction, and doesn't fit Tennis's 20+ game transitions per match.

### 2. PostgreSQL Schema, Locking & Migration (`0006-multi-sport-badminton.ts`)

NestJS connects to Cloud SQL PostgreSQL over verified TLS (`PGSSLMODE` + `PGSSLROOTCERT`) through the shared `Database` provider (Kysely + `pg`), with migrations run strictly under the migration role (`npm run migrate -w @uchiva/backend`) before rolling out application pods.

**Additive Schema Changes in `0006-multi-sport-badminton.ts`:**
1. **`competitions.sport`**: `TEXT NOT NULL DEFAULT 'table-tennis' CHECK (sport IN ('table-tennis', 'badminton'))` (expanded cleanly in future migrations when Tennis/Padel ship).
2. **`competition_game_players`** (new normalized join table):
   - Columns: `(game_id TEXT NOT NULL REFERENCES competition_games(id) ON DELETE CASCADE, side SMALLINT NOT NULL CHECK (side IN (0, 1)), slot SMALLINT NOT NULL CHECK (slot IN (0, 1)), player_id TEXT NOT NULL REFERENCES players(id))`
   - Primary key: `(game_id, side, slot)`; Unique: `(game_id, player_id)`.
   - Indexes: `(player_id, game_id)` for fast single-active-game checks, account-deletion cleanup, and Doubles Stats queries (`With partner` / `Against opponent`).
   - Backfill: every existing row in `competition_games` inserts `(id, 0, 0, first_player_id)` and `(id, 1, 0, second_player_id)`.
3. **`competition_games` extensions**:
   - Add `rules_json TEXT NOT NULL` (e.g., `{"sport":"table-tennis","teamSize":1,"bestOf":1,"target":11,"cap":null}` or `{"sport":"badminton","teamSize":2,"bestOf":3,"target":21,"cap":30,"midpoint":11}`).
   - Add `state_json TEXT NOT NULL` (persisted `MatchState` snapshot for O(1) reads without replaying rallies on competition list/detail).
   - Add `winner_side SMALLINT CHECK (winner_side IN (0, 1))`, `first_serving_side SMALLINT CHECK (first_serving_side IN (0, 1))`, `team_size SMALLINT NOT NULL DEFAULT 1 CHECK (team_size IN (1, 2))`, `best_of SMALLINT NOT NULL DEFAULT 1 CHECK (best_of IN (1, 3))`.
   - Relax the table-tennis-specific `CHECK (target IN (11, 21))` and `CHECK (first_score >= target AND abs >= 2)` constraints into sport-agnostic invariants (`target IN (11, 15, 21)`, `status = 'finished' <=> winner_side IS NOT NULL`, `state_json IS JSON`, `rules_json IS JSON`), with full rule enforcement performed atomically by the `SportEngine` inside the write transaction.
   - Keep `first_player_id`, `second_player_id`, `first_score`, `second_score`, `winner_id`, and `first_server_id` populated for `1v1` games (and populate `first_player_id`/`second_player_id` with Side 0 slot 0 / Side 1 slot 0 plus current period scores for `2v2`, with `winner_id = NULL` or primary side representative only for `1v1`—wait: to keep `winner_id` strictly unambiguous in SQL, `winner_id` is populated for `1v1` and `NULL` for `2v2`, while `winner_side` is authoritative for all games!).
4. **`game_commands` and `game_events`**:
   - Add nullable `side SMALLINT CHECK (side IN (0, 1))` on `game_commands` (backfilled from `player_id` for existing `award_point` commands; set on all new `award_point` commands) and include `side` inside `game_events.payload_json`.
   - Keep `player_id` populated for `1v1` commands; in `2v2`, `side` identifies the scoring side and `actor_id` identifies the participant who recorded/claimed the point.
5. **`game_metrics` extensions**:
   - Add `sport TEXT NOT NULL DEFAULT 'table-tennis'`, `team_size SMALLINT NOT NULL DEFAULT 1`, `winner_side SMALLINT`, `periods_json TEXT` (per-game rally progression summaries & decisive moments), maintained atomically on game finish/correction/reopen.

**Authorization & Scoped Locking:**
- All `/api` routes stay behind `ApplicationSessionGuard` (default-deny).
- Match creation, rematch, and reopening via Undo use `Database.writeCompetitionWithPlayers(competitionId, sortedAllParticipantIds, ...)`—acquiring sorted per-player advisory locks `(81724004, hashtext(playerId))` for all 2 or 4 participants before the competition lock `(81724003, hashtext(competitionId))`, guaranteeing zero overlapping active games across competitions even under concurrent `2v2` starts.
- Point awards, corrections, takeover, mode changes, and abandonment acquire `Database.writeCompetition(competitionId, ...)` and verify participant membership against `competition_game_players`.
- `two-watch` self-scoring in `2v2` verifies `actor` belongs to the claimed `side` and checks `expectedSequence === currentHistoryVersion`; simultaneous taps from both teammates on the same rally yield one saved point and one conflict with the confirmed state (never double-scoring).

### 3. Client-to-API & Watch-to-Phone Contracts (Backwards Compatible)

**REST API Additions (Additive, Non-Breaking for Legacy Table Tennis Clients):**
- `POST /api/competitions`: optional `sport?: "table-tennis" | "badminton"` (defaults to `"table-tennis"`).
- `POST /api/competitions/:id/games`:
  - Legacy `1v1` Table Tennis payload `{ firstPlayerId, secondPlayerId, target: 11 | 21, scoringMode? }` continues working unchanged.
  - Generalized payload `{ sides: [[p1], [p2]] | [[p1, p2], [p3, p4]], bestOf?: 1 | 3, target: 11 | 15 | 21, scoringMode? }`.
- `POST /api/competitions/:id/games/:gameId/points`:
  - Accepts `{ actionId, playerId, expectedSequence?, modeVersion? }` (legacy `1v1`) OR `{ actionId, side: 0 | 1, expectedSequence?, modeVersion? }` (generalized `1v1` and `2v2`).
- `CompetitionGame` & `?view=scoreboard` (`WatchSnapshot`) responses:
  - Keep `players`, `target`, `firstServerId`, `nextServerId`, and `switchHands` populated for `1v1` Table Tennis.
  - Add `sport`, `rules` (`{ teamSize, bestOf, target, cap, midpoint }`), `sides` (`[{ side: 0, players: [{ id, displayName, avatarUrl }] }, ...]`), `matchState` (`completedPeriods`, `periodsWon`, `currentPeriod`, `serve: { side, court, turn }`, `cue`, `pointStatus`), and `winnerSide`.
- `GET /api/competitions/:id/watch-readiness`:
  - Support both `1v1` pair check and `2v2` side-grouped check (`side0Ids`, `side1Ids`) returning `ready: boolean` (`true` when `>= 1` player on each side has fresh watch readiness), without exposing individual device details.
- `GET /api/stats/opponents` & `GET /api/stats/head-to-head`:
  - Accept optional `sport` (`table-tennis` | `badminton`, default `table-tennis`), `format` (`singles` | `doubles`, default `singles`), and `relation` (`opponent` | `partner`, default `opponent`).

**Watch-to-Phone Protocol (`WatchScoreboardProtocol.kt` & `WatchProtocol.swift`):**
- Bump additive optional fields on `WatchSnapshot` (`sport`, `rules`, `sides`, `matchState`, `cue`) and `WatchCommand` (`sideIndex: 0 | 1` for `Point` commands while retaining `targetId` for `1v1` compatibility).
- **Data ownership & failure handling:** NestJS + PostgreSQL remain authoritative. Both watches persist pending `WatchCommand` entries locally off the UI thread before optimistic display, apply them in order via their local `SportEngine` (`TableTennisEngine` / `BadmintonEngine`), dispatch via the phone's 1-RTT `?view=scoreboard` route, and roll back with a rattle haptic on conflict/rejection (e.g., when a doubles teammate's simultaneous tap already won the rally sequence).

---

## Approved Visual Design Layouts & Sport Iconography

### A. Standalone Option D Diagonal-Axis Sport SVGs (`42°`)

All four sport icons are tilted on Uchiva's `42°` diagonal axis with `1.9px` rounded `currentColor` strokes and a `#ff5269` rose accent dot, echoing `design/uchiva/mark.svg`. Standalone source SVGs are staged in this change and will be promoted to `design/uchiva/sports/` during implementation:

- [assets/sport-table-tennis.svg](assets/sport-table-tennis.svg) — active in UI now
- [assets/sport-badminton.svg](assets/sport-badminton.svg) — active in UI now
- [assets/sport-tennis.svg](assets/sport-tennis.svg) — checked in for future Tennis mode (hidden in app UI)
- [assets/sport-padel.svg](assets/sport-padel.svg) — checked in for future Padel mode (hidden in app UI)

On competition creation cards, the selected sport tile renders the icon inside a `#15243e` Uchiva navy well with `#ffffff` strokes and `#ff5269` rose accent so contrast remains high in both Light and Dark Mode.

### B. Broadcast Scoreboard Ledger (Replacing Boxy `G1` / `G2` Pills)

For multi-game matches (Badminton Best of 3, and future Tennis/Padel sets), Web, Android Material 3, iPhone iOS 26 Liquid Glass, competition match cards, and Stats match progression use an aligned two-row **Broadcast Scoreboard Ledger** with zero `G1`/`G2` prefixes:

```
+---------------------------------------------------+
|  * Maya & Alex      21     17    [ 12 ]           |
|    Sam & Liam       18     21    [  9 ]           |
+---------------------------------------------------+
   ^ serve dot        ^ bold winner  ^ tinted live col
```

- Winning game numbers are bolded in that side's chart color (`--uchiva-chart-first` cranberry / `--uchiva-chart-second` cobalt); losing numbers use muted ink.
- On Stats Best-of-3 match progression, each score column in the ledger is clickable to switch the signed rally lead chart below it (with an active bottom cranberry indicator bar).

### C. Wear OS (Round Inset Split Court + Dual-Arc Gauge) & Apple Watch (Stacked Cards)

```
       Wear OS (Round)                        Apple Watch (Square)
         .--- 19:42 ---.                    +----------------------+
      .-' (arc)   (arc) '-.                 | 1-1 . Bo3      19:42 |
     /  +-------+-------+  \                | +------------------+ |
    |   |You & A|Sam & L|   |               | |You & Alex  SRV R | |
    |   |  14   |  11   |   |               | |14            * o | |
    |   | * o R | * o   |   |               | |===========>      | |
     \  +-------+-------+  /                | +------------------+ |
      '-. [<= Change ends].'                | +------------------+ |
         '---------------'                  | |Sam & Liam  To 21 | |
                                            | |11            * o | |
  * Outer bezel arcs isolated by            | |========>         | |
    14dp dome inset + outer chord           | +------------------+ |
    padding -> ZERO text overlap            |   [ <= Change ends ] |
  * Cues & win status live in the           +----------------------+
    dedicated bottom pill + soft
    inner rose rim pulse -> scores
    stay 100% unobstructed
```

- **Wear OS:** Preserve `WatchScoreboard.kt`'s `DualArcBezelGauge` outer ring separated from the inner circular `SplitCourt` dome by an explicit `domeInset` (`8dp`+ / visual gap) and generous outer chord padding (`startPad` on left half, `endPad` on right half) so `2v2` names, `58sp–64sp` tabular scores, game pips, and `R`/`L` badges never collide with the bezel arcs.
- **Both watches:** Render `⇄ Change ends` and `★ Won 2–1` strictly in the **dedicated bottom status pill** (rose-bordered solid dark pill on Wear OS; rose-tinted watchOS 26 Liquid Glass capsule on Apple Watch) paired with a soft inner rose rim pulse—never floating a banner over the center scores.
- **iPhone Dynamic Island (`UchivaLiveActivity`):** Compact trailing/leading pill displays current game score (`12–9`) alongside compact set/court metadata (`1–1 · R`).

### D. Public `/about` Showcase (Full Fidelity + Interactive Sport Preview Switcher)

Preserve all existing sections of `apps/web/about.html` (Header, Hero split + Apple plate, Band 1 Live Scoreboard Web+Wear, Band 2 Match Flow 2-card pair, Band 3 Stats & History, Band 4 Internal Testing `01`/`02` steps, and Footer) and add a **Table Tennis (1v1) | Badminton (1v1 & 2v2)** switcher in the Hero that swaps all four device showcase plates and sport callouts between recaptured Table Tennis and Badminton screenshots with fictional players.

---

## Implementation Map by Workspace & Native Target

| Workspace / Target | Planned Changes |
| --- | --- |
| `design/uchiva`, `DESIGN.md` | Promote 4 Option D SVGs to `design/uchiva/sports/`; document Broadcast Scoreboard Ledger, sport icons, `R`/`L` court indicator, and watch cue placement. |
| `deploy/` | Add shared golden fixture suite `deploy/fixtures/sport-rules.json` + runner tests; expand `deploy/database.test.js` for migration `0006`, `2v2` locking/scoring/invitations/deletion, Best-of-3 transitions, and sport/doubles stats. |
| `apps/backend` | Migration `0006-multi-sport-badminton.ts`; `SportEngine` registry (`table-tennis`, `badminton`); side-based `CompetitionsService`, `CompetitionsDao`, `GameCorrections`, `GameInvitationsDao`, `PushClient` cue titles, `AccountDeletionService` `2v2` cleanup, and `StatsService`/`StatsDao`/`game_metrics` for sport + Singles/Doubles. |
| `apps/web` | Competition creation sport picker + list sport filter/badges; Badminton `1v1`/`2v2` + Bo1/Bo3 + `21`/`15` setup with 4-player auto-fill; Broadcast Ledger live scoreboard + `R`/`L` court + `Change ends` banner + per-game rally history; Sport + Singles/Doubles Stats with clickable ledger progression; `/about` interactive sport switcher + recaptured screenshots. |
| `apps/android` (`shared`, `mobile`, `wear`) | Kotlin `SportEngine` parity + fixture tests in `shared`; Material 3 competition/match sheets, Broadcast Ledger scoreboard, and Sport+Doubles Stats in `mobile`; inset split-court `2v2`/Bo3/`R`/`L`/bottom-pill cue updates in `wear` + Data Layer bridge updates. |
| `apps/apple` (`UchivaCore`, `iPhone`, `Watch`, `LiveActivity`) | Swift `SportEngine` parity + fixture tests in `UchivaCore`; iOS 26 Liquid Glass competition/match sheets, Broadcast Ledger scoreboard, Sport+Doubles Stats, and Dynamic Island Badminton metadata in `iPhone`/`LiveActivity`; stacked-card `2v2`/Bo3/`R`/`L`/bottom-pill glass cue updates in `Watch` + `PhoneWatchBridge`. |

---

## Risks / Trade-offs

- **[Risk] Rolling deployment mismatch between upgraded backend and older mobile/watch apps** → Mitigation: Keep `competitions.sport` defaulted to `'table-tennis'`, retain `players`, `firstServerId`, `nextServerId`, and `switchHands` on `1v1` Table Tennis payloads, and gate Badminton match creation behind clients that understand `sport = "badminton"`.
- **[Risk] Rule drift across TypeScript, Kotlin, and Swift engines** → Mitigation: Drive all three unit test suites from one shared `deploy/fixtures/sport-rules.json` table covering Table Tennis (`11`/`21`, deuce, switch-hands) and Badminton (`21`/`15`, caps `30`/`21`, Best of 1/3, rally-winner serve, `R`/`L` court, midpoint `11`/`8`, and cross-game Undo).
- **[Risk] `2v2` watch label crowding on small round Wear OS faces** → Mitigation: Abbreviate `2v2` side labels concisely (`You & Alex`, first-name / truncated to safe chord width) and enforce `domeInset` + outer chord padding so text never touches the dual-arc progress gauge.
- **[Risk] `2v2` active-game lock deadlocks when 4 players concurrently start overlapping matches** → Mitigation: Always sort all participant player IDs lexicographically before acquiring `(81724004, hashtext(playerId))` advisory locks ahead of the competition lock `(81724003, hashtext(competitionId))`.

## Migration Plan

1. Merge and run `npm run build -w @uchiva/backend && npm run migrate -w @uchiva/backend` under the migration role to apply `0006-multi-sport-badminton.ts` (additive, idempotent backfill of `competitions.sport = 'table-tennis'` and `competition_game_players`).
2. Roll out the updated container image (NestJS API + React web + `/about`), verifying `GET /api/health`, `GET /api/db/health`, and existing Table Tennis flows.
3. Ship updated Android/Wear OS and iPhone/Apple Watch builds with Badminton support; legacy clients continue scoring Table Tennis throughout the rollout.
4. Rollback: if application rollback is required before Badminton data is created, the previous container image remains compatible with the additive columns/tables; once Badminton `2v2` matches exist, rollback is forward-fix only.
