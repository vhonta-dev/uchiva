# Proposal

## Why

A visual and platform-idioms review of Uchiva's four native apps (Android phone, Wear OS, iPhone, and Apple Watch) surfaced consistent friction that makes the phone apps feel like light-only web ports and leaves the watches visually under-crafted or inconsistent with their hardware shapes:

- **Android phone feels web-ported:** A persistent dark navy branded header bar (`Uchiva` + context-shifting hamburger/account menu) sits above every screen while detail screens render three inconsistent inline back buttons inside the scroll body. Screens lack `PullToRefreshBox`, FABs, and `ModalBottomSheet`s, instead dumping `CreateCompetitionForm` and `CompetitionGameForm` inline and relying on explicit `"Refresh …"` buttons inside a single global `verticalScroll` column.
- **iPhone fights native iOS navigation and iOS 26 Liquid Glass:** Wrapping `TabView` inside a single `NavigationStack` with `.inline` titles prevents native Large Titles and per-tab stacks. Forced `.preferredColorScheme(.light)` and opaque `.toolbarBackground(.visible)` overrides clash with system Dark Mode and iOS 26 Liquid Glass bars. `StatsGameView` also prints raw ISO-8601 timestamps, roster/game rows omit avatars, and confirmed winners have no celebration cue.
- **Both phone scoreboards clutter live play and drift in copy/anatomy:** Secondary and destructive controls (`Switch to one scorer`, bare red `Abandon game`, `Show game history`) sit loose beneath Undo/Redo, scoring requires tapping a small `+1 point` button inside the card, and status/serving placement diverges between Android (`Live`) and iPhone (`In progress`).
- **Both watch apps under-utilize native hardware geometry and OS chrome:** Wear OS sets `surfaceContainer` to light `#EAF0FA` on a dark navy face, lacks `ScreenScaffold` / `TimeText` / `EdgeButton`, and uses simple flat rows rather than round-native horological layout. Apple Watch uses raw `ScrollView { VStack }` for offers/actions, hardcodes a `34pt` switch-hands corner radius instead of `ContainerRelativeShape()`, crowds top-edge indicators, and does not yet adopt watchOS 26 Liquid Glass on secondary actions.
- **Typography and victory cues lack signature craft:** Default system faces everywhere miss an athletic scoring-instrument voice, and the existing polka-dot / spoke victory animations look dated across all four targets.

## What Changes

- **Shared Design System, Dark Mode Palette & Typography (`design/uchiva`, `DESIGN.md`):**
  - Extend `design/uchiva/tokens.json` and `design/uchiva/generate.mjs` with a first-class deep-navy Dark Mode palette (`#0E1729` canvas, `#15243E` surface, `#1B2D4C` / `#22385E` tonal cards, `#E54865` / `#FF5E77` accents, dark player/status/chart tokens) regenerated into Kotlin (`UchivaTokens.kt`) and Swift (`UchivaTokens.swift`). Both phone apps follow OS Light/Dark Mode automatically; the web dashboard remains light for now.
  - Bundle OFL display and tabular-numeral fonts across all four native targets: **Barlow Condensed** (SemiBold/Bold tabular numerals for scores and timers) and **Plus Jakarta Sans** (SemiBold/Bold for headings and match/player titles), retaining native **Roboto** / **SF Pro** for UI body text and system controls.
  - Replace the legacy victory dot/spoke bursts with a unified **Championship Shimmer & Rim Sweep** animation across phones and watches (respecting reduced-motion preferences).
- **Android Phone (`apps/android/mobile` — Crisp Material 3):**
  - Replace the web-style dark header bar and inline `"Back to …"` links with surface-tinted Material 3 `TopAppBar` navigation per destination, stepped Light + Dark `surfaceContainer*` tonal roles, and adaptive edge-to-edge system bar styles.
  - Migrate screens to per-screen `LazyColumn` + `PullToRefreshBox`, `ExtendedFloatingActionButton` / `FAB`, and `ModalBottomSheet` for competition creation and game setup.
  - Redesign the live scoreboard into a focused scoring instrument: clean header (`Live · 04:48`, bold `Maya vs Alex` matchup, smaller competition/rules subtitle), whole-card tap-to-score panels in single-scorer mode (subtle `+1` pill + haptic + `AnimatedContent` score transitions), balanced Undo/Redo pill pair, TopAppBar overflow (`⋮`) for mode switching, takeover, and `Abandon game`, and collapsible `Rally history`.
  - Polish Sign-in (distinct Google/Apple buttons), Players, Stats (dark-ready charts), error banners (`errorContainer`), and floating invitation notices.
- **iPhone (`apps/apple/iPhone` — SwiftUI + iOS 26 Liquid Glass with iOS 18 Fallback):**
  - Keep `IPHONEOS_DEPLOYMENT_TARGET = 18.0`; apply `#available(iOS 26, *)` Liquid Glass (`.glassEffect`, `GlassEffectContainer`, `.buttonStyle(.glass)` / `.glassProminent`) to navigation/tab chrome, Undo/Redo pill bar, Rematch/Finish controls, and floating invitation banners, with `.ultraThinMaterial` / bordered fallbacks on iOS 18. Keep live score panels opaque and high-contrast.
  - Move to per-tab `NavigationStack` with `.large` titles, remove forced `.light` and opaque `.toolbarBackground` overrides, and adopt the clutter-free scoreboard header (`Live · 12:26` Liquid Glass center pill + bold `Maya vs Alex` hero + smaller competition subtitle).
  - Add whole-card tap-to-score with haptics and `.contentTransition(.numericText())`, top-bar `⋯` overflow menu, **Championship Shimmer & Rim Sweep** winner celebration, `PlayerAvatar`s on competition/roster/game rows, clean Sign-in hero lockup, dark-ready charts, and localized rally timestamps in `StatsGameView`.
- **Wear OS (`apps/android/wear` — Dual-Arc Illuminated Dome, Flat Matte M3 Tonal):**
  - Upgrade the round live face to **Dual-Arc Illuminated Dome** (Finish 1 — pure flat matte Material 3 tonal surfaces, zero gradients): curved left cranberry bezel arc (wearer progress to target) and right cobalt bezel arc (opponent progress) framing concentric hemispheres that illuminate the active server's half in flat matte cranberry (`#742039`) or cobalt (`#1D3B6E`) against deep navy (`#131F36`), with generous horizontal chord inset so player names and scores sit comfortably clear of the circular edge, 2-serve pips, equator serve/match-point pill, curved `TimeText` & bottom hint, OLED outline ambient mode, and circular **Championship Shimmer & Rim Sweep** victory cue.
  - Fix Wear OS theme `surfaceContainer` tokens to dark navy tonal pills (`#203457` / `#2A426B`) and adopt Wear Compose Material 3 `ScreenScaffold`, `TimeText`, `ListHeader`, and curved `EdgeButton` on Offers and Management screens.
- **Apple Watch (`apps/apple/Watch` — Activity Dual Rings + watchOS 26 Liquid Glass):**
  - Keep `WATCHOS_DEPLOYMENT_TARGET = 11.0`; apply `#available(watchOS 26, *)` Liquid Glass to serve pills, Offers/Management actions, and `Rematch` CTAs with native fallbacks on watchOS 11.
  - Upgrade the live face to Apple-native **Activity Dual Rings (`Gauge`)**: side-by-side circular progress rings (leading cranberry ring for wearer, trailing cobalt ring for opponent) with illuminated fill on the serving ring, 2-serve pips, subtle server-tinted `.containerBackground` wash, comfortable top-right clock safe margin, floating Liquid Glass serve/match-point pill, `ContainerRelativeShape()` switch-hands edge wave, and rounded-square **Championship Shimmer & Rim Sweep** victory cue.
  - Upgrade Offers to `NavigationStack` + `List` and live ↔ management navigation to `TabView(.verticalPage)` while preserving all existing touch, hold-to-undo, and accidental-input guards.

### Out of Scope

- iPhone Dynamic Island & Lock Screen Live Activity (`ActivityKit` Widget Extension, new App ID, and CI provisioning profile) — planned as a dedicated follow-up change once this visual redesign ships.
- Dark Mode styling on the React web dashboard (`apps/web`) — web continues consuming the light tokens unchanged.
- Recapturing public `/about` showcase screenshots (`apps/web/src/pages/about/assets/`) — deferred until updated builds are verified on emulator, simulator, and hardware.
- Backend API or PostgreSQL schema changes — none required.

## Affected Surfaces

- **Design Tokens & Docs (`design/uchiva`, `DESIGN.md`):** Additive dark palette in `tokens.json` + generator updates; updated design system documentation.
- **Android Phone & Wear OS (`apps/android/mobile`, `apps/android/wear`, `apps/android/shared`):** Generated dark tokens, bundled OFL fonts, Material 3 shell/sheets/scoreboard/stats polish, Wear OS Dual-Arc Illuminated Dome live face and dark tonal Wear M3 chrome.
- **iPhone & Apple Watch (`apps/apple/iPhone`, `apps/apple/Watch`, `apps/apple/Sources/UchivaCore`):** Generated dark tokens, bundled OFL fonts, adaptive light/dark color system, per-tab `NavigationStack`, iOS 26 / watchOS 26 Liquid Glass helpers with iOS 18 / watchOS 11 fallbacks, Activity Dual Rings watch face, and `TabView(.verticalPage)` management navigation.
- **Web (`apps/web`):** Regenerated CSS token file remains backwards-compatible with existing light custom properties; no web UI rewrite.
- **Backend (`apps/backend`):** Unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-navigation`: Align Android phone navigation requirements with iPhone's bottom-tab navigation and discoverable account menu instead of requiring a legacy hamburger menu on Android.
- `product-identity`: Extend the Uchiva Design System across native phones and watches with first-class Light and Dark Mode palettes, Barlow Condensed + Plus Jakarta Sans display/score typography, native Material 3 and iOS/watchOS 26 Liquid Glass surfaces, and the Championship Shimmer & Rim Sweep victory celebration.
- `watch-game-scoreboard`: Reflect hardware-native watch layouts—Wear OS Dual-Arc Illuminated Dome (wearer top hemisphere, opponent bottom hemisphere, flat matte tonal serving highlight, generous circular chord inset) and Apple Watch Activity Dual Rings (wearer leading left ring, opponent trailing right ring, server ring fill, watchOS 26 Liquid Glass controls)—while preserving all scoring gestures, haptics, accessibility, and reconciliation contracts.

## Impact

- Eliminates the "ported web app" look on Android and navigation/Liquid Glass conflicts on iPhone while introducing cohesive Light and Dark Mode across both phone platforms.
- Makes the live phone scoreboard faster and safer to use one-handed at the table (whole-card scoring targets, overflow menu for destructive actions, unified copy).
- Gives Wear OS (round) and Apple Watch (rounded-square) distinct, hardware-authentic sports instrument designs that share Uchiva's color, typography, serve-pip, and match-progress vocabulary.
