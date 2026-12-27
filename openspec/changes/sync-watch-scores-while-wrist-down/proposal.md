# Proposal

## Why

When a player lowers their wrist or is not actively looking at their watch during a rally, **neither Wear OS nor Apple Watch syncs opponent score changes**:

- **Apple Watch (`UchivaWatchApp.swift`, `WatchStore.swift`, `PhoneWatchBridge.swift`):** `UchivaWatchApp` binds `store.run()` and `store.deactivate()` directly to `interactive` (`phase == .active && !dimmed`). The moment the wrist lowers (`isLuminanceReduced == true`), `WatchStore` sets `active = false` and ignores every incoming `WatchHint`. Worse, `PhoneWatchBridge` only sends a bare `{ account, game, revision }` hint via `WCSession.updateApplicationContext` without the updated `WatchSnapshot`, forcing a full BLE → iPhone → HTTPS → BLE round trip after wrist-raise.
- **Wear OS (`WatchScoreboardState.kt`, `MainActivity.kt`, `WatchScoreboardBridge.kt`):** `WatchScoreboardState` explicitly skips `readPhone()` whenever `ambient == true`, `MainActivity.onStop()` removes the `MessageClient` listener, and `WatchScoreboardBridge` only sends an empty `byteArrayOf()` ping over `MessageClient` (no snapshot payload and no durable `DataClient` `DataItem` or background `WearableListenerService`).

In real matches—especially **two-watch scoring**—this creates a frustrating failure loop: the opponent records a point while your wrist is down, your watch keeps showing the old score and stale `historyVersion`, you raise your wrist and tap immediately before the wake-fetch completes, and the server rejects your point (`409 STALE_GAME_HISTORY`) with a rollback rattle.

## What Changes

- **Push Full Compact `WatchSnapshot` from Phone to Watch on Every Remote Revision (`apps/apple/iPhone`, `apps/android/mobile`):**
  - **iPhone → Apple Watch:** When `PhoneWatchBridge` receives an SSE `changed(revision)` event (or phone-side mutation) for the watch's observed game, fetch the compact `WatchSnapshot` (~600B) on iPhone and embed it in `WatchHint` via `WCSession.updateApplicationContext` (plus immediate `sendMessageData` when reachable).
  - **Android Phone → Wear OS:** When `WatchScoreboardBridge` receives an SSE `Changed` event (or phone-side mutation) for a subscribed watch game, fetch the compact `WatchSnapshot` and push it to the watch via both `MessageClient` (`/snapshot-push`) and durable `DataClient.putDataItem` (`/live-snapshot`) so updates survive ambient mode, wrist-down, and transient link pauses.
- **Decouple Live Sync from Wrist-Down / Ambient Display State (`apps/apple/Watch`, `apps/android/wear`):**
  - **Apple Watch:** Separate display/touch interactivity (`interactive = phase == .active && !dimmed`, which gates gestures, haptics, and victory animations) from live snapshot ingestion. Apply incoming `WatchHint.snapshot` payloads immediately even while `dimmed == true` or `.inactive`, silently updating the displayed Always-On score and `historyVersion` so wrist-raise is instant (0 ms).
  - **Wear OS:** Add a lightweight `WatchSnapshotListenerService` (`WearableListenerService`) / `DataClient` observer and allow `WatchScoreboardState` to apply pushed snapshots while `ambient == true` (updating the ambient OLED score and `historyVersion` silently without playing haptics or victory animations while dimmed).
- **Wake-Sync Freshness Indicator & Two-Watch Stale-Claim Guard (`apps/apple/Watch`, `apps/android/wear`):**
  - Track snapshot freshness (`reconcilingOnWake` + subtle visual sync indicator on the live pill / dimmed face) when a watch wakes after a missed push (for example, when an iPhone was locked in a pocket and paused SSE).
  - In **two-watch mode**, if a wake-reconciliation read is actively in flight right after wrist-raise and the player taps immediately, buffer/gate the tap briefly (bounded, e.g., up to 1.2s) until the wake snapshot settles: if the score did **not** change, dispatch the claim immediately with zero lost taps; if the opponent **did** score while wrist-down, update the displayed score immediately and play a gentle sync notice rather than submitting a doomed stale `expectedSequence` claim.

### Out of Scope

- Direct watch-to-internet HTTP/SSE networking without the paired phone (credentials stay strictly in Android Keystore / iOS Keychain).
- Adding HealthKit `HKWorkoutSession` or APNs silent-push infrastructure for pocket-locked iPhone wakeups (documented transparently as a future optional enhancement if needed).
- Changing backend scoring rules, conflict semantics, or database schema.

## Affected Surfaces

- **iPhone & Apple Watch (`apps/apple`):** `Sources/UchivaCore/WatchProtocol.swift`, `iPhone/Watch/PhoneWatchBridge.swift`, `Watch/UchivaWatchApp.swift`, `Watch/WatchLink.swift`, `Watch/WatchStore.swift`, `Watch/WatchGameView.swift`.
- **Android Phone & Wear OS (`apps/android`):** `shared/.../WatchScoreboardProtocol.kt`, `mobile/.../WatchScoreboardBridge.kt`, `wear/.../MainActivity.kt`, `wear/.../ScoreboardPhoneClient.kt`, new `wear/.../WatchSnapshotListenerService.kt` (and `AndroidManifest.xml`), `wear/.../WatchScoreboardState.kt`, `wear/.../WatchScoreboard.kt`.
- **Backend (`apps/backend`):** No changes (reuses existing compact `GET /api/competitions/:id/games/:gameId/scoreboard`).
- **Web (`apps/web`):** No changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `watch-game-scoreboard`: Continuously deliver and apply authoritative game snapshots to Wear OS and Apple Watch while the wrist is lowered or the screen is dimmed/ambient, and protect against stale-revision taps during residual wake reconciliation.

## Impact

- Reduces wrist-raise score freshness latency from **500–2,000 ms** to **0 ms** whenever the paired phone receives live competition events.
- Eliminates avoidable `409` rollbacks caused by tapping on a stale score right after turning the wrist.
- Keeps the Always-On / ambient display continuously accurate during live play while preserving battery-safe silent updates (zero haptics or scoring input while dimmed).
- Fully backwards-compatible with older watch and phone builds (embedded `snapshot` in `WatchHint` and `snapshot-push` / `DataItem` are strictly additive).
