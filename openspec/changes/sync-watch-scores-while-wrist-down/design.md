# Design

## Context

Both watch platforms currently use a **pull-on-wake** model that halts during wrist-down:
1. **Apple Watch:** `UchivaWatchApp.swift` cancels `store.run()` and calls `store.deactivate()` whenever `isLuminanceReduced == true`. `WatchStore` drops `WatchHint` callbacks when `active == false`, and `PhoneWatchBridge` only sends `{ account, game, revision }` in `updateApplicationContext` without the snapshot body.
2. **Wear OS:** `WatchScoreboardState.kt` skips `readPhone()` whenever `ambient == true`, `MainActivity.onStop()` tears down `MessageClient` listeners, and `WatchScoreboardBridge.kt` sends an empty `byteArrayOf()` ping over `MessageClient` without pushing snapshot bytes or writing a persistent `DataItem`.

As a result, raising the wrist always begins with a stale score and stale `historyVersion`, creating a 500–2,000 ms sync gap during which an eager tap fails with `409 STALE_GAME_HISTORY`.

## Goals / Non-Goals

**Goals:**
- Deliver updated compact `WatchSnapshot` payloads (~600 bytes) from phone to watch on every live revision change so wrist-down / ambient displays update silently in the background.
- Keep wrist-raise score display at **0 ms** whenever the paired phone's live stream is active.
- Eliminate avoidable stale-claim rejections during residual wake reconciliation (e.g., after brief BLE drops or pocket-locked iPhone suspension).
- Preserve all existing offline outbox durability, idempotent action IDs, and silent-when-dimmed battery/haptic guarantees.

**Non-Goals:**
- Direct watch-to-backend networking or storing Firebase/Uchiva tokens on watches.
- Requiring HealthKit `HKWorkoutSession` or APNs silent push in this change (noted transparently below under platform constraints).
- Changing backend API schemas or PostgreSQL queries.

## Contract & Boundary Changes

### 1. Apple Watch & iPhone (`apps/apple`)

- **Backwards-compatible `WatchHint` extension (`Sources/UchivaCore/WatchProtocol.swift`):**
  - Add optional `public let snapshot: WatchSnapshot?` to `WatchHint` (default `nil`). Older watches safely ignore the extra JSON key; newer watches ingest it directly without a round-trip RPC!
  - Add optional `pushSnapshot(_ snapshot: WatchSnapshot)` handling on `WCSession` (`didReceiveMessageData` when reachable + `updateApplicationContext` for guaranteed latest-state background/wrist-down delivery).
- **iPhone Bridge (`iPhone/Watch/PhoneWatchBridge.swift`):**
  - When `observe(_:for:)` receives `.changed(revision)` (or `.ready(revision)` with `revision > lastPublishedRevision[game]`):
    - Fetch `snapshot(game, for: account)` (`GET /api/competitions/:id/games/:gameId/scoreboard`) with single-flight coalescing so rapid bursts only fetch the latest revision.
    - Publish `WatchHint(account: account, game: game, revision: saved.revision, snapshot: saved)` via `link.updateApplicationContext(...)` (always — works while watch is dimmed/inactive!) AND if `link.isReachable`, also push the encoded `WatchHint` via `sendMessageData` (fire-and-forget) for sub-100 ms delivery when awake.
    - Also pass `saved` into `publish(game, revision: saved.revision, snapshot: saved)` after `submit(...)` completes so any phone/watch mutation keeps the context hot.
- **Apple Watch Lifecycle Split (`Watch/UchivaWatchApp.swift`, `Watch/WatchStore.swift`, `Watch/WatchLink.swift`):**
  - Separate **input interactivity** (`interactive = phase == .active && !dimmed`) from **live session sync**:
    - Introduce `store.setInteractive(_ interactive: Bool)` and keep `store.attach()` running while the app scene is mounted (`.active` or `.inactive` Always-On dimmed).
    - When `WatchLink` receives a `WatchHint` (via `didReceiveApplicationContext` or pushed `didReceiveMessageData`) containing `snapshot`:
      - Validate `hint.account == outbox.account` and `saved.matches(selected, account: account)`.
      - Call `apply(saved, account: account, silent: !interactive)` **even when `interactive == false` (`dimmed == true`)**!
      - In `silent` mode: advance `snapshot` (so Always-On Display immediately renders the updated score and `historyVersion` is fresh!), confirm any matching `recentActionIds`, follow rematch/dismissal state transitions safely, **and suppress haptics, switch-hands wave animation, and victory celebration** (`discardEffectsOnRefresh = true` until interactive).
      - Track `lastAmbientSyncAt: Date?` so the Always-On view can optionally show a subtle 1-second calm indicator when an update landed while wrist-down.
    - When `interactive` transitions `false → true` (wrist raise):
      - If a pushed snapshot arrived recently while dimmed (e.g., within the last 10s and no higher-revision hint is pending) and `link.ready`, the screen is already fresh; still kick a lightweight background check if older than threshold or if phone link was unavailable.
      - If a wake reconciliation read IS needed (phone was unreachable, or last sync was stale > 10s, or a higher-revision hint without snapshot arrived), set `reconcilingOnWake = true` until that single `.snapshot` read finishes (bounded timeout 1.5s).

### 2. Wear OS & Android Phone (`apps/android`)

- **Shared Protocol (`apps/android/shared/.../WatchScoreboardProtocol.kt`):**
  - Add constants:
    - `const val snapshotPush = "$path/snapshot-push"` (for immediate `MessageClient` push carrying serialized `WatchSnapshot` JSON bytes)
    - `const val liveSnapshotDataPath = "$path/live-snapshot"` (for durable `DataClient` `PutDataMapRequest` carrying the latest `WatchSnapshot` JSON + `revision` + `updatedAt`)
- **Android Phone Bridge (`apps/android/mobile/.../WatchScoreboardBridge.kt`):**
  - In `subscribe(nodeId, game, revision)`:
    - When `CompetitionEvent.Changed` or newer `CompetitionEvent.Ready` arrives, fetch compact `WatchScoreboardApiClient(token).load(game)` (coalesced per game so bursts don't pile up).
    - Push the resulting `WatchSnapshot` JSON to `nodeId` via:
      1. `messages.sendMessage(nodeId, WatchScoreboardProtocol.snapshotPush, bytes)` (immediate wake delivery), AND
      2. `dataClient.putDataItem(...)` at `WatchScoreboardProtocol.liveSnapshotDataPath` (durable delivery across Wear OS ambient/Doze!).
    - Continue sending `WatchScoreboardProtocol.changed` only as a backwards-compatible fallback if needed for older watches (or gate by watch protocol capability/version).
  - Clear the `live-snapshot` `DataItem` on `clearSubscriptions()` / sign-out / game unavailable.
- **Wear OS Background & Ambient Receiver (`apps/android/wear/`):**
  - Add a lightweight `WearableListenerService` (`WatchSnapshotListenerService`, declared in `AndroidManifest.xml` for `DATA_CHANGED` and `MESSAGE_RECEIVED` on `/ping-pong/scoreboard/v1/`) that forwards incoming `WatchSnapshot` payloads to a process-scoped in-memory `MutableSharedFlow<WatchSnapshot>` (and writes a small latest-snapshot cache if the activity isn't attached yet).
  - In `WatchScoreboardState.kt`:
    - Collect pushed `WatchSnapshot`s continuously even while `ambient == true` (and while `LiveGameService` keeps the process alive)!
    - Add `applyPushedSnapshot(saved: WatchSnapshot)` which validates `saved.game == selected && saved.game.accountId == accountId && saved.revision > currentRevision` and updates `snapshot` + `queue.confirm(...)` **silently while `ambient == true`** (skipping haptics, switch-hands banner, and victory celebration while ambient, while keeping `displayed` and `historyVersion` 100% fresh!).
    - In `MainActivity.onStart()` / `updateAmbient(false)`: if a fresh pushed snapshot already arrived recently and phone link stayed healthy, display immediately with 0 ms wait; if a wake refresh is required, set `reconcilingOnWake = true` until the refresh completes (bounded).

### 3. Two-Watch Wake-Sync Freshness Gate (Both Watches)

When the user exits wrist-down / ambient (`interactive` becomes `true`) and `reconcilingOnWake == true` (meaning the phone may have been suspended/unreachable while wrist-down):
- Display a compact, non-blocking `Syncing…` state in the bottom status pill while the wake read is in flight.
- **For two-watch mode (`scoringMode == .twoWatch`):**
  - If the wearer taps/swipes while `reconcilingOnWake == true` (within the bounded wake window, max 1,200 ms):
    - Hold the gesture intent briefly (`pendingWakeTap`) instead of firing immediately against a potentially stale `historyVersion`.
    - When the wake snapshot arrives:
      - If `saved.historyVersion == preWakeHistoryVersion` (nobody scored while wrist-down) and the game is still live & scorable → **dispatch the held point immediately!** (Zero lost taps, feels instantaneous.)
      - If `saved.historyVersion != preWakeHistoryVersion` (the opponent DID score while wrist-down) → **discard the held tap**, render the newly synced score immediately, and show brief feedback (`Score updated`) with a subtle neutral nudge instead of a harsh server rollback!
  - In **single-scorer mode** (no `expectedSequence` conflict since only the wearer scores), never delay taps — the local optimistic queue continues accepting taps immediately as specified.

## Platform Constraints & Transparency

- **Wear OS + Android Phone:** `LiveGameService` (foreground service on Wear) + `DataClient` + `WearableListenerService` deliver snapshots reliably during wrist-down and ambient mode as long as the Android phone's bridge process stays connected to SSE.
- **Apple Watch + iPhone:** While the iPhone is unlocked or active in foreground/recent background, `PhoneWatchBridge` pushes snapshots immediately via `WCSession.updateApplicationContext`, updating the dimmed watch face before wrist-raise. If the iPhone has been locked in a pocket long enough for iOS to suspend its TCP/SSE socket (~30s), iOS cannot receive SSE events until woken — in that case, the wake-sync freshness gate on Apple Watch catches the update on wrist-raise cleanly without firing a doomed stale claim. (True pocket-locked continuous background SSE wakeup on iOS would require APNs silent pushes or watchOS `HKWorkoutSession`, which are intentionally deferred to keep privacy/permissions minimal.)

## Data Ownership & Failure Handling

- NestJS and PostgreSQL remain the sole authority for scores, revisions, and `historyVersion`.
- Older or out-of-order pushed snapshots (`saved.revision <= current.revision`) or mismatched account/game payloads are strictly discarded.
- If a pushed snapshot is malformed or fails decoding, the watch silently falls back to its existing `.snapshot` RPC read path.
- If `reconcilingOnWake` times out (e.g., phone truly offline), `reconcilingOnWake` clears after 1.2s and normal offline/queued behavior resumes without ever locking the wearer out of scoring.

## Target Mapping

- `apps/apple/Sources/UchivaCore/WatchProtocol.swift`: Optional `snapshot: WatchSnapshot?` on `WatchHint`.
- `apps/apple/iPhone/Watch/PhoneWatchBridge.swift`: Fetch-and-push compact snapshot on SSE events and mutations via `updateApplicationContext` + reachable `sendMessageData`.
- `apps/apple/Watch/`: `UchivaWatchApp.swift`, `WatchLink.swift`, `WatchStore.swift`, `WatchGameView.swift` (decoupled dimmed sync, silent apply, `reconcilingOnWake` pill & two-watch wake buffer).
- `apps/android/shared/`: `WatchScoreboardProtocol.kt` (`snapshotPush`, `liveSnapshotDataPath`).
- `apps/android/mobile/`: `WatchScoreboardBridge.kt` (fetch-and-push compact snapshot via `MessageClient` + `DataClient`).
- `apps/android/wear/`: `WatchSnapshotListenerService.kt`, `AndroidManifest.xml`, `ScoreboardPhoneClient.kt`, `WatchScoreboardState.kt`, `WatchScoreboard.kt` (ambient snapshot ingestion, `reconcilingOnWake` pill & two-watch wake buffer).
