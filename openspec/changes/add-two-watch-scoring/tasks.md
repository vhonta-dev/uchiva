# Tasks

## 1. NestJS and D1

- [x] 1.1 Add the scoring mode, mode version, readiness records, and mode-change receipts through an additive D1 migration. Verify on seeded D1 that old games retain their scores and one-scorer behavior, and session revocation and account deletion make readiness unavailable.
- [x] 1.2 Implement authenticated readiness reporting and the competition-scoped setup read. Verify freshness, separate sessions, foreign player and roster rejection, and a response that reveals only whether the pair is ready.
- [x] 1.3 Save mode at creation and copy it on quick rematch. Implement organizer-only live mode updates with version checks and idempotent reconciliation. Verify both transitions, legacy creation and takeover, rejected non-organizer or terminal requests, live revision delivery, and identical replay after lost mode-change confirmation.
- [x] 1.4 Enforce mode and rally history at the point write. Verify that concurrent claims from the same score save exactly one point, a later claim against a fresh score succeeds, a participant cannot award an opponent's point, stale mode actions cannot save after a round trip, and a committed action with a lost reply is confirmed once.
- [x] 1.5 Extend correction target lookup and authorization for the two-watch roles. Verify self undo and redo, organizer correction of either side, organizer-only redo of their correction, rejection after a newer action or mode change, redo invalidation after a new point, and undo and redo of a winning point while corrections are allowed. Run the D1 integration suite.

## 2. Web

- [x] 2.1 Add the setup selector and saved mode display. Check manual choice and late or stale readiness updates with both a two-player roster and a larger roster.
- [x] 2.2 Show mode-aware score and correction controls and organizer switches. Verify from a second browser session that a live update refreshes both roles and controls, and a stale request surfaces the current score. Run the web workspace checks.

## 3. Android phone and Wear OS

- [ ] 3.1 Add shared scoring protocol fields and compatible-watch readiness reporting through the Wear OS Data Layer. Verify a matching watch reports readiness with the signed-in phone, a legacy or unavailable watch leaves it unknown, and an account change cannot forward old actions.
- [ ] 3.2 Add the game setup selector, mode-aware scoreboard, corrections, and organizer switches on the phone. Verify an explicit selection survives readiness refresh and a switch keeps the selected game and confirmed score.
- [x] 3.3 Add local Tap and Swipe selection, one pending two-watch claim, exact local undo, and authorized watch management actions. Verify the watch retains its preference across restart, ignores the unused gesture, reconciles a lost reply or mode switch, and still supports the existing single-scorer gestures. Build both Android targets and run mobile and Wear OS lint.

## 4. iPhone and Apple Watch

- [ ] 4.1 Add the Swift protocol fields and paired-watch readiness reporting through Watch Connectivity. Verify compatible pairing and account-scoped forwarding, and exercise an updated phone with an incompatible watch without treating it as ready.
- [ ] 4.2 Add the game setup selector, mode-aware scoreboard, corrections, and organizer switches on iPhone. Verify manual choice, readiness refresh, role updates, and persistence of the selected game across a switch.
- [ ] 4.3 Add local Tap and Swipe selection, one pending two-watch claim, exact local undo, and authorized management actions on Apple Watch. Exercise preference persistence, gesture and VoiceOver actions, queue cancellation, stale claim rollback, and lost reply or mode switch reconciliation. Build both Apple targets and run the shared Swift and iPhone tests.

## 5. Shared match verification

- [ ] 5.1 Play a staged game with a Wear OS player and an Apple Watch player, using fictional accounts and web as an observer. Verify the two-watch default, manual override when readiness is unknown, exact invitation game, different gesture preferences, live score and serve agreement, a competing rally claim, self undo and redo, and an organizer-only redo.
- [ ] 5.2 Repeat with one watch disconnected and a write reply lost. Verify organizer takeover from the confirmed score, clear feedback for the unsaved claim after reconnect, explicit return to two-watch scoring, and correct mode and empty history in the quick rematch. Smoke-test supported same-platform pairs and the legacy one-scorer flow. Run `npm run check`.
- [x] 5.3 Review the public showcase against the changed screens. Update affected copy and recapture any affected app screenshots with fictional players. If the showcase changes, verify `/about` at desktop and phone widths.
