# Tasks

## 1. Backend and D1 integration

- [x] 1.1 Extend the existing rematch request and response with action identity, expected source version, and committed successor identity. Verify old request compatibility and validation of organizer, source membership, and stale result.
- [x] 1.2 Gate creation and dependent history, invitation and revision writes on an atomic single-successor insert. Add D1 coverage for concurrent web and watch requests, replay after a lost response, earlier duplicate children, and races with correction and competition closure. Expose eligible successor data on the compact watch read. Run `npm test`.

## 2. Android phone and web

- [x] 2.1 Implement the additive Wear command and snapshot exchange in shared Kotlin and the authorized phone bridge. Verify the reply references the same account, competition and source, and that absent fields on older builds leave the scoreboard usable. Run `:mobile:assembleDebug` and `:mobile:lintDebug`.
- [x] 2.2 Update phone and web Rematch eligibility, request identity, and refresh paths using the same API. Verify they follow the saved child after a retry and disable creation on historic source games with a successor. Run `npm run check` from the repository root.

## 3. Wear OS interface and recovery

- [x] 3.1 Render Rematch beneath the confirmed result and keep the pager gesture available over the button. Verify an upward swipe reaches Finish without issuing the rematch command and test read-only, pending-final-point, and already-rematched states.
- [x] 3.2 Persist pending actions and follow confirmed successors using the source view revision and validated references. Exercise a lost reply, a completion observed by a read, a genuine newer dismissal, and reopening an older result. Run Wear JVM tests, `:wear:assembleDebug`, and `:wear:lintDebug`.

## 4. Public showcase

- [x] 4.1 Update the watch rematch copy and capture the watch's final score showing Rematch with fictional players. Verify `/about` on desktop and phone widths.

## 5. End-to-end verification

- [ ] 5.1 Finish a game on a paired watch and start a rematch while the opponent follows the source. Lose and recover the watch response and verify one saved child, one invitation for the opponent, and matching scores on watch, phone, and web. Repeat with an opponent opening the original result from history.
