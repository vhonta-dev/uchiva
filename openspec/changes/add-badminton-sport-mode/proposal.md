# Proposal

## Why

Uchiva currently hardcodes Table Tennis rules (`1v1`, targets `11`/`21`, win-by-2 with no cap, fixed 2/5-point serve rotation, `switchHands` alerts, and single-game matches) directly across PostgreSQL `CHECK` constraints, TypeScript/Kotlin/Swift scoring helpers, watch protocols, and head-to-head analytics. Adding Badminton—while preparing cleanly for Tennis and Padel—requires lifting those table-tennis-only assumptions into a pluggable sport engine, side-based (`1v1` and `2v2`) participation model, and multi-period match state so Badminton ships with full platform parity now and Tennis/Padel can plug in later without schema rewrites or watch protocol breaks.

## What Changes

- **Pluggable Multi-Sport Engine & Competition Sport Ownership (`apps/backend`, `apps/web`, `apps/android`, `apps/apple`, `deploy/fixtures`):**
  - Assign an immutable `sport` per competition at creation (`table-tennis` or `badminton`, defaulting existing competitions to `table-tennis`; future `tennis` and `padel` remain hidden in app UI until implemented).
  - Introduce a shared `SportEngine` abstraction across TypeScript, Kotlin, and Swift verified against a single golden JSON fixture suite in `deploy/fixtures/`, projecting a unified hierarchical `MatchState` (`completedPeriods`, `periodsWon`, `currentPeriod` with optional `subScores` and formatted point strings, `serve` state with optional `court`, generalized `cue`, and `pointStatus`).
  - Implement **Badminton** rules: Singles (`1v1`) and Doubles (`2v2`), **Best of 1** and **Best of 3** formats, targets **21 (cap 30, midpoint 11)** (default) and **15 (cap 21, midpoint 8)**, win by 2 up to cap, rally-winner serves next (previous game winner serves first in Game 2/3), `R` (even) / `L` (odd) service court indicator, automatic between-game transitions to `0–0` with Undo/Redo across game boundaries, and `"change_ends"` cues between Best-of-3 games and at the deciding-game midpoint.
- **Side-Based (`1v1` & `2v2`) Participation, Lifecycle & Multi-Watch Scoring (`apps/backend`, `apps/web`, `apps/android`, `apps/apple`):**
  - Add a normalized `competition_game_players` side/slot model and `rules_json` / `state_json` / `winner_side` columns on `competition_games` (plus `side` on `game_commands`/`game_events`), replacing table-tennis-only PostgreSQL `CHECK` constraints while keeping existing 1v1 Table Tennis columns and API fields (`players`, `switchHands`) populated for backwards compatibility with older mobile and watch clients.
  - Allow Badminton competitions with 4+ roster members to mix `1v1` and `2v2` matches per game (auto-filling the 2 opponents when roster size is exactly 4); keep Table Tennis `1v1` for now.
  - Extend `two-watch` scoring to **"Each side scores their own points"** in `2v2` (any participant on a side can claim a point for their side, guarded by `expectedSequence` to prevent teammate double-scoring; auto-preselected when >=1 player per side has a ready watch).
  - Extend single-active-game locking, invitations (sent to the 3 non-creators in `2v2`), abandonment, one-scorer takeover, roster wins (+1 for both winning partners), and `firstServeStrategy` (matching unordered `2v2` team matchups) to `2v2`.
- **UI Layouts, Sport Icons, Watches, Stats & `/about` Showcase (`design/uchiva`, `apps/web`, `apps/android`, `apps/apple`):**
  - Introduce standalone Option D diagonal-axis (`42°`) SVG sport icons (`sport-table-tennis.svg`, `sport-badminton.svg`, plus future-ready `sport-tennis.svg` and `sport-padel.svg`) staged in `assets/` and adopted across competition creation, competition badges, and Stats.
  - Display multi-game scores using the **Broadcast Scoreboard Ledger** (aligned two-row per-side columns with bolded winners and tinted live column—no boxy `G1`/`G2` pills) across Web, Android Material 3, iPhone iOS 26 Liquid Glass, competition match cards, and clickable Best-of-3 Stats progression charts.
  - Extend Wear OS (inset round split court inside outer dual-arc bezel gauge with generous outer chord padding so text/pips never overlap arcs) and Apple Watch (stacked full-width cards + watchOS 26 Liquid Glass) with compact `2v2` side names, Best-of-3 game pips, `R`/`L` court badges, and dedicated bottom-pill `⇄ Change ends` / `★ Won` cues with soft inner rose rim pulse (keeping scores 100% unobstructed).
  - Scope Stats & Analytics by **Sport** (`Table Tennis`, `Badminton`), with **Singles (vs opponent)** and **Doubles (With partner / Against opponent)** views, match-level Best-of-3 records, cap-aware game-point/match-point metrics, and per-game rally progression charts.
  - Update `/about` to showcase both Table Tennis and Badminton with an interactive sport preview switcher that updates all four device plates and sport callouts while preserving every existing showcase section.

## Affected Surfaces & Architecture Changes

- **Backend (`apps/backend`):** Architecture change introducing a pluggable `SportEngine` registry, side-based `MatchState` projection, generalized cue pipeline (`switch_hands` / `change_ends`), sport- and doubles-aware `StatsService`/`game_metrics`, and additive PostgreSQL migration (`0006`) adding `competitions.sport`, `competition_game_players`, `rules_json`, `state_json`, `winner_side`, and `side` on commands/events while preserving backwards-compatible Table Tennis payloads.
- **Design System (`design/uchiva`, `DESIGN.md`):** Add standalone Option D diagonal-axis sport SVGs and document Broadcast Scoreboard Ledger, multi-sport cues, and 2v2 watch typography/spacing rules.
- **Web (`apps/web`):** Sport picker on competition creation, sport badges/filter on competition list, 1v1/2v2 + Best-of-1/3 + 21/15 game setup, Broadcast Ledger live scoreboard with `R`/`L` serve court & `Change ends` banner, Sport + Singles/Doubles Stats with clickable set columns, and interactive `/about` sport showcase switcher.
- **Android Phone & Wear OS (`apps/android/shared`, `apps/android/mobile`, `apps/android/wear`):** Shared Kotlin `SportEngine` parity (`TableTennisEngine`, `BadmintonEngine`), Material 3 sheets/scoreboard/stats updates, and Wear OS inset split-court 2v2/Bo3/court-badge/bottom-pill cue updates.
- **iPhone & Apple Watch (`apps/apple/Sources/UchivaCore`, `apps/apple/iPhone`, `apps/apple/Watch`, `apps/apple/LiveActivity`):** Shared Swift `SportEngine` parity, iOS 26 Liquid Glass sheets/scoreboard/stats + Dynamic Island Badminton status, and Apple Watch stacked-card 2v2/Bo3/court-badge/bottom-pill cue updates.

## Capabilities

### New Capabilities

- `sport-modes`: Pluggable sport rule registry (`table-tennis`, `badminton`, and extensible contract for future `tennis` and `padel`), unified multi-period `MatchState` projection, cross-platform golden fixture verification, and standalone diagonal-axis sport SVG iconography.

### Modified Capabilities

- `competitions`: Per-competition immutable sport selection, Badminton `1v1`/`2v2` game setup, Best-of-1/Best-of-3 and `21 (cap 30)` / `15 (cap 21)` formats, automatic between-game transitions, Broadcast Scoreboard Ledger display, `2v2` side self-scoring, and `2v2` lifecycle rules (active-game lock, abandonment, takeover, roster wins, rematches).
- `serve-tracking`: Generalized serving-side tracking for `1v1` and `2v2` (unordered team matchup history for `firstServeStrategy`), Badminton rally-winner-serves rule (plus previous game winner serving first in Game 2/3), and `R`/`L` service court indicators.
- `switch-hands-alerts`: Generalize in-match cues to support `switch_hands` (Table Tennis) and `change_ends` (Badminton between Best-of-3 games and at deciding-game midpoint `11` or `8`) with Web Push and watch cues while maintaining Table Tennis `switchHands` backwards compatibility.
- `game-history`: Side-based rally commands/events (`side: 0 | 1`), seamless Undo/Redo across automatic Best-of-3 game boundaries, and per-game rally history views.
- `game-analytics`: Sport-scoped Stats (`Table Tennis`, `Badminton`), Singles vs. Doubles (`With partner` / `Against opponent`) analytics, match-level Best-of-3 records, cap-aware decisive moments, and clickable Broadcast Ledger per-game rally charts.
- `watch-game-scoreboard`: Multi-sport, `2v2`, Best-of-3, and `R`/`L` court-side rendering on Wear OS (inset split court, zero bezel overlap) and Apple Watch (stacked cards + watchOS 26 Liquid Glass), with non-overlapping bottom-pill `Change ends` / win cues and side-based self-scoring.
- `game-invitations`: Create invitations for all participants other than the creator (`1` in `1v1`, `3` in `2v2`).
- `product-identity`: Adopt standalone Option D diagonal-axis sport SVGs and update `/about` copy and interactive multi-sport device showcase for Table Tennis and Badminton while keeping unimplemented sports hidden in app UI.

## Impact

- **Database:** One additive PostgreSQL migration (`0006-multi-sport-badminton.ts`) backfilling `competitions.sport = 'table-tennis'` and `competition_game_players` for all existing games with zero data loss and full backwards compatibility during rolling deployments.
- **APIs & Watch Protocols:** Additive fields (`sport`, `sides`, `rules`, `matchState`, `cue`) alongside legacy `players` and `switchHands` fields for Table Tennis `1v1` games so existing deployed phone and watch apps continue scoring Table Tennis uninterrupted.
- **Future Extensibility:** Adding Tennis or Padel later requires only implementing a new `SportEngine` module (TS/Kotlin/Swift), golden fixtures, and sport setup options—with zero database schema migrations, zero watch transport changes, and ready-made Option D SVGs (`sport-tennis.svg`, `sport-padel.svg`).
