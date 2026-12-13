# Design

## Context

A watch point currently travels this path. The Compose half-screen `clickable` in `wear/.../ui/WatchScoreboard.kt` calls `WatchScoreboardState.award`, then `submit` and `send`. The state holder saves one pending command synchronously and sets `busy`. It sends the command over a Data Layer `MessageClient.sendRequest`, with a 12 s timeout. On the phone, `WatchScoreboardService` hands the request to `WatchScoreboardBridge`, which sends `POST /points` through the Cloudflare Worker and Access. The Worker's container Durable Object forwards the request to NestJS. NestJS makes two D1 round trips through the private intercept. The phone then reads `GET .../scoreboard` with an 850 ms budget and replies to the watch. The watch changes the score only in `applySnapshot`.

While a command is in flight, `canWrite` is false. It stays false while `connection` holds any status, so the half controls are disabled and taps are silently dropped. `MainActivity` keeps the screen on only while voice is active. When the screen sleeps, `onStop` calls `scoreboard.stop()`. That call cancels the in-flight action and sets `connection = "Connecting to phone…"`. After the screen wakes, input stays blocked until phone discovery and a snapshot read complete. That explains "the first tap only wakes the screen" more fully than the wake itself.

The NestJS container sleeps after 5 idle minutes (`deploy/worker.js` `IDLE_TIMEOUT_MS`) and may take up to 25 s to start (`STARTUP_TIMEOUT_MS`). This is longer than the watch's 12 s request timeout. The first write after a break can therefore surface as "Score change unconfirmed".

The switch-hands rule `total % (target == 11 ? 2 : 5)` exists in three copies:

- `apps/backend/src/competitions/competitions.service.ts`, in the scoreboard projection
- `apps/web/src/pages/competitions/ui/scoreboard.tsx`
- `apps/android/mobile/.../data/competitions/Competition.kt`, in `CompetitionGame.switchHands`

The watch only reads the saved snapshot's flag. The game rule is win at the target by two (`applyPoint` in `competitions.dao.ts`).

## Goals / Non-Goals

**Goals**

- A point needs no visual attention: gesture in, haptic out, and the score updates within one frame of the gesture ending.
- Recording never blocks on the network. Every recorded point reaches D1 exactly once or is visibly and haptically rolled back.
- The scorer's watch gives the switch-hands cue on the boundary point. The opponent's device gives a best-effort cue within a few seconds.

**Non-Goals**

- Changing voice capture or recognition.
- Building anything for Apple platforms.
- Bluetooth table buttons. The design only leaves an entry point for them.
- Removing the Data Layer relay. The watch keeps using the phone as its authenticated client.

## Decisions

### 1. One scoring surface with a pure gesture classifier

In `wear/.../ui/`, replace the two `PlayerHalf` click targets with one `pointerInput` scoring surface over the whole first page, and keep the current two-column score layout. A small pure classifier, `ScoringGesture.classify(trace)`, decides the outcome from the pointer trace so it can be unit tested without Compose.

| Outcome                | Conditions                                                                                                                                                                                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tap**: wearer +1     | One pointer. Down to up within 350 ms. Total travel at most the platform touch slop (`ViewConfiguration.scaledTouchSlop`, 8 dp by default on Wear). Touch size below the palm limit.                                                                                                                        |
| **Swipe**: opponent +1 | One pointer. Right to left. Horizontal travel at least 28% of the screen width, which is about 55 dp on a 44 mm Galaxy Watch. Angle within 30° of horizontal, so `abs(dx) ≥ 1.7 × abs(dy)`. Duration at most 600 ms. Release velocity at least 250 dp/s, or travel at least 45% of the width.               |
| **Ignored**            | Anything else: travel beyond the slop that is not a swipe, a vertical or diagonal drag, a long press over 600 ms, a second pointer, a palm-sized contact (`touchMajor` above about 18 mm, read through `MotionEvent`), input during the lockout, or a gesture that starts while the page is still settling. |

The lockout is 1,000 ms after each recorded point. A rally with service takes longer than that, so the lockout only removes accidental double taps. Make it a constant that can be tuned after the device trial.

**Interplay with the `VerticalPager`.** The classifier observes events without consuming them until it can decide. A mostly vertical drag is left to the pager. A drag classified as horizontal is consumed, so the pager does not move. A diagonal drag that neither side claims moves nothing and scores nothing. The 8 s auto-return from the management page prevents a stray vertical swipe from leaving later taps on Undo or Finish.

**Why right to left.** Wear OS swipe-to-dismiss is a full-screen left-to-right gesture. Samsung reserves the top-edge swipe-down, and vertical swipes drive the pager. Tiles open with a right-to-left swipe only from the watch face, not inside apps, so right to left is free. The research suggested vertical scoring swipes, but those collide with the pager and the Samsung quick panel. Right to left is the better choice here.

**Swipe-to-dismiss on the live page.** Disable it while a live game is on the first page, so a reversed or sloppy swipe cannot leave the game mid-rally.

- **Wear OS 5 and earlier:** set `android:windowSwipeToDismiss=false` on the activity theme. The offers list and management page then use Compose `BasicSwipeToDismissBox` (`userSwipeEnabled = true`) to keep swipe-back where it is harmless. Call `setSystemGestureExclusionRects` over the scoring surface.
- **Wear OS 6 (API 36, the app's `targetSdk`):** swipe-to-dismiss arrives as predictive back. On the live first page, a `PredictiveBackHandler` checks `BackEventCompat.swipeEdge`. It ignores a back that comes from an edge swipe, and a left-to-right swipe scores nothing. A back from the hardware button (`EDGE_NONE`) still returns to game selection, as today's `BackHandler` does. Verify this on a Galaxy Watch with One UI 8 Watch. If the edge cannot be told apart, disable gesture back on the live page and rely on the back button and the Games action.

**How the player exits.** The Galaxy Watch back button, the Games action on the management page, and the home button all still work. The home button always returns to the watch face, and the game resumes from the Ongoing Activity. The flow is the same as Google's documented exit pattern when swipe-to-dismiss is off.

Samsung's palm cover always switches to the always-on display. Apps cannot override it, and the next touch only wakes the screen. The design does not try to defeat this. The owners chose a silent wake: no haptic plays on wake, and the absence of a point haptic tells the player that a tap did not count. A left-to-right swipe on the live page does nothing, also by owner decision.

### 2. One scoring entry point

Add `ScoringInput` in `wear/.../ui/`: `record(source: Tap | Swipe | Voice | Button, side: Wearer | Opponent)`. It resolves the side to a player ID from the confirmed snapshot (`accountId` gives the wearer). It enforces the lockout and the local game-over stop. It appends to the queue, plays the haptic, and evaluates the switch-hands rule on the new optimistic score. Voice calls `record(Voice, …)` after the phone confirms the save. A voice point is already saved, so `record` does not queue it. It still plays the point haptic, starts the lockout, and evaluates switch hands, and it advances the once-per-boundary guard so the confirmed snapshot does not cue the same boundary again. Voice capture stays gated on an empty queue, as it already is through `canWrite`. A future Bluetooth button becomes another `source`.

### 3. Persisted point queue with an optimistic overlay

Replace `PendingWatchCommandStore`'s single `pending` slot with an ordered queue stored as a JSON array in the same preferences file. When the store loads an old single `pending` entry, it migrates it to a queue of one. The queue is scoped by account, phone and game. It is capped at 40 points, which is more than any game needs, and points beyond the cap are refused with the rollback haptic.

**Display.** The displayed score is the latest confirmed snapshot plus the queued points, in order. Undo, Redo and Finish use only confirmed state. `canWrite` for gestures no longer depends on `busy` or `connection`. It requires a confirmed snapshot of a game the wearer scores, an unfinished optimistic score, and the lockout to have expired.

**Sending.** A single sender coroutine sends the head of the queue with its original action ID over the existing `command` path. It waits for the reply, then sends the next point. Strict order keeps the server's history order equal to the order the points were recorded and keeps the backend contract unchanged. At about 0.5–1.5 s per point on a warm path, the sender drains faster than rallies end. Reads and live hints still run while the queue is non-empty. Their snapshot replaces the confirmed base, but it does not remove queued points. Only the reply to a point command removes that point. A read that already contains an in-flight point can therefore overshow the score by one for up to one round trip. Section 4 removes that case.

**Replies.**

- **`saved` with the matching action ID:** pop the head. Apply the returned snapshot if present. No haptic.
- **`unavailable`, a timeout or a disconnect:** keep the head and retry with backoff (1, 2, 4, 8 s, then 8 s) while the phone is reachable. The original action ID makes the retry idempotent. The backend recognizes an existing action before it checks game state, and before it checks the scorer when the caller recorded that action. Show "N points waiting" on the management page and a small dot on the scoring page. Keep accepting gestures.
- **`rejected` or `invalid`**, for example `GAME_NOT_IN_PROGRESS`, `NOT_GAME_ORGANIZER` or `POINT_ACTION_CONFLICT`: first read a fresh snapshot and check `recentActionIds` for the head's action ID. A retry whose first delivery committed before a takeover or the game end must count as saved. Otherwise, drop the head and every later queued point for that game, because they were recorded against a game state the server no longer has. Play the rollback rattle, refresh, and show the server message on the management page.
- **`account_changed` or `signed_out`:** clear the queue, as `clearAccount()` does today.

**Undo and Redo with unconfirmed points.**

- When the latest point has not been sent yet, Undo removes it from the queue locally, with no network write. The label reads "Undo · unsent point".
- When the latest point is in flight, Undo is disabled with "Saving N points…" until the queue drains. The server then supplies a fresh `historyVersion` and undo target.
- Redo is disabled while the queue is non-empty, because a new point clears the redo target.
- Finish requires an empty queue.

This keeps the existing `expectedSequence` contract intact.

**Lifecycle.** The queue survives `onStop`. `stop()` no longer cancels the sender while the Ongoing Activity's foreground service is running (Decision 6). Without the service, the sender resumes on the next `onStart`.

### 4. Watch-to-phone contract changes

All changes are additive and keep the `ping_pong_scoreboard_phone_v1` capability and paths.

| Field or kind                                                                  | Direction               | Behavior                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WatchSnapshot.target` (11 or 21, optional)                                    | backend → phone → watch | Required for local outcome and switch-hands decisions.                                                                                                                                                         |
| `WatchSnapshot.recentActionIds` (optional, the last 16, for game participants) | backend → phone → watch | The latest committed command IDs. A read that contains an in-flight point removes it from the overlay at once, so the overshow in Decision 3 disappears.                                                       |
| `WatchSnapshot.switchHands`                                                    | backend → phone → watch | Same field, now computed with the shared rule.                                                                                                                                                                 |
| `WatchCommandKind.TakeOver` (new)                                              | watch → phone           | Takes over scoring of the selected game (Decision 7). `targetId` is the game ID, and `expectedSequence` is absent, so `WatchCommand.read` must accept a missing sequence for this kind as it does for `Point`. |

**Mixed versions.**

- _New watch, old phone:_ the old phone rebuilds the snapshot through its own `WatchSnapshot.json()`, which drops unknown fields. The watch sees no `target` and runs in **compatibility mode**. Points still queue and display at once. The switch-hands cue waits for the saved `switchHands` flag. The watch does not stop at a local game point, and the server's `GAME_NOT_IN_PROGRESS` rejection rolls back any extra point. `TakeOver` gets `invalid` from the old phone, and the watch shows "Update Ping Pong on your phone".
- _Old watch, new phone:_ the old watch ignores the new fields and keeps the single-slot behavior.
- _New phone, old backend:_ the snapshot falls back to the phone's competition read. The phone computes `target` and the shared rule itself.

**Failure ownership.** D1 remains authoritative. The watch owns only unconfirmed intent, in the queue. The phone holds no queue, and each relay is a stateless forward of one command.

### 5. One switch-hands rule, computed when the point is recorded

```
boundary(a, b, target, inProgress) =
  inProgress && a + b > 0 &&
  (min(a, b) >= target - 1 || (a + b) % (target == 11 ? 2 : 5) == 0)
```

Combined with the existing outcome rule (win at the target by two), this gives the following:

- At 10–10 in a game to 11, the rule fires on every point. At 20–20 in a game to 21, it does the same.
- The finishing point never fires, because the game is no longer in progress.

This matches serve rotation. The owners confirmed it.

| Surface              | Implementation                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend              | One TypeScript helper next to `gameView`, used by the game view and the scoreboard projection. Both return `switchHands`.                                                                                  |
| Web                  | Displays `game.switchHands` from the API instead of computing it.                                                                                                                                          |
| Kotlin shared module | `GameRules.kt` in `apps/android/shared` holds `switchHands(a, b, target)` and `outcome(a, b, target)`. The phone uses them for its fallback read and banner. The watch uses them for the optimistic score. |
| Test table           | One JSON file, `deploy/fixtures/switch-hands.json`, holding about 30 score triples. Both the Node test runner and a JVM unit test read it, so the TypeScript and Kotlin versions cannot drift.             |

The scorer's watch evaluates the rule on the optimistic score at `record()`. Other watches keep evaluating it on saved snapshots, with the existing once-per-boundary guard (`highestViewedPoints`). A rolled-back boundary point resets that guard to the confirmed total.

### 6. Screen on, Ongoing Activity and lifecycle

- **Keep screen on.** Apply `FLAG_KEEP_SCREEN_ON` from `MainActivity` while `scoreboard.liveGame != null`, meaning an in-progress game is selected. Replace the current `voice.active` condition. Clear the flag when the result arrives, on game selection and in `onStop`.
- **Always-on display.** On Wear OS 6 with `targetSdk` 36, the app is always-on by default. With the flag set, the interactive-to-ambient timeout does not fire. Ambient only happens through a palm cover or the power button.
- **Ambient rendering.** Add an `AmbientLifecycleObserver`. In ambient mode, render the scores in outline on black and pause animations and polling. Do not treat any touch in ambient mode as a point.
- **Ongoing Activity.** Start an Ongoing Activity with a small foreground service when a live game opens, and stop it when the game ends or the player leaves.
  - On Wear OS 5 and later, it is the documented way to stop the system from returning to the watch face after the screen wakes, including after Samsung's "Show last app" timeout. It also puts a chip on the watch face to return to the game.
  - The service also hosts the queue sender, so unconfirmed points keep sending when the activity is stopped.
  - **Foreground service type:** `specialUse`, with the subtype "live table-tennis scoring session". `health` needs sensor permissions, and `shortService` is limited to about 3 minutes. The app is not distributed through Google Play, so the review justification is a formality. If it moves to Play, revisit `connectedDevice`.
  - The service does not use the microphone. Voice stays foreground-only.
  - The ongoing notification needs `POST_NOTIFICATIONS`. Request it when the first live game opens. Without it, the game still keeps the screen on, but the watch face chip may not appear.
- **Battery.** No published figure exists for one hour with the screen on. The estimate is about 100–200 mW for the screen and SoC with a mostly dark UI. That gives roughly 6–12% per hour on 44 mm models (425–435 mAh), 9–17% per hour on 40 mm models, and 4–9% per hour on the Ultra (590 mAh). The saturated `primary` background on the left half is the largest AMOLED cost. Measure it with `dumpsys batterystats` in a one-hour session. If the drain is over 12% per hour, offer a dark scoreboard variant with colored digits only.

### 7. Scoring a game the wearer did not create

`canScore` and `awardPoint` require `game.creator_id`, the game organizer. The game organizer is always a player, because creation requires the creator to play. The wearer cannot score a game the opponent started from the iPhone web dashboard.

**Decision.** Add `POST /api/competitions/:id/games/:gameId/scorer`, which lets a participant of an in-progress game in an open competition take over the organizer role. It is a conditional `UPDATE competition_games SET creator_id = :caller WHERE … status = 'in_progress' AND :caller IN (first_player_id, second_player_id)`, with the competition revision bump in the same batch. The update is not a game-history command. That avoids rebuilding `game_commands`' kind `CHECK`, and it leaves undo targets valid.

It keeps the single-scorer rule that makes the optimistic queue safe. New points from the former organizer are rejected with `NOT_GAME_ORGANIZER` and rolled back. A resend of a point the former organizer already committed still returns the saved game, because the service looks up the caller's existing action before it checks the scorer.

The organizer role covers more than points. Undo and Redo targets, Finish and Rematch follow `creator_id`, so they move to the new scorer, including corrections of points the former organizer recorded.

The watch offers **Score from this watch** on the management page when the snapshot shows a participant who is not the organizer of a live game. The web and phone offer the same action next to the read-only score. Add the route to the Worker's live-update path list, so the old organizer's views turn read-only at once.

**Notify the former organizer (owner decision).** The takeover needs no approval, because the former organizer may be mid-rally with no screen at hand. Their open web, phone and watch views show "<name> is now scoring". A watch with queued points rolls them back with the rattle. Their devices with switch-hands alerts enabled receive one "<name> is now scoring" notification through the same push gateway. The push payload carries a notification kind, and the service worker picks the text from it.

**Rejected alternative:** let both participants score at any time. It is simpler, but two scorers recording the same rally would double-count, and the optimistic overlays would fight each other.

### 8. Haptic patterns

| Event                 | Pattern                                                                                             | Amplitude | Usage         |
| --------------------- | --------------------------------------------------------------------------------------------------- | --------- | ------------- |
| Wearer point          | 1 × 40 ms                                                                                           | 200       | `USAGE_TOUCH` |
| Opponent point        | 40 ms on, 110 ms off, 40 ms on                                                                      | 200       | `USAGE_TOUCH` |
| Rollback or rejection | 6 × 25 ms on and 35 ms off, about 360 ms in all                                                     | 255       | `USAGE_ALARM` |
| Switch hands          | Starts 250 ms after the point haptic. 3 × 400 ms on, 200 ms off between pulses, about 1.6 s in all. | 255       | `USAGE_ALARM` |

The switch-hands pattern is three long pulses rather than one 800 ms pulse. Three pulses are countable, and nothing else in the app is longer than 40 ms. One long buzz is easier to mistake for the rattle or for a racket impact. Start each pattern with a single `VibrationEffect.createWaveform(timings, amplitudes, -1)`.

When `hasAmplitudeControl()` is false, the patterns stay distinct by count and length. Galaxy Watch support for amplitude control is unconfirmed, so check it on the device.

`USAGE_ALARM` keeps the switch-hands and rollback vibrations working in battery saver and from the background service. Samsung Do Not Disturb, Theater and Sleep modes keep alarms. Point haptics use `USAGE_TOUCH`. If the Samsung touch-vibration setting suppresses them, switch to `USAGE_ALARM` after the device check.

Speech stays as an extra cue after the vibration, with `USAGE_ASSISTANCE_SONIFICATION` instead of `USAGE_MEDIA` so a muted media volume does not hide it. The current voice-save confirmation (85 ms) becomes the point haptic for the resolved side.

### 9. Switch hands on the opponent's device

**Path and lag.** The opponent's cue can only start after a commit. The scorer's cue starts at the tap.

| Step                                       | Typical time                                                  |
| ------------------------------------------ | ------------------------------------------------------------- |
| Tap to commit (warm path, Table L below)   | 0.4–1.2 s                                                     |
| NestJS → push gateway → Apple push service | 0.1–0.4 s                                                     |
| Apple push service → iPhone                | 0.3–2 s typical. Best effort, and sometimes much longer.      |
| iPhone → Apple Watch mirror                | 0.2–1 s                                                       |
| **Total after the tap**                    | **about 1–4 s typical, with a long tail and occasional loss** |

This cannot be simultaneous. The owners accepted the target "the opponent's cue arrives before the next serve, with the 95th percentile under 5 s after the tap". Delaying the scorer's own cue to match would make it worse for the person holding the watch. The design keeps the scorer's cue immediate and measures the skew.

**Channel (owner decision).** Use Web Push to the existing dashboard installed on the iPhone Home Screen (iOS 16.4+). It needs no Apple Developer Program membership, no Shortcuts and no app. iOS mirrors web app notifications to a worn, unlocked Apple Watch when the iPhone is locked, which is the normal state in a bag during play.

**Constraints.**

- Permission must be requested from a tap inside the installed web app.
- Every push must show a notification, or Safari revokes the subscription. The service worker always shows one: "Switch hands", or "<name> is now scoring" for a takeover (Decision 7).
- Pushes with the same `tag` do not replace each other on iOS, so each push vibrates.
- Web Push cannot set Time Sensitive. The opponent should allow the web app in their Focus modes.
- The Apple Watch Prominent Haptic setting strengthens the tap. There is no custom pattern.

**Architecture change.** The container has no internet egress, so add a `PushGateway` Worker entrypoint. NestJS reaches it through a new outbound intercept (`ping-pong-push.internal`), like the D1 and speech gateways.

- NestJS owns subscriptions in D1 and chooses the recipients.
- The gateway receives `{ subscriptions[], payload, ttl, urgency: "high" }`. It encrypts the payload (`aes128gcm`) and signs a VAPID token with Web Crypto. The payload carries the notification kind, the competition and game IDs for `notificationclick`, and the new scorer's name for a takeover.
- The gateway returns a per-endpoint status. NestJS deletes subscriptions that return 404 or 410.
- The VAPID private key is a Worker secret (`wrangler secret put VAPID_PRIVATE_KEY`). The public key is served at `GET /api/push/public-key`.
- NestJS fires the gateway call after the point commits and does not await it in the response path. It sends only when the DAO reports a newly applied point (`applied`) or a newly applied Redo, and the new saved score is a boundary. An Undo sends nothing, because it returns to a score the players have already acted on. Retries and repeated actions therefore send nothing. A successful takeover sends the takeover notice to the former organizer's subscriptions in the same way.

**Access risk.** A Home Screen web app has its own cookie store, so the opponent must complete Cloudflare Access sign-in inside the installed app. Spike this before building, as task 1.1. If Access sign-in cannot complete in standalone mode, ask the owners to choose a contingency channel below.

**Contingency only.** The owners chose the Home Screen dashboard. If the spike fails, ask them to choose among these channels, which need a third-party iOS app but only one Worker `fetch`:

| Channel      | Cost           | Notes                                                |
| ------------ | -------------- | ---------------------------------------------------- |
| Pushover     | $4.99 one-time | Priority 1 bypasses quiet hours. It has a watch app. |
| Telegram bot | Free           | About 1 message per second per chat.                 |
| ntfy         | Free iOS app   | A self-hosted server needs the ntfy.sh upstream.     |

All three reach the Apple Watch the same way, as mirrored notifications, with similar lag. The gateway interface takes a channel, so a contingency channel is an adapter rather than a redesign.

### 10. Cold starts

The watch hides cold starts behind the queue. Two cheap additions shorten them:

- **Warm-up.** When the watch requests `offers` or opens a game, the phone fires `GET /api/health` without waiting for it. `offers` already reads invitations, which mostly warms the container. Make the warm-up explicit, so it also happens when the watch opens a game directly.
- **Retry instead of failing.** Treat a phone `unavailable` reply during the first 30 s after a game opens as "Starting server…", with retries, not "Could not reach the phone".

Point writes never time out from the player's view. They stay queued.

## Latency of the current tap path

These are estimates. No baseline is recorded yet, because task 3.1 of `improve-wear-voice-and-live-scoreboard` is still open. Measure them with the existing `PingPongVoice` and `VoiceScoring` timing records, extended to manual points.

**Table L**

| Hop                                                                                                                                                | Warm                                         | Cold or degraded                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Dimmed screen: first tap only wakes the screen. Then `onStart`, phone discovery (`find`, up to 4 s) and a snapshot read before `canWrite` is true. | 0.6–2 s of blocked input                     | Up to 16 s (4 s discovery plus 12 s read)                                                                   |
| Tap → `commandStore.save()` (`commit()` on the main thread) → send                                                                                 | 5–30 ms                                      | —                                                                                                           |
| Data Layer request, watch → phone (Bluetooth)                                                                                                      | 30–150 ms                                    | 0.3–2 s over Wi-Fi or cloud relay. 0.5–1.5 s if the phone process must start for `WearableListenerService`. |
| Phone: `loadProfile(onlyIfMissing)` and `authenticated`                                                                                            | Under 5 ms                                   | One extra HTTPS round trip after a phone process restart                                                    |
| `POST /points`: phone → Cloudflare edge, Access, Worker, container Durable Object → NestJS                                                         | 60–200 ms (mobile RTT 30–100 ms, reused TLS) | +100–300 ms TLS on a new connection. 3–25 s on a container cold start.                                      |
| NestJS: `findWithGame` and `recordPoint`, 2 D1 round trips through the intercept                                                                   | 20–100 ms                                    | —                                                                                                           |
| Phone: `GET .../scoreboard` for the confirmed snapshot (850 ms budget)                                                                             | 80–300 ms                                    | Skipped after 850 ms, then a watch refresh read (+1 round trip)                                             |
| Data Layer reply, phone → watch                                                                                                                    | 30–150 ms                                    | 0.3–2 s                                                                                                     |
| Watch `applySnapshot` and recomposition                                                                                                            | About 20 ms                                  | —                                                                                                           |
| **Tap → score visible**                                                                                                                            | **about 0.3–1 s**                            | **2–12 s, then "Score change unconfirmed" at 12 s**                                                         |
| Switch hands: snapshot → TTS audio start                                                                                                           | 0.2–0.5 s after the score                    | Vibration only if TTS is unavailable or fails                                                               |
| Second viewer (web): commit → Durable Object publish → server-sent events → snapshot GET → render                                                  | 0.2–0.8 s                                    | Up to the 27–33 s fallback poll if the event is missed                                                      |

With this change, the visible score changes about 20 ms after the gesture, whatever the network does.

## Risks / Trade-offs

- **Optimistic score briefly wrong.** A rollback is rare, because there is a single scorer and server rejections are terminal states. It is explicit, with a rattle and a message. A late rollback after several points can feel jarring, so the cap and the local game-over stop limit how far the overlay can run ahead.
- **Gesture misfires.** The thresholds are estimates. Keep them in one constants object and run a device trial (task 7.2) before release. Log classified and ignored gestures with their measurements to logcat, without coordinates over time.
- **Battery.** Keep-screen-on costs about 6–12% per hour on a 44 mm watch. Measure it and add the dark variant if needed.
- **Predictive back on Wear OS 6.** Ignoring swipe-originated back is less documented than the theme switch. Test it on a device, and fall back to disabling gesture back on the live page.
- **Web Push inside Cloudflare Access.** This is uncertain until the spike (task 1.1). The contingency channels cover it.
- **Another active change.** This change modifies requirements that `improve-wear-voice-and-live-scoreboard` adds or modifies. Archive that change first.

## Migration Plan

1. Apply D1 migration `0014_push_subscriptions.sql` (`make d1-migrate-remote`). It adds the `push_subscriptions` table:
   - Columns: `id`, `player_id` (references players), `endpoint` (unique), `p256dh`, `auth`, `created_at`, `last_success_at`.
   - Index on `player_id`.
   - NestJS reads and writes it through a new `push` feature DAO. The service enforces that players manage only their own rows and that recipients are participants of the game.
2. Set the VAPID secrets. Deploy the Worker with the push gateway and the container with the new routes and fields (`make deploy-worker`). Old Android builds ignore the new fields.
3. Release the phone APK, then the watch APK. The new watch works in compatibility mode until the phone updates.
4. To roll back, reinstall the earlier APKs. The single pending command migrates to a queue but not back, so the old watch drops any queued points. Drain the queue before downgrading. The backend rule change can be reverted alone. The push table can stay.

## Open Questions

None. The owners decided:

- Switch hands on every point from 10–10 or 20–20.
- Web Push to the Home Screen dashboard, with the other channels only as a contingency.
- The opponent's alert arrives before the next serve, with the 95th percentile under 5 s after the tap.
- The former organizer is notified of a takeover, without an approval step.
- A left-to-right swipe on the live page does nothing.
- The first tap after a palm cover wakes the screen silently and records no point.
