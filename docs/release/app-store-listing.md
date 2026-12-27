# Apple App Store listing

| Field            | Value                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Name             | Uchiva - Play. Score. Achieve.                                                              |
| Subtitle         | Table tennis live scoreboard                                                                |
| Bundle IDs       | `dev.vhonta.uchiva.ios` (iPhone & iPad) · `dev.vhonta.uchiva.ios.watchkitapp` (Apple Watch) |
| Primary category | Sports                                                                                      |
| Price            | Free                                                                                        |
| Support email    | info@vhonta.dev                                                                             |
| Support URL      | https://uchiva.vhonta.dev/about                                                             |
| Account deletion | https://uchiva.vhonta.dev/delete-account                                                    |
| Privacy policy   | https://uchiva.vhonta.dev/privacy                                                           |

Use the same support address on the public pages and verify all URLs before submitting in App Store Connect. [Privacy publication instructions](privacy-policy.md)

## Full description

Uchiva keeps live score and match history for table tennis on iPhone, iPad, and Apple Watch.

Run competitions with friends, guest players, and operators. Play games to 11 or 21 points, track the next server, undo or redo anytime, and start a rematch or pick your next opponent right away.

Apple Watch:
• Tap for your point, swipe left for your opponent’s, or hold to undo
• Start matches and switch opponents straight from your wrist
• Silent wrist-down score sync, two-watch scoring, and switch-hands prompts

iPhone & iPad:
• Full-screen Courtside mode with screen lock and quick undo
• Lock Screen and Dynamic Island Live Activities on iPhone
• Friends-only live scoreboards, head-to-head stats, weekly trends, and rally-by-rally charts
• Light and Dark Mode support

Uchiva is free and open source. Sign in with Apple or Google to request your player profile and start playing.

## Release notes (2026.12.27)

- **Start Matches from Apple Watch:** Browse your open competition roster, switch opponents, and start the next match right from your wrist without pulling out your iPhone.
- **Wrist-Down Live Watch Sync:** Scores now sync silently to Apple Watch while your wrist is lowered, so the latest score is waiting the moment you raise your wrist.
- **Dynamic Island & Lock Screen Live Activities:** Follow live scores from the Lock Screen and Dynamic Island, with a new Live Activities preference that automatically stays out of the way on Apple Watch while you play.
- **iPad & Courtside Mode:** Uchiva now supports iPad alongside a dedicated full-screen landscape Courtside scoreboard with screen stay-awake and hold-to-unlock protection.
- **Operators & Guest Players:** Add guest players to competitions and score matches for others—or play and score as an operator—across iPhone, iPad, and Apple Watch.
- **Refreshed Design & Dark Mode:** Adaptive Light and Dark themes, updated typography, serve-turn and match-point indicators, Liquid Glass polish, and larger, easier-to-read Apple Watch score cards.
- **Friends-Only Match Visibility:** Spectating live matches and viewing game history are now limited to accepted friends.

## Assets

Ready-to-upload visuals for **Uchiva** (`dev.vhonta.uchiva.ios`) and its embedded **Apple Watch** companion (`dev.vhonta.uchiva.ios.watchkitapp`).

The Xcode project targets **iPhone & iPad** (`TARGETED_DEVICE_FAMILY = "1,2"`, `SUPPORTS_MACCATALYST = NO`) and **Apple Watch** (`TARGETED_DEVICE_FAMILY = 4`).

All PNG files are flattened **24-bit RGB without alpha transparency** (`8-bit/color RGB`), matching [App Store Connect screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications). All screens use fictional players (`Maya`, `Alex`, `Sam`, `Nina`).

### App icon

- [App Store icon](assets/app-store/app-icon-1024.png) — `1024 × 1024` RGB PNG (matches the bundled icon in `apps/apple/iPhone/Assets.xcassets/AppIcon.appiconset/uchiva-app-icon.png` and `apps/apple/Watch/Assets.xcassets/AppIcon.appiconset/uchiva-app-icon.png`)

### iPhone — Dynamic Island medium (6.3", required primary slot)

Dimensions: **`1206 × 2622` px** (portrait, 24-bit RGB PNG, no alpha).

1. [Live scoreboard](assets/app-store/iphone-6.3/01-live-scoreboard.png) — Live score, next server indicator, undo/redo controls, and two-watch scoring
2. [Apple Watch companion](assets/app-store/iphone-6.3/02-apple-watch-companion.png) — Paired iPhone and Apple Watch showing synced live play
3. [Competitions](assets/app-store/iphone-6.3/03-competitions.png) — Friday Table Tennis competition with live game, roster win totals, and match history
4. [Head-to-head stats](assets/app-store/iphone-6.3/04-head-to-head-stats.png) — Opponent comparison, point share, recent form, and weekly win trends
5. [Rally progression](assets/app-store/iphone-6.3/05-rally-progression.png) — Signed lead-margin chart, rally scrubber, and key turning points

### iPhone — Face ID large (6.5", default fallback large slot)

Dimensions: **`1284 × 2778` px** (portrait, 24-bit RGB PNG, no alpha).

1. [Live scoreboard](assets/app-store/iphone-6.5/01-live-scoreboard.png)
2. [Apple Watch companion](assets/app-store/iphone-6.5/02-apple-watch-companion.png)
3. [Competitions](assets/app-store/iphone-6.5/03-competitions.png)
4. [Head-to-head stats](assets/app-store/iphone-6.5/04-head-to-head-stats.png)
5. [Rally progression](assets/app-store/iphone-6.5/05-rally-progression.png)

### iPhone — Dynamic Island large (6.9", optional / alternate large slot)

Dimensions: **`1320 × 2868` px** (portrait, 24-bit RGB PNG, no alpha).

1. [Live scoreboard](assets/app-store/iphone-6.9/01-live-scoreboard.png)
2. [Apple Watch companion](assets/app-store/iphone-6.9/02-apple-watch-companion.png)
3. [Competitions](assets/app-store/iphone-6.9/03-competitions.png)
4. [Head-to-head stats](assets/app-store/iphone-6.9/04-head-to-head-stats.png)
5. [Rally progression](assets/app-store/iphone-6.9/05-rally-progression.png)

### iPad — 13-inch display (required for universal iPhone + iPad)

Dimensions: **`2064 × 2752` px** (3:4 portrait, 24-bit RGB PNG, no alpha). App Store Connect scales this set automatically for 11-inch, 10.9-inch, and iPad mini displays.

1. [Live scoreboard](assets/app-store/ipad-13/01-live-scoreboard.png) — Live score, next server indicator, undo/redo controls, and rally history
2. [Courtside mode](assets/app-store/ipad-13/02-courtside-mode.png) — Full-screen courtside scoreboard with screen lock, swap sides, and instant undo
3. [Competitions](assets/app-store/ipad-13/03-competitions.png) — Friday Table Tennis competition with live game, roster win totals, and match history
4. [Head-to-head stats](assets/app-store/ipad-13/04-head-to-head-stats.png) — Opponent comparison, point share, recent form, and weekly win trends
5. [Rally progression](assets/app-store/ipad-13/05-rally-progression.png) — Signed lead-margin chart, rally scrubber, and key turning points

### Apple Watch — Series 10 / 11 / 12 (required for watchOS companion)

Dimensions: **`416 × 496` px** (portrait, 24-bit RGB PNG, no alpha, UI-only with no external bezel or promotional copy). Use this same watch size consistently across all localizations in App Store Connect.

1. [Live scoreboard](assets/app-store/watch/01-live-scoreboard.png) — Active match (`Maya 8 – 6 Alex`) with cranberry next-server highlight and touch scoring cue
2. [Switch hands cue](assets/app-store/watch/02-switch-hands.png) — Perimeter wave cue signaling players to switch hands
3. [Victory and next match](assets/app-store/watch/03-rematch.png) — Maya wins `11 – 8` with `Rematch` and `Next opponent` actions

## Regenerating assets

All Apple App Store and Google Play visuals are generated together from `design/uchiva/tokens.json` and the checked-in app captures:

```sh
node design/uchiva/store-visuals.mjs
```

### Capture provenance & simulator recapture

- The iPhone and Apple Watch live scoreboards and the Apple Watch final score use direct Xcode simulator captures (`iphone-scoreboard.png`, `apple-watch-scoreboard.png`, and `apple-watch-rematch.png` in `apps/web/src/pages/about/assets/`), flattened to opaque 24-bit RGB.
- The iPhone Competitions, Head-to-head stats, and Rally progression screens, the Apple Watch Switch-hands screen, and the iPad 13" screens are SwiftUI-faithful renders matching `apps/apple/iPhone/` and `apps/apple/Watch/` using the same fictional 28-game Maya & Alex fixture.
- If you want to swap in direct Xcode simulator captures later, boot paired iPhone 16 Pro (`1206 × 2622`) and Apple Watch Series 10 (`416 × 496`) simulators with fictional players and run:

```sh
xcrun simctl io booted screenshot iphone-scoreboard.png
xcrun simctl io <WATCH_UDID> screenshot apple-watch-scoreboard.png
```

Capture the finished watch match as `apple-watch-rematch.png` with `Rematch` and `Next opponent` visible. Place the captures in `apps/web/src/pages/about/assets/` and rerun `node design/uchiva/store-visuals.mjs` to rebuild all framed slides and RGB exports.
