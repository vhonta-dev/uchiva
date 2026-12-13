# Proposal

## Why

In a real hall, scoring from the Wear OS watch interrupts play. Voice recognition is slow and unreliable in noise. Tapping a half of the screen means looking at the watch, aiming, and waiting up to a full phone and API round trip before the score changes. Often the first tap only wakes a dimmed screen, and after waking, the watch blocks input until it reconnects to the phone. The switch-hands cue is spoken, and the watch vibrates only when speech fails. The vibration is two 55 ms pulses that are easy to miss during a rally, and the opponent, who has an Apple Watch without the app, receives no cue.

## What Changes

- **BREAKING (watch interaction)** Replace the two half-screen +1 targets with one gesture surface on the first page. A single tap anywhere gives the wearer a point. A right-to-left horizontal swipe gives the opponent a point. Both scores stay visible, and the watch never asks the player to aim.
- Keep the screen on for the whole live game in every mode, so a tap is never used to wake the screen. Keep the game in front with an Ongoing Activity, and stop an accidental swipe from dismissing the live page.
- Apply each point locally at once. Store an ordered queue of unconfirmed point commands on the watch, send them in the background with their existing idempotent action IDs, reconcile the queue with saved snapshots, and roll back with a distinct haptic when the server rejects a queued point.
- Confirm input with haptics alone: one short pulse for the wearer's point, two for the opponent's, a rattle for a rollback, and a long three-pulse switch-hands pattern that always plays, independent of speech.
- Protect against accidental input: a 1 s lockout after each recorded point, strict tap and swipe classification, and rejection of palm and multi-finger touches.
- Compute switch hands with one shared rule at the moment a point is recorded. The rule follows serve rotation, as the owners decided: it signals on every point from 10–10 in a game to 11 and from 20–20 in a game to 21.
- Alert the opponent to switch hands on a device without our app. The Worker sends a Web Push notification to the web dashboard installed on the opponent's iPhone Home Screen, and iOS mirrors it to the paired Apple Watch. The alert is best effort. The owners accepted the target that it arrives before the next serve, with the 95th percentile under 5 s after the tap.
- Let a game participant who did not create the game take over scoring from the watch, so the wearer can score games started by the other player. The former organizer gets a notice on open views and a notification on devices with alerts enabled.
- Route tap, swipe and voice through one scoring entry point on the watch, so a future table-side Bluetooth button can use the same path.

Voice scoring keeps working through the same entry point and is otherwise unchanged.

## Capabilities

### New Capabilities

- `switch-hands-alerts` covers the shared switch-hands rule and the alert to an opponent's device that does not run the app, using Web Push to the installed web dashboard.

### Modified Capabilities

- `wear-game-scoreboard` covers gesture scoring, optimistic queued points, keep-screen-on, haptic confirmations and the always-on switch-hands vibration.
- `competitions` covers the switch-hands rule at deuce, the saved switch-hands flag shared by web and phone, and taking over scoring of a game in progress.

## Impact

- **Wear OS (`apps/android/wear`)**: the largest change. It adds a gesture classifier, a scoring entry point, a persisted command queue with an optimistic overlay, haptic patterns, keep-screen-on, an Ongoing Activity with a foreground service, and back and swipe handling on the live page.
- **Shared Kotlin (`apps/android/shared`)**: one switch-hands and game-outcome rule. The watch snapshot gains an optional `target` field and `switchHands` uses the shared rule. The watch-to-phone message paths stay the same.
- **Android phone (`apps/android/mobile`)**: pass the new snapshot field through, use the shared rule for its fallback read and its own switch-hands banner, and relay the scoring takeover. The command relay is otherwise unchanged.
- **NestJS (`apps/backend`)**: the switch-hands rule at deuce, the saved `switchHands` flag and `target` field on the game view and the scoreboard projection, a scoring takeover route, Web Push subscription routes, a switch-hands notification after a committed point that crosses a boundary, and a takeover notice to the former organizer.
- **D1 (`deploy/migrations`)**: one additive migration for Web Push subscriptions.
- **Worker (`deploy`)** (architecture change): a private push gateway entrypoint reached through a new container outbound intercept, like the D1 and speech gateways. The gateway signs VAPID requests and delivers them to the push service, because the container has no internet egress. The VAPID private key is a Worker secret.
- **Web (`apps/web`)**: use the saved switch-hands flag, add a web app manifest and a service worker for the Home Screen install, add an opt-in to enable switch-hands alerts on that device, and add the scoring takeover action and notice.
- **Ordering**: this change builds on `improve-wear-voice-and-live-scoreboard` and modifies two of its requirements. Archive that change, or finish its remaining device checks, before applying this one.
