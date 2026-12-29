# Tasks

## 1. NestJS and PostgreSQL

- [x] 1.1 Resolve the viewer and existing owner flag from the verified application principal. Add the common game and competition predicates in competition persistence. Exercise owner, participant, current game organizer, unrelated viewer, pending friendship, accepted friends of one or both competitors, and guest pairings in the PostgreSQL suite.
- [x] 1.2 Apply the predicates to list, detail, paired scoreboard, history, and rematch references. Compute roster wins from visible results. Verify hidden and missing direct reads match, mixed-result lists and win totals agree, and the owner sees all available games using the same routes. Run Stats regression cases for a player who played a non-friend.
- [x] 1.3 Gate operator self-join and game mutations within their transaction boundaries, carrying the actor through each response projection. Cover hidden-game takeover and action rejection, scorer handoff, retry and rematch behavior, and closing a competition that contains hidden games. Verify actionable notifications and readiness responses expose only data permitted for their recipients.
- [x] 1.4 Authorize SSE connection and delivery using the subscriber's visible projection. Exercise subscription denial, visible updates without polling, hidden-only changes, loss of eligibility, and concurrent updates using `deploy/competition-events-postgres.test.js` and the API integration suite. Verify query plans and event fan-out under the existing pool and lease bounds. Document the visibility check and live reconciliation in `ARCHITECTURE.md`.

## 2. Web dashboard

- [x] 2.1 Update competition query and route reconciliation to clear hidden selections and stale game history, refresh viewer-scoped lists, and handle visibility changes at equal revisions. Verify desktop and phone layouts with a hidden saved link, a newly accepted friendship, and an admin viewing the same competition. Run `npm run check -w @uchiva/web` and `npm run build -w @uchiva/web`.
- [x] 2.2 Review the public showcase and privacy copy for the updated access rules. Update affected text and recapture any affected showcase screenshots with fictional players. If the showcase changes, verify `/about` at desktop and phone widths.

## 3. Android phone and Wear OS

- [ ] 3.1 Handle a denied competition or game in the Android phone competition state and watch bridge. Verify list and detail refresh, direct-link denial, and the unavailable handoff from a remembered watch game with the Android phone emulator. Build and lint `:mobile` Debug.
- [ ] 3.2 Clear an unavailable scoreboard and its pending actions in Wear OS after a definitive result from the phone. Exercise the available-game path, lost eligibility, and temporary offline retries with the watch contract tests and a paired emulator. Build and lint `:wear` Debug.

## 4. iPhone, iPad, and Apple Watch

- [ ] 4.1 Handle denied competition and scoreboard reads in the iPhone competition store and phone watch bridge. Update the selected game's Live Activity when access is lost. Verify direct links, permission changes during foreground refresh, and watch handoff using iPhone tests and simulator runs for iPhone and iPad.
- [ ] 4.2 Clear denied scoreboard state and pending actions on Apple Watch while keeping offline retries for eligible games. Verify protocol compatibility using `swift test --package-path apps/apple` and paired simulation, then build the `Uchiva` and `UchivaWatch` schemes.

## 5. Cross-client verification

- [ ] 5.1 With fictional players, play a match between non-friends using a phone and paired watch. Confirm both players and the Uchiva owner can open it on another client, a spectator with one accepted friendship sees no game or wins, and accepting the second friendship makes the game and rally history appear on refresh. Play an unrelated match in the same competition and verify it stays hidden from the spectator during live updates and when opening a saved link.
- [ ] 5.2 Verify access loss after scorer handoff on a paired device, ensure the game continues for eligible viewers, and replay the access matrix against a supported prior native build. Run `npm run check` and `npm test` from the repository root.
