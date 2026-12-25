# Tasks

## 1. Shared Tokens, Fonts & Docs (`design/uchiva`, `DESIGN.md`)

- [ ] 1.1 Extend `design/uchiva/tokens.json` and `design/uchiva/generate.mjs` with the Dark Mode palette (`dark`, `darkPlayerTints`, flat matte watch serving colors) and regenerate `UchivaTokens.kt`, `UchivaTokens.swift`, and `uchiva-tokens.css`; verify with `npm run check:tokens`.
- [ ] 1.2 Download and bundle SIL OFL fonts (**Barlow Condensed** SemiBold/Bold and **Plus Jakarta Sans** SemiBold/Bold) in Android (`apps/android/mobile/src/main/res/font`, `apps/android/wear/src/main/res/font`) and Apple (`apps/apple/iPhone/Fonts`, `apps/apple/Watch/Fonts` + `UIAppFonts` in `iPhone.plist`/`Watch.plist` and Xcode project references).
- [ ] 1.3 Add shared deterministic 2-serve turn indicator helper (`servesRemainingInTurn` / match-point helper) in Android `GameRules.kt` and Apple `ScoringRules.swift` with unit tests.

## 2. Android Phone (`apps/android/mobile`)

- [ ] 2.1 Upgrade `UchivaTheme.kt` and `MainActivity.kt` with full Light + Dark Material 3 `ColorScheme`s, stepped `surfaceContainer*` tonal roles, `UchivaThemeColors` `CompositionLocal`, `BarlowCondensed` / `PlusJakartaSans` typography roles, and dynamic edge-to-edge system bar appearance.
- [ ] 2.2 Refactor `UchivaScreen.kt`: replace the persistent dark header bar, hamburger menu, and global `verticalScroll` with per-destination Material 3 `TopAppBar` navigation, account menu avatar action, proper `errorContainer` banners, and floating invitation banner.
- [ ] 2.3 Upgrade `CompetitionScreens.kt`, `Directory.kt`, and `Registration.kt` / Sign-in: add `LazyColumn` + `PullToRefreshBox`, `ExtendedFloatingActionButton` + `ModalBottomSheet` for competition creation and game setup, avatar stacks on competition cards, distinct Google/Apple sign-in buttons, and dark-ready styling.
- [ ] 2.4 Redesign `CompetitionScoreboard.kt` and `ScoreboardHistory.kt`: Option A header (`Live · clock` pill + bold `Maya vs Alex` + smaller competition subtitle), whole-card tap-to-score with `+1` pill, haptics, and `AnimatedContent` score transitions, balanced Undo/Redo pill pair, TopAppBar overflow (`⋮`) for mode switch / takeover / `Abandon game`, **Championship Shimmer & Rim Sweep** victory animation, and unified copy (`Live`, `Rally history`).
- [ ] 2.5 Update `StatsScreen.kt`, `RallyProgression.kt`, and `WinTrends.kt` for dark-mode chart tokens, `TopAppBar` navigation, and stepped M3 card contrast.

## 3. Wear OS (`apps/android/wear`)

- [ ] 3.1 Update `wear/ui/theme/UchivaTheme.kt` to dark navy tonal `surfaceContainer` tokens (`#203457` / `#2A426B`) and bundle `BarlowCondensed` / `PlusJakartaSans` typography.
- [ ] 3.2 Redesign `WatchScoreboard.kt` live face to **Dual-Arc Illuminated Dome (Finish 1 — Flat Matte M3 Tonal)**: left cranberry & right cobalt bezel arcs, concentric flat matte hemispheres (`#742039` / `#1D3B6E` vs `#131F36`, zero gradients) with generous horizontal chord inset so names and scores sit cleanly inside the circular rim, 2-serve pips, equator serve/match-point pill, curved `TimeText` & bottom hint, and OLED ambient outline mode.
- [ ] 3.3 Upgrade Wear Offers and Management screens with `ScreenScaffold`, `TimeText`, `ListHeader`, dark tonal `ScoreButton`s, and curved `EdgeButton`, and replace `victoryCue` in `ScoreboardCues.kt` with the circular **Championship Shimmer & Rim Sweep** animation.

## 4. iPhone (`apps/apple/iPhone`)

- [ ] 4.1 Add adaptive light/dark `Color` helpers in `UchivaColor.swift`, font helpers (`BarlowCondensed` / `PlusJakartaSans`), and `#available(iOS 26, *)` Liquid Glass helpers (`UchivaGlass.swift`) with iOS 18 `.ultraThinMaterial` / bordered fallbacks; remove `.preferredColorScheme(.light)` from `UchivaApp.swift`.
- [ ] 4.2 Refactor `Dashboard.swift` to per-tab `NavigationStack` with `.large` titles, remove forced opaque `.toolbarBackground` overrides so iOS 26 Liquid Glass bars and Tab Bar work natively, and upgrade `invitationNotice` to a floating Liquid Glass banner.
- [ ] 4.3 Redesign `GameScoreboard.swift`: Liquid Glass `Live · clock` center pill + bold `Maya vs Alex` hero + smaller competition subtitle, opaque high-contrast whole-card tap-to-score panels with haptics and `.contentTransition(.numericText())`, `GlassEffectContainer` Undo/Redo capsule pair, top-bar `⋯` overflow menu, **Championship Shimmer & Rim Sweep** winner celebration, and unified `Live` / `Rally history` copy.
- [ ] 4.4 Polish `UchivaApp.swift` (Sign-in hero lockup), `CompetitionViews.swift` (`PlayerAvatar`s on roster/game rows, adaptive colors), `PlayersView.swift`, and `StatsView.swift` / `RallyProgression.swift` / `WinTrends.swift` (localized `rally.at` timestamps + dark-mode chart tokens).

## 5. Apple Watch (`apps/apple/Watch`)

- [ ] 5.1 Redesign `WatchGameView.swift` live face to **Activity Dual Rings (`Gauge`)** with leading cranberry ring (wearer) and trailing cobalt ring (opponent), illuminated server ring fill, 2-serve pips, `.containerBackground` server-tinted wash, generous top-right clock safe margin, floating watchOS 26 Liquid Glass serve/status pill, and dimmed Always-On ring outline mode.
- [ ] 5.2 Upgrade `UchivaWatchApp.swift` Offers to `NavigationStack` + `List` with `#available(watchOS 26, *)` `.buttonStyle(.glassProminent)` / `.buttonStyle(.glass)` buttons, migrate live ↔ management to `TabView(.verticalPage)` while preserving accidental-input and 8s auto-return guards, and update `WatchEffects.swift` to `ContainerRelativeShape()` switch-hands wave + rounded-square **Championship Shimmer & Rim Sweep** victory animation.

## 6. Verification

- [ ] 6.1 Run `npm run check` (including `npm run check:tokens`) at repository root.
- [ ] 6.2 Run Android Gradle unit tests, debug APKs, and lint: `(cd apps/android && ./gradlew :shared:test :mobile:testDebugUnitTest :wear:testDebugUnitTest :mobile:assembleDebug :wear:assembleDebug :mobile:lintDebug :wear:lintDebug)`.
- [ ] 6.3 Run Swift package tests (`swift test --package-path apps/apple`) and verify Apple Xcode 26 CI build (`apps/apple/check.sh`) across iPhone and Apple Watch targets.
- [ ] 6.4 Perform end-to-end visual and Light/Dark Mode check on Android emulator + Wear OS emulator and iPhone + Apple Watch simulators (and confirm deferred showcase screenshot follow-up).
