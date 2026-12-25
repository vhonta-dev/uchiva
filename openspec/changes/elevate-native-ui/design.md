# Design

## Overview

This change elevates Uchiva's four native surfaces—Android phone, Wear OS, iPhone, and Apple Watch—into cohesive, platform-authentic sports scoring instruments without altering backend APIs, persistence, or watch-to-phone protocol contracts.

## Token & Asset Architecture (`design/uchiva`)

### Dark Palette Schema

Extend `design/uchiva/tokens.json` with a top-level `dark` color map and `darkPlayerTints` array while keeping the existing top-level `colors`, `type`, `space`, `radius`, and `playerTints` keys untouched so web CSS and existing light consumers remain 100% backwards-compatible:

| Token                                                     | Light                 | Dark                                          | Role                                                      |
| --------------------------------------------------------- | --------------------- | --------------------------------------------- | --------------------------------------------------------- |
| `panel`                                                   | `#f4f7fc`             | `#0e1729`                                     | Phone app canvas / background                             |
| `card`                                                    | `#ffffff`             | `#1b2d4c`                                     | Primary surface / card container                          |
| `secondary`                                               | `#eaf0fa`             | `#22385e`                                     | Elevated tonal surface / clock chip / avatar fill         |
| `text`                                                    | `#17243b`             | `#f4f7ff`                                     | Primary ink                                               |
| `mutedText`                                               | `#4a5971`             | `#9eb0cc`                                     | Secondary labels & metadata                               |
| `border`                                                  | `#d7e0ee`             | `#2c436b`                                     | Subtle hairline card & divider border                     |
| `controlBorder`                                           | `#75849a`             | `#4a648f`                                     | Outlined control stroke                                   |
| `action`                                                  | `#ad233d`             | `#e54865`                                     | Primary cranberry interactive tint                        |
| `actionText`                                              | `#ffffff`             | `#ffffff`                                     | Text on primary cranberry action                          |
| `rose`                                                    | `#ff5269`             | `#ff5e77`                                     | Accent & active serve / watch highlight                   |
| `servingRow`                                              | `#943b54`             | `#742039`                                     | Flat matte cranberry serving fill (Wear OS & dark)        |
| `servingOpponent`                                         | `#254a87`             | `#1d3b6e`                                     | Flat matte cobalt opponent serving fill (watches)         |
| `playerTints[0..1]`                                       | `#fbecef`, `#eef4fb`  | `#2b1a28`, `#182947`                          | Player 1 (cranberry) & Player 2 (cobalt) score card tints |
| `open` / `openText`                                       | `#e3f4ea` / `#15583b` | `#143628` / `#6be0a6`                         | Open competition / win pill                               |
| `live` / `liveText`                                       | `#fff0cf` / `#754404` | `#3b2d12` / `#ffca63`                         | Live game / match-point pill                              |
| `finished` / `finishedText`                               | `#e7efff` / `#254a87` | `#1a2d52` / `#8db4ff`                         | Finished game pill                                        |
| `ended` / `endedText`                                     | `#efe8f8` / `#5f377f` | `#2a203e` / `#c9a8f5`                         | Ended competition pill                                    |
| `abandoned` / `abandonedText`                             | `#fce8ec` / `#8c2039` | `#3d1c27` / `#ff8ea1`                         | Abandoned game / loss pill                                |
| `danger`                                                  | `#a12525`             | `#ff6b81`                                     | Destructive text & error role                             |
| `chartFirst` / `chartSecond`                              | `#ad233d` / `#254a87` | `#f0546e` / `#6b9bf2`                         | Chart series & score chips                                |
| `chartAxis` / `chartGrid` / `chartTie` / `chartSelection` | light values          | `#9eb0cc` / `#233759` / `#6d83a8` / `#223659` | Dark chart chrome                                         |

`design/uchiva/generate.mjs` will emit:
- `UchivaTokens.Dark` nested object in `apps/android/shared/src/main/kotlin/dev/vhonta/uchiva/shared/theme/UchivaTokens.kt`.
- `UchivaTokens.Dark` nested enum in `apps/apple/Sources/UchivaCore/UchivaTokens.swift` plus adaptive `Color` helpers in `UchivaColor.swift` (using `UIColor { traits in traits.userInterfaceStyle == .dark ? ... : ... }` on iOS).
- Unchanged light custom properties in `apps/web/src/app/uchiva-tokens.css` (plus `--check` verification in `npm run check:tokens`).

### Bundled Display & Score Typography

Bundle SIL OFL TTF fonts in Android (`res/font/` in `mobile` and `wear`) and Apple (`Resources/Fonts/` registered via `UIAppFonts` in `iPhone.plist` and `Watch.plist`):
- **Barlow Condensed** (`SemiBold`, `Bold`): Exclusively for live scores, finished scores, match timers, and stat win counts, always with tabular numerals (`tnum` / `.monospacedDigit()`).
- **Plus Jakarta Sans** (`SemiBold`, `Bold`): Screen/match headings (`Maya vs Alex`), competition titles, and player names on scoreboards and watch faces.
- **Native System Sans (`Roboto` / `SF Pro`):** Body copy, form fields, tabs, list metadata, buttons, and accessibility Dynamic Type / `sp` scaling.

### Unified Victory Celebration: Championship Shimmer & Rim Sweep

Replaces the polka-dot `VictoryHalo` (Android) and radial-spoke `VictoryBurst` / `victoryCue` (watches) on all four targets:
- **Motion:** A single 1.15s luminous cranberry → rose → ice-white perimeter light sweeps around the winner's silhouette (rounded card border on phones, circular bezel on Wear OS, `ContainerRelativeShape()` rounded-square bezel on Apple Watch), accompanied by a soft diagonal sheen across the winner card on phones and a restrained spring settle (`1.0 → 1.06 → 1.0`) on the winning score.
- **Reduced Motion:** When Android `ANIMATOR_DURATION_SCALE == 0` or Apple `accessibilityReduceMotion` is enabled, skip the sweep/sheen and display a clean, steady rose/cranberry winner border highlight.

### Serve-Pip Derivation (Zero API Change)

In table tennis, each server serves 2 consecutive points before alternating (switching to 1 serve each at deuce: `target - 1` all). Both watches derive `servesRemainingInTurn` (1 or 2) deterministically from `(score1, score2, target)` in shared rules (`GameRules.kt` / `ScoringRules.swift`) to render crisp 2-serve pips (`● ○` or `● ●`) beside the active server with no backend contract changes.

---

## Target Architecture & Boundaries

### 1. Android Phone (`apps/android/mobile`)

- **Theme (`ui/theme/UchivaTheme.kt`, `MainActivity.kt`):**
  - Provide both `lightColorScheme` and `darkColorScheme` with distinct `surfaceContainerLowest` → `surfaceContainerHighest` steps, custom `UchivaThemeColors` `CompositionLocal` for player tints, status badges, and chart inks, and dynamic `enableEdgeToEdge` bar styles reacting to `isSystemInDarkTheme()`.
  - Define explicit `UchivaTypography` roles pairing `PlusJakartaSans` (headline/title) and `BarlowCondensed` (display/score helper styles) with Roboto body/label defaults.
- **Navigation Shell (`app/UchivaScreen.kt`):**
  - Remove the hardcoded dark `Surface` top bar and global `verticalScroll(scroll)`.
  - Each screen owns its `Scaffold` top bar or supplies a `TopAppBar` configuration:
    - Top-level tabs (`Competitions`, `Players`, `Stats`): `TopAppBar` with section title and circular profile-avatar account menu button (Sign out, Privacy policy, Delete account).
    - Detail routes (`CompetitionDetail`, `Scoreboard`, `StatsGameDetail`): `TopAppBar` with system back icon button (`ic_back`), contextual title, and route-specific actions (`Refresh`, overflow `⋮`).
  - Remove inline `"Back to …"` `TextButton`s and explicit `"Refresh …"` buttons; use Material 3 `PullToRefreshBox` + `LazyColumn` on scrollable screens.
- **Sheets & FABs (`ui/competitions/CompetitionScreens.kt`):**
  - `Competitions`: `ExtendedFloatingActionButton("New competition")` opens `CreateCompetitionSheet` (`ModalBottomSheet`). Competition cards display player avatar stacks, status pill, and live-game highlight strip.
  - `CompetitionDetailScreen`: `ExtendedFloatingActionButton("Start game")` opens `StartGameSheet` (`ModalBottomSheet`) when the competition is open and the viewer is on the roster; `Live games`, `Roster`, and `Game history` render cleanly inside one `LazyColumn`.
- **Focused Live Scoreboard (`ui/competitions/CompetitionScoreboard.kt`):**
  - TopAppBar: back arrow + compact `Live · 04:48` (or result) pill + Refresh + overflow `⋮` menu (`Switch to one scorer` / `Enable two-watch scoring`, `Take over scoring`, `Abandon game`).
  - Match hero header: centered bold `Maya vs Alex` (`PlusJakartaSans`) and muted subtitle `Friday Table Tennis · First to 11 · Win by 2`.
  - Player score cards: in single-scorer live mode (`canScore`), the entire `Card` is clickable (`onClick` awards `+1` with `HapticFeedbackType.Confirm` / `LongPress` light tap) and displays a subtle `+1 point` tonal pill; non-scoring/two-watch/finished states render as calm non-clickable score cards. Score digits animate via `AnimatedContent` with `BarlowCondensed` tabular numerals.
  - Compact equal-width `Undo` / `Redo` pill row below the cards; collapsible `Rally history` tonal card below.
- **Sign-in, Players, Stats, Errors & Invitations:**
  - Sign-in uses a centered Uchiva brand lockup with distinct Google (light/tonal outlined) and Apple (high-contrast monochrome) buttons instead of identical cranberry buttons.
  - Error messages render inside a Material 3 `errorContainer` banner with dismiss/retry actions; invitations render in a dedicated floating tonal card above the bottom bar instead of abusing `snackbarHost`.

### 2. Wear OS (`apps/android/wear`)

- **Theme (`wear/ui/theme/UchivaTheme.kt`):**
  - Replace light `#EAF0FA` `surfaceContainer` tokens with dark navy tonal containers (`#203457`, `#2A426B`) and `#F7F9FF` `onSurface` ink so Offers and Management buttons belong naturally on the dark watch face.
- **Live Scoreboard (`wear/ui/WatchScoreboard.kt`, `ScoreboardCues.kt`) — Dual-Arc Illuminated Dome (Finish 1, Flat Matte M3 Tonal):**
  - Outer circular bezel: **left cranberry/rose arc** = wearer's progress to `target` (`score / target`), **right cobalt arc** = opponent's progress to `target`, leaving top and bottom channels open for curved `TimeText` (`13:45`) and curved bottom status (`Tap to score` / `Switch hands` / feedback).
  - Inner concentric circular dome (`inset` inside the dual arcs, split across the equator with a crisp `2.5.dp` dark gap):
    - Pure **flat matte Material 3 tonal surfaces (zero gradients)**: active server's hemisphere uses flat matte cranberry (`#742039` when wearer serves) or flat matte cobalt (`#1D3B6E` when opponent serves); receiving hemisphere uses flat matte navy (`#131F36`).
    - **Generous horizontal chord inset:** Apply `22–24.dp` horizontal content padding inside the inner dome (scaling safely for compact `<180.dp` round displays) with `maxLines = 1` + `TextOverflow.Ellipsis` on player names so neither names nor scores crowd the circular bezel or dual arcs.
    - Equator floating dark pill (`MAYA SERVES` / `ALEX SERVES` / `MATCH POINT` in warm gold when either player reaches game point) and 2-serve pips beside the active server.
  - **OLED Ambient Mode:** Pure `#000000` background, thin rose/cobalt progress arcs, and a crisp 1.3dp stroke outlining the serving hemisphere only.
  - **Victory & Switch-Hands Cues:** Circular perimeter **Championship Shimmer & Rim Sweep** on confirmed wearer win; keep existing switch-hands perimeter wave and all gesture/haptic/reconciliation contracts unchanged.
- **Offers & Management Pages:**
  - Wrap scrollable lists in Wear Compose Material 3 `ScreenScaffold` with `TimeText`, `ListHeader`, dark tonal `ScoreButton` pills, and a curved cranberry `EdgeButton` for primary actions (`Resume game`, `Rematch` / primary offer CTA).

### 3. iPhone (`apps/apple/iPhone`)

- **Adaptive Colors & Liquid Glass Helpers (`Sources/UchivaCore/UchivaColor.swift`, `iPhone/UchivaGlass.swift`):**
  - Remove `.preferredColorScheme(.light)` from `UchivaApp.swift` and `.toolbarBackground(.visible)` / `.toolbarColorScheme(.light)` from `Dashboard.swift`.
  - Provide `#available(iOS 26, *)` modifiers/views (`uchivaGlassCapsule()`, `uchivaGlassButtonStyle(prominent:)`, `UchivaGlassContainer`) wrapping `.glassEffect`, `GlassEffectContainer`, and `.buttonStyle(.glass)` / `.glassProminent` with `.ultraThinMaterial` and `.bordered` / `.borderedProminent` fallbacks on iOS 18.
  - Keep live score panels opaque (`UchivaTokens` adaptive light/dark player tints) per Apple's Liquid Glass HIG.
- **Navigation Shell (`iPhone/Dashboard.swift`):**
  - Give each tab (`Competitions`, `Players`, `Stats`) its own `NavigationStack` with `.large` navigation titles, account menu in `.topBarLeading`, and `+` action in `.primaryAction` on `Competitions`.
  - Upgrade `invitationNotice` from a flat bottom divider bar to a floating Liquid Glass banner (`.ultraThinMaterial` fallback on iOS 18).
- **Focused Live Scoreboard (`iPhone/Competitions/GameScoreboard.swift`):**
  - Navigation bar: Back + compact Liquid Glass `● Live · 12:26` center pill (`ToolbarItem(placement: .principal)`) + grouped Refresh & `⋯` overflow `Menu` (`Switch to one scorer` / `Enable two-watch scoring`, `Take over scoring`, destructive `Abandon game`).
  - Match hero header: centered bold `Maya vs Alex` (`PlusJakartaSans`) and smaller muted `Friday Table Tennis · First to 11 · Win by 2`.
  - Whole-card tap-to-score in single-scorer live mode (`sensoryFeedback(.impact(weight: .medium))`, subtle `+1 point` pill, `.contentTransition(.numericText())`, adaptive navy/ice score ink in `BarlowCondensed`), `GlassEffectContainer` Undo/Redo capsule pair, **Championship Shimmer & Rim Sweep** on confirmed winner, and collapsible `Rally history`.
- **Secondary Screens (`CompetitionViews.swift`, `PlayersView.swift`, `StatsView.swift`, `UchivaApp.swift`):**
  - Clean centered Sign-in hero lockup (no hand-rolled header bar).
  - Add `PlayerAvatar`s to competition roster and game rows.
  - Format `rally.at` timestamps with localized time formatting in `StatsGameView` and wire dark-mode chart colors across `RallyProgression.swift` and `WinTrends.swift`.

### 4. Apple Watch (`apps/apple/Watch`)

- **Live Scoreboard (`Watch/WatchGameView.swift`, `Watch/WatchEffects.swift`) — Activity Dual Rings (`Gauge`) + watchOS 26 Liquid Glass:**
  - Full-bleed dark watchOS canvas with `.containerBackground` radial wash shifting subtly from top-left cranberry (when wearer serves) to top-right cobalt (when opponent serves), respecting watchOS's top-right system clock safe area with zero cramped corner badges.
  - Two side-by-side circular progress rings (`wearer` on the **leading/left** cranberry ring, `opponent` on the **trailing/right** cobalt ring, fixed positions for the entire game) displaying `score / target` progress around bold `BarlowCondensed` tabular scores; the active server's ring fills with soft cranberry or cobalt tint and displays 2-serve pips beneath the player's name.
  - Floating bottom **watchOS 26 Liquid Glass** serve/status pill (`● Maya serves` / `● Alex serves` / `Match point` / gesture or queue status) with comfortable bottom safe margin (`.ultraThinMaterial` / tinted capsule fallback on watchOS 11).
  - Always-On (`isLuminanceReduced`): pure black ground with thin low-luminance progress rings and dimmed scores.
  - Replace hardcoded `RoundedRectangle(cornerRadius: 34)` in `SwitchHandsWave` with `ContainerRelativeShape()` and replace `VictoryBurst` with rounded-square **Championship Shimmer & Rim Sweep**.
- **Offers & Actions (`UchivaWatchApp.swift`, `WatchGameView.swift`):**
  - Replace raw `ScrollView { VStack }` Offers with watchOS `NavigationStack` + `List` (`.navigationTitle("Uchiva")`), structured active-game rows, and `#available(watchOS 26, *)` `.buttonStyle(.glassProminent)` / `.buttonStyle(.glass)` buttons.
  - Replace manual `if management` swap with `TabView(.verticalPage)` (vertical paging between Live/Final and Game Actions) while retaining the 8-second live auto-return timer, hold-to-undo, and accidental-gesture guards.

## Verification & Risk Controls

- **Token sync:** `node design/uchiva/generate.mjs --check` (`npm run check:tokens`) verifies Web, Android, and Apple generated token files stay in sync.
- **Android verification:** Run `./gradlew :shared:test :mobile:testDebugUnitTest :wear:testDebugUnitTest :mobile:assembleDebug :wear:assembleDebug :mobile:lintDebug :wear:lintDebug` from `apps/android`.
- **Apple verification:** Run `swift test --package-path apps/apple` locally when Swift toolchain is available and rely on the `macos-26-intel` GitHub Actions CI (`apps/apple/check.sh`) for full Xcode 26 iOS + watchOS simulator builds and XCTest runs.
- **Web regression check:** Run `npm run check` from repository root to ensure web types, formatting, and token checks stay green.
- **Protocol & scoring invariants:** No API endpoints, request/response schemas, watch outbox formats, or gesture classification thresholds are altered.
