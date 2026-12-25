# Uchiva design system

## Overview

Uchiva should feel like a premium scoring instrument at the table. The scoreboard is the visual anchor during play, with stable, large scores and an immediately recognizable next server. Competition and analysis screens use quieter surfaces and clear hierarchy. Personality is concentrated in meaningful moments, such as a switch-hands cue and a confirmed victory.

The identity is a navy field, an ice-white paddle with a diagonal slice through its blade, and a rose ball. The optically balanced silhouette scales from the watch launcher to the website and store artwork. Its geometry is defined in `design/uchiva/brand.mjs`, which produces the square `mark.svg`, transparent `glyph.svg`, and the platform assets. Run `node design/uchiva/brand.mjs` with `rsvg-convert` installed when changing the mark or its colors. The Play Store feature graphic combines the generated photographic table-tennis backdrop in `design/uchiva/store-background.jpg` with real app screenshots using fictional players. That background was generated with OpenAI image generation, guided by the previous feature graphic. Run `node design/uchiva/store-graphic.mjs` with `rsvg-convert` and `cjpeg` from libjpeg-turbo to rebuild only the feature graphic, or run `node design/uchiva/store-visuals.mjs` (with Chrome/Chromium available) to regenerate the full Apple App Store and Google Play visual packs under `docs/release/assets/`.

## Colors

Use `design/uchiva/tokens.json` as the shared palette and regenerate the CSS, Kotlin and Swift tokens together. Navy and cranberry carry the brand across both Light and Dark appearances on native phones, while watches live in a deep dark-navy palette during active play and a low-luminance true-black outline display in ambient / Always-On mode. The web dashboard uses the light tokens.

- **Light Mode (phones & web):** Cool ice-tinted canvas (`#F4F7FC`), crisp white cards (`#FFFFFF`), deep navy ink (`#17243B`), cranberry primary actions (`#AD233D`), rose accents (`#FF5269`), and soft warm/cool player tints (`#FBECEF`, `#EEF4FB`).
- **Dark Mode (Android & iPhone):** Deep navy canvas (`#0E1729`), primary navy surface (`#15243E`), stepped slate-navy elevated cards (`#1B2D4C`, `#22385E`), ice-white ink (`#F4F7FF`), muted steel-blue secondary copy (`#9EB0CC`), vibrant cranberry action (`#E54865`), rose accents (`#FF5E77`), and deep cranberry/cobalt player tints (`#2B1A28`, `#182947`).
- **Watches:** Flat matte cranberry (`#742039`) and cobalt (`#1D3B6E`) serving highlights against deep navy (`#131F36` / `#0A1120`), with dark navy tonal containers (`#203457` / `#2A426B`) for Wear OS action pills—never light-mode pills on a dark watch face.
- Status colors describe the game or competition state (`Open`, `Live`, `Finished`, `Ended`, `Abandoned`). Player identity and game status use independent visual roles.
- Charts use shared cranberry and cobalt player-series tokens (adapted for light and dark contrast), a neutral zero line, light/subtle gridlines, and a distinct rally selection tint. Weekly and monthly win counts use paired bars from a common zero baseline. Rally progression uses signed lead margins with ties at zero, an exact-score scrubber, and a short chronological list of key moments.
- Keep meaningful text readable in disabled, historical, and losing-player states. Use text labels, pips, and shape as well as color for important distinctions.

## Typography

Pair expressive sports-instrument display typography with native platform UI legibility:

- **Scores & Timers:** **Barlow Condensed** (SemiBold / Bold) with tabular numerals (`tnum` / `.monospacedDigit()`), reserving fixed digit widths so scores never jitter and stay large even at `21–19` or on compact watches.
- **Headings & Match Titles:** **Plus Jakarta Sans** (SemiBold / Bold) for match headers (`Maya vs Alex`), competition names, and player names on scoreboards and watches.
- **Interface Body & Controls:** Native system sans-serif (**Roboto** on Android / Wear OS, **SF Pro** on iPhone / Apple Watch) for body text, forms, lists, tabs, and accessibility scaling (`sp` / Dynamic Type). Shared body baseline is 16.

## Layout & Native Platform Idioms

A live score is the first thing a player should see. Keep scoring controls within easy reach, keep player positions stable throughout the game, and tuck management and destructive actions into secondary regions.

- **Android Phone (Material 3):** Surface-tinted `TopAppBar` per screen (section title + account avatar on tabs; back arrow + contextual actions/overflow on detail screens), bottom `NavigationBar`, `PullToRefreshBox` + `LazyColumn`, `ExtendedFloatingActionButton` / `FAB` + `ModalBottomSheet` for creating competitions and starting games, and stepped `surfaceContainer*` tonal elevation.
- **iPhone (SwiftUI + iOS 26 Liquid Glass):** Per-tab `NavigationStack` with `.large` titles, native floating Liquid Glass Tab Bar and circular toolbar controls (`#available(iOS 26, *)` with `.ultraThinMaterial` / bordered fallbacks on iOS 18). Live score cards stay opaque and high-contrast; Liquid Glass belongs on navigation chrome, Undo/Redo pill containers, Rematch/Finish controls, and floating invitation banners.
- **Phone Live Scoreboard Header:** Keep the navigation bar uncluttered with a compact `Live · MM:SS` pill, lead the canvas with bold **`Player A vs Player B`** (`Plus Jakarta Sans`), and show the competition name and rules (`Friday Table Tennis · First to 11`) as quiet secondary text beneath. In single-scorer live mode, the entire player card is tappable to score `+1` (with a subtle `+1 point` pill and haptic confirmation). Move mode switching, takeover, and `Abandon game` into the top-bar overflow menu (`⋮` / `⋯`).
- **Wear OS (Round — Dual-Arc Illuminated Dome):** Left cranberry bezel arc (wearer progress to target) and right cobalt bezel arc (opponent progress) framing concentric **flat matte** hemispheres (zero gradients) that illuminate the active server's half in matte cranberry or cobalt, with generous horizontal chord inset so names and scores sit cleanly inside the circular rim, 2-serve pips, an equator serve/match-point pill, curved `TimeText` and bottom hint, and Wear Material 3 `ScreenScaffold` / `EdgeButton` on Offers & Actions.
- **Apple Watch (Square — Activity Dual Rings + watchOS 26 Liquid Glass):** Full-bleed dark canvas with a subtle server-tinted `.containerBackground` wash, comfortable top-right clock safe-area inset, side-by-side circular progress rings (leading cranberry ring for wearer, trailing cobalt ring for opponent) where the serving ring fills with color and shows 2-serve pips, a floating watchOS 26 Liquid Glass serve/status pill, `NavigationStack` + `List` Offers, and `TabView(.verticalPage)` live ↔ actions navigation.

## Elevation & Depth

- **Web & Android:** Flat, quiet tonal surfaces and subtle hairline borders; no heavy drop shadows on product UI.
- **Apple (iOS 26 / watchOS 26):** System Liquid Glass strictly in the navigation and floating-control layer; solid, high-contrast surfaces for score content.
- **Public showcase:** Restrained shadows to separate device frames from the page background.

## Shapes

Use the shared 8 and 12 radius scale for controls and cards on web. Respect native system shapes on phones and watches (`16dp`–`18dp` rounded cards and full pills on Material 3; system `insetGrouped` / `Continuous` rounded cards and Liquid Glass capsules on iOS; `CircleShape` arcs and concentric domes on round Wear OS; `ContainerRelativeShape()` and circular `Gauge` rings on Apple Watch). Use circular avatars, labeled status pills, and clean stroke-based control icons.

## Components & Motion

- **Live scoreboard** — Stable player positions, unmistakable server highlight + 2-serve pips on watches, readable pending/connection feedback, compact paired Undo/Redo corrections, overflow-protected destructive actions, and a distinct confirmed result state.
- **Match setup** — Modal sheets on phones with clear opponent, target, and scoring-mode selections and one primary start action.
- **Competition and player rows** — Scannable avatar stacks, score-first hierarchy, and clear status pills.
- **Switch-hands cue** — Brief perimeter wave on watches (circular on Wear OS, `ContainerRelativeShape()` on Apple Watch) plus distinct haptic feedback.
- **Victory celebration (Championship Shimmer & Rim Sweep)** — A single luminous cranberry → rose → ice-white perimeter light sweep tracing the winner's card border or watch bezel (circular on Wear OS, `ContainerRelativeShape()` on Apple Watch), paired with a subtle diagonal sheen on phone winner cards and a crisp spring score settle. Respect reduced motion by showing a steady winner highlight without animation.

## Do's and Don'ts

- **Do** retain the navy, cranberry, and rose identity across both Light and Dark Mode.
- **Do** honor each hardware geometry—circular bezel arcs and matte concentric domes on round Wear OS, Activity Dual Rings and full-bleed washes on square Apple Watch.
- **Do** keep Liquid Glass on Apple navigation and floating controls while keeping live score surfaces opaque and crisp.
- **Don't** use glossy radial spotlight gradients, polka-dot/spoke victory bursts, or light-mode pills on dark watch faces.
- **Don't** use decorative effects that obscure scores or interfere with scoring, or ambiguous icons as the sole indicator of a critical action.
