# Tasks

## 1. Worker and web live updates

- [x] 1.1 Cover the missing voice save event in the Worker and Durable Object integration tests, then allow the exact voice save path to publish the committed revision. Verify voice points and undo reach subscribed viewers, while preview, preparation, rejected writes, and mismatched metadata emit no hint.
- [x] 1.2 Measure commit-to-event, event-to-snapshot, and snapshot-to-render on a separate phone browser for an equivalent manual and voice point. Verify the healthy stream updates before a poll and that hiding, locking, resuming, or reconnecting recovers the latest score and history.

## 2. NestJS, D1, and Worker diagnostics

- [x] 2.1 Add the authenticated selected-game scoreboard projection, using a consistent D1 read and the existing scoring eligibility rules. Verify participant read-only access, organizer actions, closed and rematched games, and rejection for a different game or an unauthorized caller in the D1 integration suite.
- [x] 2.2 Allow the original organizer to request confirmation of a scoped utterance from committed game commands. Verify that accepted points and undo can be correlated with the saved snapshot, repeated actions remain idempotent, and absent or foreign IDs cannot be reported as confirmed.
- [x] 2.3 Emit structured prepare, recognition, and save outcomes and timing under the existing observability configuration. Verify with a sample trace that request bodies, audio, transcripts, spoken aliases, and credentials are excluded.

## 3. Android phone relay and shared Wear protocol

- [x] 3.1 Record the baseline for View game to visible score and manual and voice save acknowledgement to visible score on the same watch and paired phone. Include cold and warm opens and record phone discovery, Data Layer, and API timing separately.
- [x] 3.2 Use the selected-game projection for Wear refreshes and add an optional confirmed snapshot to manual and voice save replies. Verify mixed phone and watch builds, fallback when the new API is unavailable, and a successful save response when the optional post-save read times out.
- [x] 3.3 Relay uncertain-save reconciliation with the original game and action scope. Add correlated phone delivery and API timing diagnostics and verify an interrupted Wear handoff and a lost save response remain distinguishable.

## 4. Wear OS scoreboard and voice

- [x] 4.1 Reuse the reachable phone and apply the optional returned snapshot, incoming revision hints, and recovery reads through one update path. Verify opening uses the selected game, acknowledgement can update it without another Wear message, and stale snapshots cannot roll back a score, correction target, or dismissal.
- [x] 4.2 Replace per-game arming with account-scoped opt-in and mute. Tie automatic listening and recovery to the current authorized game, unlock, foreground state, and microphone permission. Verify new and returning users, denial, preview, spectator access, account changes, and disconnect/reconnect.
- [x] 4.3 Preserve the original utterance ID for an uncertain save across a restart and reconcile before re-enabling new voice actions. Simulate a commit with a dropped response and a save that never reaches the API. Verify the watch displays the appropriate recovery action and does not add a duplicate point.
- [x] 4.4 Drive the three-second switch-hands visual cue from the existing speech boundary and theme it with Uchiha tokens. Verify both participants, undo and replay of a boundary, reconnect, reduced motion, and the fallback when local speech is unavailable.
- [x] 4.5 Render Uchiha listening, recording, waiting, and failure glows with accessible states. Add the local retry cue, preserve unknown-save feedback, and ensure the watch cannot interpret either of its own spoken cues. Verify on a round Wear target with reduced motion and muted audio.
- [x] 4.6 Record local capture, discard, interruption, and resume outcomes without audio or transcripts. Verify one capture failure, one phone relay failure, and one recognition failure can be distinguished by their correlated diagnostics.

## 5. Cross-device verification

- [x] 5.1 Run a staged match with a physical Wear watch, paired Android phone, and a separate signed-in phone browser. Exercise manual and voice scoring, voice undo, switch hands, a rejected clip, Bluetooth loss, and browser lock and resume. Confirm all displays agree with saved history and foreground observers receive voice revisions before polling.
- [x] 5.2 Repeat the baseline timings on the same devices and compare the median and slower runs for opening, acknowledgement-to-render, and browser commit-to-display. Confirm fewer discovery calls and competition-wide reads and record the sustained match behavior after wrist lowering.
- [x] 5.3 Run `npm run check` from the repository root and `./gradlew :mobile:assembleDebug :mobile:lintDebug :wear:assembleDebug :wear:lintDebug` from `apps/android`. Record the results and any device coverage that remains pending.

The repository checks and both Android build and lint checks passed. The round Wear emulator used a simulated phone relay for cue, consent, refresh, diagnostics, and save recovery checks. The project owner confirmed completion of the physical paired-device match, mixed-version pairing, and phone-browser timing checks.
