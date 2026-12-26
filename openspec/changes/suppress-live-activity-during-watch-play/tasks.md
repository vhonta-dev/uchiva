# Tasks

## 1. iPhone Live Activity Suppression & Preference (`apps/apple/iPhone`)

- [x] 1.1 Add `LiveActivityMode` (`auto`, `always`, `off`) persistence and watch-active suppression state (`markWatchActive`, `clearWatchActive`, `isSuppressed` with 20-minute TTL) to `apps/apple/iPhone/LiveActivityManager.swift`, gating both `sync(competition:game:viewerId:)` and `sync(snapshot:)`.
- [x] 1.2 Wire `apps/apple/iPhone/Watch/PhoneWatchBridge.swift` to call `LiveActivityManager.shared.markWatchActive(for:)` on live `.snapshot` and `.command` requests, and `clearWatchActive` on `.offers` (when no game is selected on watch), `forget(_:)`, and `accountChanged()`.
- [x] 1.3 Expose the **Live Activities** (`Off on Apple Watch`, `Always on`, `Off`) menu picker in `apps/apple/iPhone/Dashboard.swift`.

## 2. Apple Watch Metadata (`apps/apple/Watch`)

- [x] 2.1 Add explicit `WKSupportsAlwaysOnDisplay = true` to `apps/apple/Configuration/Watch.plist` and verify `WatchStore.leave()` triggers `.offers` promptly to release suppression.

## 3. Verification (`apps/apple`)

- [x] 3.1 Add unit tests in `apps/apple/iPhoneTests/` verifying `LiveActivityMode` transitions (`auto`, `always`, `off`), immediate suppression when watch opens a live game, and suppression release when watch returns to offers or signs out.
- [x] 3.2 Run `swift test --package-path apps/apple` and `bash apps/apple/check.sh` (or Xcode iOS + watchOS simulator builds and iPhone XCTests).
- [ ] 3.3 End-to-end hardware check on a paired iPhone + Apple Watch (watchOS 11+): start a game on iPhone, confirm Live Activity appears on iPhone Lock Screen, open the game on Apple Watch, confirm the Live Activity dismisses immediately and never surfaces over `UchivaWatch` across repeated wrist-down/wrist-raise cycles.
