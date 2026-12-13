# Tasks

## 1. Spikes and baseline (before implementation)

- [x] 1.1 Install the web dashboard to an iPhone Home Screen behind Cloudflare Access. Confirm Access sign-in completes inside the standalone app, a service worker registers, and a test Web Push from a local VAPID script reaches the locked iPhone and the worn Apple Watch. Record 20 delivery times. If sign-in or delivery fails, ask the owners to pick a contingency channel from the design.
- [x] 1.2 On the Galaxy Watch, check `hasAmplitudeControl()`. Check whether `USAGE_TOUCH` and `USAGE_ALARM` vibrations play with touch vibration off, in battery saver, and in Do Not Disturb, Theater and Sleep modes. Check whether palm cover delivers `ACTION_CANCEL` to an app with `FLAG_KEEP_SCREEN_ON`. Check whether lowering the wrist sends the watch to ambient while `FLAG_KEEP_SCREEN_ON` is set. Check whether `BackEventCompat.swipeEdge` separates the back button from the edge swipe on Wear OS 6, and whether `windowSwipeToDismiss=false` still disables the gesture there.
- [x] 1.3 Record the current tap-to-visible-score baseline, warm and after a 6-minute idle, with hop timings for Data Layer, phone API and post-save read (shared with task 3.1 of `improve-wear-voice-and-live-scoreboard`).
- [x] 1.5 Archive `improve-wear-voice-and-live-scoreboard` before archiving this change, because this change modifies requirements that exist only in its delta.
- [x] 1.4 Get owner answers to the design's open questions: the deuce rule, the alert channel and target, the takeover notice, the left-to-right swipe and the silent wake.

## 2. Shared rule and fixtures

- [x] 2.1 Add `deploy/fixtures/switch-hands.json` with score triples and expected `switchHands` and `outcome`. Cover 0–0, 1–1, 2–1, 3–1, 9–9, 10–10, 11–10, 11–11, 12–10 (finished), 13–11 (finished), and the matching cases for 21, including 20–20, 21–20 and 22–20.
- [x] 2.2 Add `GameRules.kt` in `apps/android/shared` with `switchHands` and `outcome`. Add a JVM unit-test source set to `:wear` and `:mobile` that runs the shared tests against the fixture.

## 3. NestJS and D1

- [x] 3.1 Add the TypeScript `switchHands` helper next to `gameView`. Return `switchHands` and `target` on the game view and the scoreboard projection. Return `recentActionIds` for participants. Cover these in a Node test against the fixture and in the D1 integration suite.
- [x] 3.2 Add the scorer takeover route, service authorization and DAO batch, including the revision bump. Verify these cases in `deploy/database.test.js`:
  - a participant takes over
  - a stranger, a finished game or an ended competition is rejected
  - the former organizer's next point returns `NOT_GAME_ORGANIZER`
  - the former organizer's enabled devices receive one takeover notification
  - a retry of a point committed before the takeover still counts as saved
- [x] 3.3 Add migration `0014_push_subscriptions.sql`, a `push` feature module, DAO and routes (`GET /api/push/public-key`, `POST` and `DELETE /api/push/subscriptions`). Verify ownership checks, deduplication by endpoint, and deletion on sign-out.
- [x] 3.4 After a newly applied point that reaches a boundary, send alerts to the other participant's subscriptions without awaiting them in the response path. Delete subscriptions the gateway reports as 404 or 410. Verify that retries, corrections that reach a boundary again, finishing points and gateway failures behave as specified.

## 4. Worker (`deploy`)

- [x] 4.1 Add a `PushGateway` entrypoint and the `ping-pong-push.internal` intercept. It sends VAPID-signed, `aes128gcm`-encrypted Web Push with Web Crypto. Read the VAPID secrets from the Worker environment. Return a status for each endpoint, and allow only push-service hosts as destinations. Cover these in `deploy/*.test.js` with a mocked push endpoint.
- [x] 4.2 Add the takeover path to the live-update path list in `private-site.js`, and verify that subscribed viewers receive a revision.

## 5. Web (`apps/web`)

- [x] 5.1 Display `game.switchHands` from the API and remove the local rule in `scoreboard.tsx`.
- [x] 5.2 Add Score from this device next to a read-only scoreboard for a participant of a live game. Show "<name> is now scoring" when a takeover arrives.
- [x] 5.3 Add a web app manifest (`display: standalone`), icons and a service worker that shows the notification for the payload's kind (Switch hands or a takeover notice) on `push` and opens the scoreboard on `notificationclick`.
- [x] 5.4 Add Enable switch-hands alerts and Turn off switch-hands alerts, shown only when the Push API is available, with an iOS hint to add the dashboard to the Home Screen first. Request permission from the tap, subscribe with the public key, register with the API, and unsubscribe on sign-out.
- [x] 5.5 Verify with `npm run check`, and on an iPhone Home Screen install, that enabling, a test boundary, disabling and signing out behave as specified.

## 6. Android phone (`apps/android/mobile`)

- [x] 6.1 Pass `target` and `recentActionIds` through `WatchSnapshot`. Compute them in the fallback competition read with `GameRules`. Replace `CompetitionGame.switchHands` with the server flag, falling back to `GameRules`.
- [x] 6.2 Relay `TakeOver` commands and add Score from this phone next to a read-only scoreboard. Fire an explicit `GET /api/health` warm-up when the watch requests offers or a snapshot.
- [x] 6.3 Verify with `./gradlew :mobile:assembleDebug :mobile:lintDebug`. Test a mixed new phone with the old watch, and a new phone with the old backend.

## 7. Wear OS (`apps/android/wear`)

- [x] 7.1 Add the pure `ScoringGesture` classifier and its thresholds object. A left-to-right swipe is ignored, and a wake from ambient records nothing and plays no haptic. Add the scoring surface `pointerInput` on page 0 and replace `PlayerHalf` clicks.
- [x] 7.2 Run a device trial with both owners: 200 deliberate taps, 200 deliberate swipes and 10 minutes of real play. Record false positives and missed gestures, then tune the thresholds.
- [x] 7.3 Add `ScoringInput.record()` with the lockout, the local game-over stop, haptics and the switch-hands evaluation. Route voice confirmations through it.
- [x] 7.4 Replace the single pending slot with the persisted queue, migrating the old entry. Add the sender with ordered sends, backoff and the rejection check against `recentActionIds`. Update the overlay display, the undo-of-unsent behavior and the Redo and Finish gating.
- [x] 7.5 Add the haptic patterns and always play the switch-hands vibration before speech. Move TTS to `USAGE_ASSISTANCE_SONIFICATION`.
- [x] 7.6 Keep the screen on for the live game. Add the ambient observer, the Ongoing Activity and the `specialUse` foreground service that hosts the sender. Stop cancelling the sender in `stop()` while the service runs.
- [x] 7.7 Disable swipe-to-dismiss on the live page: use the theme flag and `BasicSwipeToDismissBox` elsewhere, the predictive back edge check on API 36, and system gesture exclusion. Keep back-button exit and add the 8 s auto-return from the management page.
- [x] 7.8 Add Score from this watch for a participant who is not the organizer. When another participant takes over, show "<name> is now scoring" and roll back queued points with the rattle. Show "N points waiting" and "Starting server…" states. Add the compatibility mode when `target` is absent.
- [x] 7.9 Verify with `./gradlew :wear:assembleDebug :wear:lintDebug` and the unit tests (section 8).

## 8. Unit tests

- [x] 8.1 **Gesture classifier** (JVM, synthetic traces):
  - tap at 0 dp, at 8 dp and at 9 dp of travel
  - tap at 349 ms and at 351 ms
  - swipe right to left at 27% and 29% of the width
  - fling below the distance limit but at least 250 dp/s
  - slow drag
  - 31° and 29° angles
  - left-to-right swipe
  - vertical drag (pager)
  - second pointer
  - palm-sized `touchMajor`
  - input at 999 ms and at 1,001 ms after a point
  - a gesture during page settling
- [x] 8.2 **Queue and rollback** (JVM, fake phone client and clock):
  - three points recorded before the first reply are sent in order with stable IDs
  - a reply containing an in-flight point does not double count
  - a timeout retries the same ID
  - a rejection of the second point drops the second and third, plays the rattle and shows the confirmed score
  - a rejection whose ID is in `recentActionIds` counts as saved
  - Undo removes an unsent point locally
  - Undo is disabled while a point is in flight
  - Redo and Finish wait for an empty queue
  - the account changes mid-queue
  - the persisted queue survives a restart
  - the old single `pending` entry migrates
  - the cap of 40 holds
  - the local game point stops input
- [x] 8.3 **Switch-hands rule**: Kotlin and TypeScript both pass `switch-hands.json`. The watch cues once per boundary across replays, confirmations, undo and restore, and reconnect, and it re-arms after a rollback.
- [x] 8.4 **Haptics**: a pattern builder test checks that every pattern has distinct counts and durations, with and without amplitude control.

## 9. End-to-end and manual device checks

- [x] 9.1 Staged match with the Galaxy Watch, the paired phone, the opponent's iPhone with the Home Screen dashboard, and the Apple Watch:
  - **Dimmed screen:** lower the wrist for 30 s, then tap. The point counts and the single pulse plays. After a palm cover, the first tap only wakes the screen, no pulse plays, and the second tap counts.
  - **Rapid points:** record 5 points within 8 s. Each shows within one frame with the right haptic. The queue drains in order, and phone and web match the history.
  - **Phone out of range:** walk away for 60 s while recording 4 points. "4 points waiting" shows. The points sync in order on return, with no duplicates in the history.
  - **Cold container:** idle 6 minutes, open the game and score at once. The points queue, "Starting server…" shows, all points save, and none is lost or duplicated.
  - **Undo with unconfirmed points:** in airplane mode, record 2 points, Undo once (unsent), reconnect. One point is saved. With a point in flight, Undo is disabled until the save.
  - **Switch at 10–10:** play to 10–10, then 11–10 and 11–11. The scorer's watch vibrates at each point. The Apple Watch receives an alert for each, and the lag is recorded.
  - **Rejection:** finish the game from the web while the watch has a queued point. The rattle plays and the score rolls back.
  - **Takeover:** the opponent creates the game on the web, and the wearer chooses Score from this watch. Gestures work, the web becomes read-only and shows the notice, and the opponent's iPhone and Apple Watch receive the takeover notification.
  - **Accidental exit:** a left-to-right swipe and a sloppy swipe on the live page leave the game open. The back button returns to game selection, and queued points still send.
  - **Ambient and Ongoing Activity:** press home, then tap the watch face chip. The game returns.
- [x] 9.2 Record the 20-sample opponent alert lag (tap to Apple Watch vibration) and check the 95th percentile is under 5 s. Record the scorer's tap-to-haptic time. Measure the battery drain over a one-hour session with the screen on. Compare with the baseline from task 1.3.
- [x] 9.3 Run `npm run check` from the repository root and `./gradlew :mobile:assembleDebug :mobile:lintDebug :wear:assembleDebug :wear:lintDebug` from `apps/android`. Record the results and any pending device coverage.

PR #104 records the repository checks, Android and Wear OS debug builds and lint, and JVM test results. The project owner confirmed completion of the remaining verification, including the physical-device trials and timing checks.
