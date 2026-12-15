# Tasks

## 1. Backend and D1

- [ ] 1.1 Add the additive D1 migration and validated competition strategy field. Verify local migration preserves old competitions, games, and history, and that free-form competitions default to Alternate.
- [ ] 1.2 Assign and persist the first server in the atomic game creation path and record it in the creation event and both scoreboard reads. Add D1 coverage for all three strategies, reversed player order, mixed rosters, legacy and abandoned games, simultaneous starts, authorized rematches and replay.
- [ ] 1.3 Extend shared rule fixtures for service phase, 11- and 21-point rotations, deuce, undo, and terminal state. Verify backend computations pass the fixtures and run `npm test`.

## 2. Android phone and shared Kotlin

- [ ] 2.1 Add the competition creation choices and preview their behavior in the phone form. Verify the default, each saved selection, and compatibility when reads omit the strategy.
- [ ] 2.2 Decode and relay the optional first server in the watch bridge, implement the shared Kotlin rotation rule against the fixtures, and render the phone marker with accessible semantics. Verify both snapshot paths preserve the correct player ID. Run `:mobile:assembleDebug` and `:mobile:lintDebug`.

## 3. Wear OS

- [ ] 3.1 Add the rose marker and restrained glow to the serving player's row, with approachable contrast and an accessible state description. Verify it follows queued points, undo and rollback by player ID and clears for terminal or unknown state. Run `:wear:assembleDebug` and `:wear:lintDebug`.

## 4. Web and public showcase

- [ ] 4.1 Add the three strategy choices and an accessible serve marker to web competition and scoreboard UI using the saved game data and the shared fixtures. Verify the creation form and scoreboard at desktop and phone widths and run `npm run check`.
- [ ] 4.2 Review the showcase, update affected copy, and recapture affected scoreboard screenshots with fictional players. Verify `/about` on desktop and phone widths.

## 5. End-to-end verification

- [ ] 5.1 Create a free-form competition on web or phone, start a game, score through a serve switch and deuce on the paired watch, then undo and rematch. Verify both players' service indication follows the displayed score, and the rematch's first server matches the competition strategy on watch, phone, and web.
