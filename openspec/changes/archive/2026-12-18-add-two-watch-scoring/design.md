# Design

## Context

The competition service currently uses the game organizer as the only scorer. Taking over a one-scorer game transfers that role. The backend already persists point and correction commands with stable action IDs, and corrections name the exact target and expected history sequence. Both watch apps forward through a signed-in phone and reconcile from saved snapshots. See the [proposal](proposal.md) and [repository architecture](../../../ARCHITECTURE.md).

## Goals / Non-Goals

- Keep one authoritative game, rally history, and set of correction targets across clients.
- Use the existing Wear OS and Apple Watch pairing transports, authorization, score projection, and live revision feed.
- Keep watch discovery within each existing phone pairing. Report only readiness to Uchiva, with no cross-platform discovery protocol, public device directory, or direct watch-to-watch transport.

## Decisions

### Expire watch readiness independently of game permissions

The signed-in Android phone checks for a reachable Wear OS scoring capability and confirms the watch supports the new pairing protocol. The signed-in iPhone checks its activated Watch Connectivity session for the paired, installed app and confirms compatible watch support through the pairing exchange. An installed app or a transient reachability flag alone provides insufficient evidence for the cross-player default.

The phone reports readiness for its own authenticated application session. The backend stores one short-lived readiness record per session in D1, with a server-stamped expiry and an index for current-session lookup. Renew on successful pairing evidence while the app can observe it. Clear on known unpairing or incompatibility. Expiration, sign-out, revoked sessions and account deletion remove a report from consideration. Another valid session for the same player can independently report readiness. Keep live queries and cleanup bounded by expiring or deleting stale records.

Expose only whether both selected players have recent compatible reports, through an authenticated competition-scoped setup read. Require the caller and selected pair to satisfy the existing game setup rules. Return unknown when readiness is missing or stale, including before a phone first reports. Use the same read on web and both phones. Keep an explicit draft choice through readiness refreshes and save the mode shown at submission. A readiness report influences the default and does not grant scoring access or change a saved mode. A watch being installed and ready earlier cannot guarantee it is available throughout the game.

### Keep the game organizer when switching modes

Add a scoring mode and monotonically increasing mode version to each game. Existing and legacy-created games start in one-scorer mode at version zero. New two-watch games start with a nonzero version. Add the mode, version, history sequence, and viewer-specific action permissions to the existing game and watch snapshots where each is needed.

Add an organizer-only mode update with a stable action ID, expected mode version, and requested mode. In the same D1 batch, conditionally verify the organizer and open game, save the new mode and incremented version, record an idempotency receipt, and advance the competition revision. Keep the receipt with the game in a small table so a mode change does not add a rally or affect undo or redo targets. Reconcile a lost confirmation using the same request identity and the latest snapshot. Require a deliberate organizer action to restore two-watch scoring. Both watches can show the new mode after the existing revision hint or snapshot refresh.

Keep the existing transfer of organizer in one-scorer mode. Reject transfer requests in two-watch mode, where the game organizer already has an explicit switch action. Quick rematch copies the source's last saved mode into a fresh game with its own initial version. This preserves a decision to play with one scorer after a drop-out and keeps the fast rematch flow predictable. Starting a new game uses the setup default again.

### Atomically claim the next rally from a saved history position

Extend the point action forwarded by the phone to include the saved mode version and, in two-watch mode, the expected game history sequence. Bind the caller to the signed-in phone account and the selected game. The two-watch write requires the actor to be one of the players and the point recipient to be that same player. Phone and web scoreboards offer management controls during two-watch scoring and let the organizer award either side after switching to one scorer.

Enforce mode version, two-watch history sequence, actor, and live-game status in the conditional D1 command insert. Keep that insert adjacent to the existing point projection, event append, and revision update in the ordered batch. Two different claims for the same history sequence race at that insert. The first valid write advances history and the second returns a conflict with enough information to refresh. A mode change races at the same persistence boundary. First check for an existing matching action from the same authorized actor so a committed point with a lost reply can still be reconciled after a mode switch or game end. A reused ID with different content conflicts.

The saved history sequence identifies the next rally shown on both watches. Two players can still tap for different physical rallies while one of their watches has a stale score. In that case the stale watch shows that its claim failed and requires a fresh gesture after refresh if the point belongs to a later rally. This makes ambiguous cases visible without inferring their order from device clocks. A delayed request is never silently rebased to a new rally.

### Use the existing correction history with actor-aware permissions

Extend the current correction target lookup to use the point's recipient and actor, plus the actor who performed the still-effective undo. Keep one shared stack. In two-watch mode a participant can undo only the latest eligible point they recorded for themselves and redo only their own eligible undo of their point. The organizer's labeled management controls can undo or redo either player's eligible point. When the organizer undoes the other player's point, the other player cannot redo it. The watch hold remains scoped to the wearer's own eligible point.

Keep the existing history sequence and exact target preconditions for corrections, add the mode version precondition, and enforce target eligibility and authority as part of the guarded write. Retry an uncertain correction with the original action ID, target, sequence, and mode version. Preserve the existing rules for when a result is locked and for recalculating serve, score, elapsed time, winner, and rally history. Saving a new rally clears redo. If the wrong side won a disputed rally, the organizer can undo that latest point and the winner can submit a fresh claim. If a watch is unavailable, the organizer can switch to one scorer and enter the intended score.

### Version the paired contracts and keep preference on the watch

Update the Android shared scoreboard protocol and the Apple shared Swift protocol with scoring mode, mode version, expected history sequence where needed, authorized targets, and a mode-update request. The Android mobile bridge and iPhone Watch Connectivity bridge attach the current authorized account to all writes and forward these fields unchanged. The watch applies the latest authorized snapshot for the selected game, ignoring late replies for previous scopes. A pairing that lacks the new protocol can continue legacy one-scorer scoring where the existing contract applies. In a game that requires mode-aware writes, present an update-needed state instead of guessing at permissions.

Store Tap or Swipe in each watch installation's local preferences. Reuse the existing gesture classifiers, direction thresholds, lockout, accessibility, and haptics. Route the selected gesture and the labeled accessibility action to the same own-point request. Leave the existing one-scorer gesture mapping and queue behavior in place.

In two-watch mode, persist one pending claim per watch and game before displaying its projection. Wait for a definitive reconciliation and current saved history before accepting another claim on that watch. A never-sent point can be canceled locally. A point that might have been sent can be undone only after its original outcome is known and it is still eligible. On takeover, refresh the game and flag unsaved claims on the originating watch when it reconnects. The organizer sees the confirmed score and is told to check any rally still pending with the players. To apply a missed point after review, enter a fresh scoring action in the current mode.

### Affected workspaces

| Surface       | Implementation boundary                                                                                                                                                                                                                        |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NestJS and D1 | Extend the competition controllers, service, and DAOs in `apps/backend`. Manage readiness through existing application-session identity. Add schema in `deploy/migrations` and integration coverage in `deploy/database.test.js`.              |
| Web           | Extend game setup, scoreboard controls, and saved snapshot reconciliation in `apps/web`. Use the existing competition query and live-update flow.                                                                                              |
| Android       | Extend setup, scoring, readiness reporting, and the Wear OS bridge in `apps/android/mobile`. Update contracts in `apps/android/shared` and gesture selection, correction, and queue reconciliation in `apps/android/wear`.                     |
| Apple         | Extend setup, scoring, readiness reporting, and the pairing bridge in `apps/apple/iPhone`. Update the shared Swift protocol and point queue under `apps/apple/Sources/UchivaCore`, and the scoring face and controls under `apps/apple/Watch`. |

## Risks / Trade-offs

- A phone can miss a background readiness refresh. Treat expired evidence as unknown and keep manual selection available.
- A slow link can leave the next intended rally without a fresh saved sequence. Show the pending state on the watch and allow organizer takeover while preserving confirmed points.
- A winning claim or correction can overlap with a mode change or competition closure. Let the conditional write determine which command wins and refresh all views from its committed revision.
- Older clients omit the mode version. Continue accepting their writes on games that have always used one scorer. Require a current mode version for new scoring, correction, and takeover writes after a game has entered two-watch mode, even if it is now back to one scorer. Existing matching action receipts remain reconcilable.

## Migration Plan

1. Add D1 columns for scoring mode and version, readiness records tied to application sessions, and mode-change receipts tied to games. Preserve existing games and history. Let session and game deletion remove their dependent records and cover that behavior in the existing account-deletion integration tests.
2. Verify the migration on an existing local D1 database. Deploy the migration before the compatible NestJS release and mode-aware clients. NestJS continues to compile parameterized SQL with Kysely and execute it through the private Worker intercept and the existing D1 binding.
3. Keep the additive schema and mode-version checks in service during rollback of a client or UI release. Once two-watch games have been created, any backend rollback must retain those checks so older requests cannot bypass saved scoring permissions.
