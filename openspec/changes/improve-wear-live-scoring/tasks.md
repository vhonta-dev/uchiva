# Tasks

## 1. Wear OS layout and input

- [x] 1.1 Reproduce the reported half-face tap behavior on a round device and exercise both rows with gesture logs. Build the stacked Uchiha navy live face and verify taps above, below, between, and beside the score rows all award one wearer point when eligible.
- [x] 1.2 Add exclusive tap, swipe and hold outcomes with vertical pager handoff. Extend classifier tests for the point lockout, stationary release, movement, ambient, cancellation, multi-touch and palms. Verify a hold cannot emit a point and a swipe up still opens game actions.
- [ ] 1.3 Add distinct successful-undo feedback and keep the labeled Undo and Redo actions accessible. Verify the haptic feels different from point and switch-hands cues.

## 2. Wear OS point reconciliation

- [x] 2.1 Persist attempted delivery before the first send and update queue removal to require durable proof a point is unsent. Add queue regressions for timeout after a commit, retry backoff, process restart, and a failure to persist the queue.
- [x] 2.2 Route hold and management Undo through the same eligibility checks and correction request. Verify a fresh authorized target, an unsent point, a lost reply, and a newer conflicting action each produce the intended result. Run Wear JVM tests, `:wear:assembleDebug`, and `:wear:lintDebug`.

## 3. Public showcase

- [x] 3.1 Recapture the live watch screenshot on the stacked face with fictional players, review the scoring copy, and verify `/about` at desktop and phone widths.

## 4. End-to-end verification

- [ ] 4.1 Use a paired phone and round watch to award points anywhere on the live face and undo both a saved and a local point. Verify matching saved scores on phone and web, then repeat with a delayed or lost acknowledgement and confirm that another point cannot be undone by accident.
