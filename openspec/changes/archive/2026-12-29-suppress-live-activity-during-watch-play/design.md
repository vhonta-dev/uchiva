# Design

## Context

On watchOS 11 and later, iOS `ActivityKit` Live Activities are mirrored automatically by the operating system to the paired Apple Watch's Smart Stack and auto-launched when the wrist lowers and wakes. Apple does not expose a developer API (`supplementalActivityFamilies([])` or similar) to opt an iOS Live Activity out of Apple Watch mirroring while leaving it active on iPhone.

Because Uchiva ships a full native Apple Watch scoring app (`UchivaWatch`), running an iOS Live Activity for the exact same match causes watchOS to cover `UchivaWatch` with a read-only mirrored panel on wrist-raise.

## Goals / Non-Goals

**Goals:**
- Prevent watchOS Smart Stack Live Activities from surfacing over `UchivaWatch` during paired watch play without requiring users to dig into watchOS system settings.
- Preserve iPhone Dynamic Island and Lock Screen Live Activities for iPhone-only play and spectators.
- Give iPhone users an explicit, predictable setting (`Off while using Apple Watch`, `Always on`, `Off`).

**Non-Goals:**
- Introducing HealthKit (`HKWorkoutSession`) or background audio entitlements.
- Changing Android phone or Wear OS behavior (`LiveGameService` Ongoing Activity on Wear OS opens Uchiva's own watch app rather than hiding it).
- Modifying any backend API or PostgreSQL schema.

## Architecture & App Boundaries

### 1. Live Activity Preference & Watch Suppression (`apps/apple/iPhone/LiveActivityManager.swift`)

Introduce a persisted preference stored in `UserDefaults` (`uchiva.liveActivityMode`):

```swift
enum LiveActivityMode: String, CaseIterable, Identifiable {
    case auto   // Default: active on iPhone, automatically suppressed while Apple Watch is on the game
    case always // Always show iPhone Live Activity (even during watch play)
    case off    // Never start iPhone Live Activities
}
```

Track active watch-suppressed games inside `LiveActivityManager` (in-memory on `@MainActor`, with a safety expiry window e.g. 20 minutes refreshed on every watch interaction so a dead/disconnected watch never permanently blocks iPhone Live Activities):

- `setMode(_ mode: LiveActivityMode)`: persists the mode; if `.off`, calls `endAll()`; if `.auto`, immediately ends any Live Activity whose `(competitionId, gameId)` is currently watch-suppressed.
- `markWatchActive(for game: GameReference)`: records `suppressedGames[game] = .now`. Under `.auto`, immediately calls `endGame(game)` with `.immediate` dismissal policy.
- `clearWatchActive(for game: GameReference?)`: removes `game` (or all entries if `nil` on sign-out / account switch) from `suppressedGames`.
- `isSuppressed(_ game: GameReference) -> Bool`:
  - `.off` → `true`
  - `.always` → `false`
  - `.auto` → `true` if `suppressedGames[game]` exists and is within the active watch window (20 minutes).
- Gate both `sync(competition:game:viewerId:)` and `sync(snapshot:)` on `!isSuppressed(ref)` before starting or updating an `Activity<UchivaLiveActivityAttributes>` (and end any matching activity immediately if suppressed).

### 2. Watch-to-iPhone Active Game Signal (`apps/apple/Sources/UchivaCore/WatchProtocol.swift`, `PhoneWatchBridge.swift`, `WatchStore.swift`)

- **Automatic detection (works with existing watches too):**
  - In `PhoneWatchBridge.receive(_:)`, whenever the watch requests `.snapshot` or `.command` for a live game (not finished/abandoned), call `LiveActivityManager.shared.markWatchActive(for: game)`.
  - Whenever `.offers` is requested while the watch has no selected game (or a new optional `selectedGame: GameReference?` field on `WatchRequest` is `nil`), call `LiveActivityManager.shared.clearWatchActive(for: nil)`.
- **Explicit leave notice (additive, backwards-compatible):**
  - When `WatchStore.leave()` is called on Apple Watch, include the cleared selection state in `updateApplicationContext` (alongside `readinessContextKey`) or via the immediate `.offers` request triggered by `leave()`, so `PhoneWatchBridge` clears suppression promptly without adding a new mandatory protocol version bump.
- **Account change & sign-out:**
  - `PhoneWatchBridge.accountChanged()` calls `LiveActivityManager.shared.clearWatchActive(for: nil)` (alongside existing `LiveActivityManager.shared.endAll()` on sign-out).

### 3. iPhone Settings UI (`apps/apple/iPhone/Dashboard.swift`)

- In the existing account menu (`Dashboard.swift`), add a compact `Picker` / submenu for **Live Activities**:
  - `Off on Apple Watch` (`auto`, default)
  - `Always on` (`always`)
  - `Off` (`off`)
- Only emphasize the "Off on Apple Watch" label clearly; keep it clean inside the existing native iOS menu without adding a new top-level tab.

### 4. Watch Configuration (`apps/apple/Configuration/Watch.plist`)

- Explicitly add `<key>WKSupportsAlwaysOnDisplay</key><true/>` to `Watch.plist` so the watch app's Always-On declaration is explicit across watchOS versions.

## Data Ownership & Failure Handling

- **Ownership:** `LiveActivityMode` is local device UI state owned by the iPhone app (`UserDefaults`). Suppression state is ephemeral per iPhone process and re-asserted automatically on every watch `.snapshot` / `.command` request.
- **Failure handling:**
  - If the Apple Watch loses connection or battery dies while a game was suppressed, the 20-minute suppression TTL expires safely (or leaving/starting another match on iPhone clears stale entries) so the user is never stuck without Live Activities later.
  - If an older watch app talks to a newer iPhone app, `.snapshot` and `.command` still trigger `markWatchActive(for:)` automatically.

## Target Mapping

- `apps/apple/Sources/UchivaCore/WatchProtocol.swift`: Optional `selectedGame` context / request metadata if needed.
- `apps/apple/iPhone/LiveActivityManager.swift`: `LiveActivityMode`, `suppressedGames`, gating in `sync(...)`.
- `apps/apple/iPhone/Watch/PhoneWatchBridge.swift`: `markWatchActive` on `.snapshot`/`.command`, `clearWatchActive` on `.offers` / `accountChanged` / `forget`.
- `apps/apple/iPhone/Dashboard.swift`: Account menu Live Activities selector.
- `apps/apple/Configuration/Watch.plist`: Explicit `WKSupportsAlwaysOnDisplay`.
- `apps/apple/iPhoneTests/`: New unit tests covering `auto`, `always`, `off`, TTL expiry, and watch-active suppression.
