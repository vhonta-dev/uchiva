# Tasks

## 1. Apple Watch & iPhone Wrist-Down Push Sync (`apps/apple`)

- [x] 1.1 Extend `WatchHint` in `apps/apple/Sources/UchivaCore/WatchProtocol.swift` with optional `snapshot: WatchSnapshot?` (backwards-compatible decoding) and add unit tests in `apps/apple/Tests/UchivaCoreTests/WatchTests.swift`.
- [x] 1.2 Update `apps/apple/iPhone/Watch/PhoneWatchBridge.swift` so SSE `.changed`/newer `.ready` events (and watch mutations) fetch the compact `WatchSnapshot` (single-flight coalesced) and push it to Apple Watch via `WCSession.updateApplicationContext` plus immediate `sendMessageData` when reachable.
- [x] 1.3 Refactor `apps/apple/Watch/UchivaWatchApp.swift`, `WatchLink.swift`, and `WatchStore.swift` to decouple incoming snapshot sync from `interactive` (`isLuminanceReduced`), silently applying pushed snapshots while dimmed without haptics/animations, and implementing `reconcilingOnWake` + bounded two-watch wake-tap buffering.
- [x] 1.4 Update `apps/apple/Watch/WatchGameView.swift` to reflect the calm `Syncing…` wake status pill and subtle dimmed freshness indicator when a snapshot updates in Always On mode.
- [x] 1.5 Add unit tests in `apps/apple/iPhoneTests/PhoneWatchBridgeTests.swift` and `WatchTests.swift` covering embedded snapshot hints, silent dimmed application, stale-revision rejection protection, and wake-tap buffering.

## 2. Wear OS & Android Phone Ambient Push Sync (`apps/android`)

- [x] 2.1 Add `snapshotPush` and `liveSnapshotDataPath` protocol constants in `apps/android/shared/src/main/kotlin/dev/vhonta/uchiva/shared/scoreboard/WatchScoreboardProtocol.kt`.
- [x] 2.2 Update `apps/android/mobile/src/main/java/dev/vhonta/uchiva/mobile/data/watch/WatchScoreboardBridge.kt` to fetch compact `WatchSnapshot` on SSE `Changed`/newer `Ready` (coalesced) and push it via both `MessageClient` (`snapshotPush`) and `DataClient.putDataItem` (`liveSnapshotDataPath`), clearing the DataItem on sign-out or game end.
- [x] 2.3 Add `WatchSnapshotListenerService` (`WearableListenerService`) and manifest intent filters in `apps/android/wear/` plus a process-level snapshot bus read by `WatchScoreboardState`.
- [x] 2.4 Update `apps/android/wear/src/main/java/dev/vhonta/uchiva/wear/ui/WatchScoreboardState.kt` and `WatchScoreboard.kt` to ingest pushed snapshots continuously during `ambient == true` (silently, no haptics/scoring while ambient) and add the `reconcilingOnWake` status pill and bounded two-watch wake-tap buffer.
- [x] 2.5 Add unit tests in `apps/android/shared/src/test/` and verify Wear OS unit test suite passes.

## 3. Cross-Platform Verification

- [x] 3.1 Run `swift test --package-path apps/apple`, `bash apps/apple/check.sh`, and `(cd apps/android && ./gradlew :mobile:testDebugUnitTest :wear:testDebugUnitTest :mobile:assembleDebug :wear:assembleDebug :mobile:lintDebug :wear:lintDebug)`.
- [ ] 3.2 End-to-end two-watch verification (Wear OS + Apple Watch or paired phones): lower Player A's wrist into dimmed/ambient mode, record a point for Player B from another device, verify Player A's watch updates silently while wrist-down, raise Player A's wrist and immediately tap a point, and confirm Player A's point saves on the first attempt with zero `409` rollback.
