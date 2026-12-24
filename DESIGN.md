# Uchiva design system

## Overview

Uchiva should feel like a premium scoring instrument at the table. The scoreboard is the visual anchor during play, with stable, large scores and an immediately recognizable next server. Competition and analysis screens use quieter surfaces and clear hierarchy. Personality is concentrated in meaningful moments, such as a switch-hands cue and a confirmed victory.

The identity is a navy field, an ice-white paddle with a diagonal slice through its blade, and a rose ball. The optically balanced silhouette scales from the watch launcher to the website and store artwork. Its geometry is defined in `design/uchiva/brand.mjs`, which produces the square `mark.svg`, transparent `glyph.svg`, and the platform assets. Run `node design/uchiva/brand.mjs` with `rsvg-convert` installed when changing the mark or its colors. The Play Store feature graphic combines the generated photographic table-tennis backdrop in `design/uchiva/store-background.jpg` with real app screenshots using fictional players. That background was generated with OpenAI image generation, guided by the previous feature graphic. Run `node design/uchiva/store-graphic.mjs` with `rsvg-convert` and `cjpeg` from libjpeg-turbo to rebuild only the feature graphic, or run `node design/uchiva/store-visuals.mjs` (with Chrome/Chromium available) to regenerate the full Apple App Store and Google Play visual packs under `docs/release/assets/`.

## Colors

Use `design/uchiva/tokens.json` as the shared palette and regenerate the CSS, Kotlin and Swift tokens together. Navy and cranberry carry the brand, while the light app surfaces make information readable indoors and in bright conditions. Watches use navy during active play and a low-luminance display in ambient mode.

- Cranberry is the primary action color. Rose is the accent for small marks and watch cues.
- The serving row uses the darker cranberry highlight and an explicit text label.
- Status colors describe the game or competition state. Player identity and game status use independent visual roles.
- Charts use shared cranberry and blue player-series tokens, a neutral zero line, light gridlines, and a distinct rally selection tint. Weekly and monthly win counts use paired bars from a common zero baseline. Rally progression uses signed lead margins with ties at zero, an exact-score scrubber, and a short chronological list of key moments. The ordered rally history remains available for precise scores and times.
- Keep meaningful text readable in disabled, historical and losing-player states. Use text labels and shape as well as color for important distinctions.

## Typography

Use the native platform's legible sans-serif family for interface text. The shared body size is 16. Use proportional medium or semibold headings and clear secondary copy. Scores use heavy tabular numerals, with the largest practical size on each watch. Reserve the same digit positions throughout a game.

## Layout

A live score is the first thing a player should see. Keep scoring controls within easy reach, use the same positions throughout the rally, and place management actions and history in secondary regions. On watches, the wearer is always the upper row. Preserve clear space between the edge of a round display and score content. Forms and lists group related fields and provide a clear primary action, with an explicit route back to play.

## Elevation & Depth

Use flat, quiet surfaces and fine borders for product UI. The public showcase may use restrained shadows to separate actual device screenshots from the background.

## Shapes

Use the shared 8 and 12 radius scale for controls and cards on web. Respect native system shapes on phones and watches. Use circular avatars, labeled status pills and clean stroke-based control icons with consistent optical weight.

## Components

- **Live scoreboard** — Stable score and player positions, an explicit next-server indicator, readable pending or connection feedback, accessible corrections, and a distinct confirmed result state.
- **Match setup** — Clear opponent, target and scoring mode selections, with one primary start action.
- **Competition and player rows** — Compact, scannable information and an obvious next action.
- **Motion** — A brief perimeter wave for switch-hands on watches. A short celebratory sequence only for the confirmed winner. Respect reduced motion, keep interaction available, and distinguish haptic feedback from existing point and error cues.

## Do's and Don'ts

- **Do** retain the navy, cranberry and rose identity across platforms.
- **Do** prioritize player names and scores during play and use accessible semantic controls.
- **Do** verify changes against smaller watch faces, phone widths, desktop layouts and fictional player screenshots.
- **Don't** use decorative effects that obscure scores or interfere with scoring.
- **Don't** use an ambiguous icon as the sole indication of a critical action or state.
