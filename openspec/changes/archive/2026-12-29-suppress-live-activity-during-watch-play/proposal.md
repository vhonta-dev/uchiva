# Proposal

## Why

When an iPhone player opens or starts a live non-courtside game, `LiveActivityManager` automatically starts an iOS `Activity<UchivaLiveActivityAttributes>` for the Lock Screen and Dynamic Island. Beginning with watchOS 11, Apple automatically mirrors every active iPhone Live Activity into the paired Apple Watch Smart Stack and auto-launches that panel over the watch screen whenever the wearer lowers and raises their wrist.

Because Apple provides no `ActivityKit` modifier to exclude a Live Activity from Apple Watch mirroring while keeping it active on iPhone, players actively scoring on `UchivaWatch` are repeatedly interrupted: the mirrored Smart Stack Live Activity panel pops over and hides the native watch scoreboard between rallies, forcing the wearer to dismiss it before they can score.

## What Changes

- **Automatic Live Activity suppression during active Apple Watch play (`apps/apple/iPhone`):**
  - Track watch-active match sessions in `PhoneWatchBridge` whenever the paired Apple Watch requests `.snapshot` or submits `.command` for a game (and clear suppression when the watch explicitly notifies it left the game or after an idle/session boundary).
  - Update `LiveActivityManager` to immediately end (`.immediate`) and suppress starting or updating any iOS Live Activity for a game while the paired Apple Watch is actively scoring or following that match under the default `auto` policy.
  - Ensure `CompetitionStore` and `GameScoreboard` sync paths respect watch suppression so subsequent SSE updates or phone views never resurrect a dismissed Live Activity while the watch is playing that game.
- **Explicit iPhone Live Activity preference (`apps/apple/iPhone`):**
  - Add a persisted `LiveActivityPreference` setting (`auto` — "Off while using Apple Watch" [default], `always` — "Always on", `off` — "Off") accessible from the iPhone account menu in `Dashboard.swift`.
  - Include concise helper copy noting that watchOS mirrors iPhone Live Activities into the Smart Stack when enabled.
- **Apple Watch session signal & Always-On metadata (`apps/apple/Watch`, `apps/apple/Sources/UchivaCore`):**
  - Extend `WatchProtocol` with a lightweight, backwards-compatible watch session notice (when opening or leaving a game on Apple Watch) so iPhone knows immediately when to suppress or release Live Activity suppression.
  - Explicitly declare `WKSupportsAlwaysOnDisplay = true` in `apps/apple/Configuration/Watch.plist`.

### Out of Scope

- Replacing the iPhone Lock Screen / Dynamic Island Live Activity when playing without an Apple Watch (iPhone-only players continue receiving Live Activities automatically under `auto`).
- Adding HealthKit `HKWorkoutSession` permissions to keep the watch app frontmost (kept out of scope to avoid unnecessary fitness/health permission prompts).
- Wear OS Ongoing Activity behavior (Wear OS Ongoing Activity surfaces the native Wear scoreboard itself rather than hiding it).

## Affected Surfaces

- **iPhone (`apps/apple/iPhone`):** `LiveActivityManager.swift`, `PhoneWatchBridge.swift`, `Dashboard.swift`, `CompetitionStore.swift`, `GameScoreboard.swift`, and `iPhoneTests/`.
- **Apple Watch & Shared Swift Core (`apps/apple/Watch`, `apps/apple/Sources/UchivaCore`):** `WatchProtocol.swift`, `WatchStore.swift`, `WatchLink.swift`, and `Configuration/Watch.plist`.
- **Android / Wear OS (`apps/android`):** No changes.
- **Web (`apps/web`):** No changes.
- **Backend (`apps/backend`):** No changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `watch-game-scoreboard`: Suppress mirrored iPhone Live Activities while the paired Apple Watch is actively displaying or scoring a live match, and provide an explicit iPhone preference to control Live Activity behavior.

## Impact

- Eliminates the watchOS Smart Stack Live Activity panel from popping over and hiding `UchivaWatch` between rallies.
- Preserves full iPhone Dynamic Island and Lock Screen Live Activity support for players without a paired Apple Watch or when scoring strictly on iPhone.
- Strictly client-side within `apps/apple` with zero backend API, database, or protocol-breaking changes.
