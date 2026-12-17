# Design

## Context

Android signs in through Cloudflare Access and exchanges the verified identity for an Uchiva application session. Its Wear OS companion reads game state and submits actions through the phone. NestJS owns scoring, authorization, history, and persistence. The Worker can send competition revision hints after a save. Clients fetch the current authorized snapshot when they receive a hint or return to the foreground. See [the proposal](proposal.md) and [repository architecture](../../../ARCHITECTURE.md).

## Goals

- Share the same account, authoritative game state, and authorization across all clients.
- Preserve the meaning and feel of wrist scoring during foreground play, wrist-down transitions, and temporary loss of the phone connection.
- Keep phone credentials on the iPhone. Use the paired watch as a scoped input and display for an authorized game.

## Decisions

### Native targets and shared models

Put the Xcode project under `apps/apple` with iPhone, Apple Watch, and test targets. The iPhone owns the API client, session, profile, feature state, and watch bridge. The watch owns gesture handling, accessible actions, the selected-game display, haptics, and the durable action queue. A shared Swift module holds the paired message types and pure score projection. Use the existing Uchiva mark and extend generation from `design/uchiva/tokens.json` to Swift so the colors and typography stay aligned. Native views give both apps access to the system sign-in, pairing, accessibility, and watch lifecycle APIs.

### Sign-in and session ownership

Use `ASWebAuthenticationSession` on iPhone for the same Cloudflare Access OAuth discovery, authorization code with S256 PKCE, and Uchiva session exchange used on Android. Register an exact iPhone redirect URI alongside Android's in the staging Access application. Validate the callback against the pending sign-in and keep credentials in device-only Keychain storage. Evaluate access after first unlock for the credential the companion needs while the phone is locked. Treat an unavailable Keychain item after reboot as recoverable by unlocking the phone.

The iPhone validates the paired session, current player, and selected references before serving the watch. Each phone sign-in has an opaque scope identifier shared with the watch for queue isolation. Renewal preserves the scope. Sign-out, deletion or revocation reported by the API, and a different account invalidate it. Clear the watch's cached private state and pending actions when it learns the scope ended, including on its first reconnect. A stale message cannot reopen the previous account's game or execute under the new account. Initiate deletion from the iPhone account menu with a direct route to the existing ownership-verification and deletion flow. [Apple authentication sessions](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession) · [Cloudflare Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/) · [Apple Keychain accessibility](https://developer.apple.com/documentation/security/ksecattraccessibleafterfirstunlockthisdeviceonly)

### Paired messages and authoritative state

Use Watch Connectivity interactive messages for authorized offers, selected-game snapshots, invitation handoff, and command replies. Use application context for the latest account and revision hints. The watch requests a fresh snapshot on activation, reachability changes, and uncertain delivery, and while active when a remote save has yet to reach it. Context updates can be coalesced and are unsuitable for point delivery. A handoff carries an invitation reference. The iPhone resolves it against the current account and opens the exact game in the foreground or presents an action when the user returns.

Version the paired message envelope. Include account scope, competition ID, and game ID for a selected game. Commands carry a stable action ID, kind, and target, with an expected history version where the API supports it. A saved reply correlates to the command and its scope and carries the current snapshot or a verified successor reference. Distinguish auth loss, unavailable game, incompatible protocol, stale state, definite rejection, and uncertain delivery. The watch checks scope and revision before applying results. [Apple Watch Connectivity](https://developer.apple.com/documentation/watchconnectivity/transferring-data-with-watch-connectivity)

On iPhone, reuse the existing registered-player, competition, invitation, history, and analytics endpoints. Use the compact selected-game scoreboard response through the watch bridge. Route revision hints, reconnects, and foreground polling through one authorized refresh path. The NestJS service remains authoritative for permissions, score rules, serve assignment, corrections, and rematch identity. NestJS continues to persist through the private D1 binding. No schema migration is expected.

### Point delivery, correction, and game changes

Persist an ordered, bounded queue keyed to the paired account scope and selected game. Project the live display by applying pending points to the latest saved snapshot in order, updating the next server and switch-hands cue from that displayed score. Mark an entry as attempted before sending it. Remove it only after authoritative confirmation, a definite rejection, or an eligible local undo that proves it was never sent. Retry an uncertain write with the original action ID where the API deduplicates it, including after process restart. A transport receipt by itself leaves a point pending. Stop accepting points at the queue limit or a projected terminal score. If the server rejects an action, refresh and remove the rejected projection, explain the change, and apply the remaining queue only where the current scope, game, and permissions allow it.

For hold-to-undo, keep the exact point selected at release. Remove it locally if it was never attempted. For an uncertain attempt, reconcile its original action before using the server's correction target and expected history version. If another action supersedes it, show that the undo could not be applied. For takeover and finish, reconcile the current role or dismissal before deciding whether another request is appropriate. Rematch retries preserve the action ID and source. Follow a verified successor only for an eligible participant viewing its source when the new game was saved, or after the initiator's confirmed rematch. Keep deliberately reopened history on the original game.

### Watch interaction and lifecycle

Use one full-face scoring surface with the wearer's row above the opponent's. Preserve tap, right-to-left swipe, stationary hold and release, and vertical page navigation as distinct outcomes. Provide named VoiceOver actions and Reduce Motion-compatible cues. Use system watch haptics with distinguishable meanings for scoring, undo, switch hands, and rollback. Validate gesture arbitration, wrist transitions, contact rejection, and haptic distinction on hardware and tune platform-specific thresholds from those results.

Use watchOS frontmost and Always On behavior for the selected game where available. Disable scoring during an inactive transition. Restore the selected game and reconcile when the app becomes active. A suspended watch or an unreachable iPhone may delay remote changes. Show a clear last-known or pending state during that gap and recover on return. [Apple Watch Always On behavior](https://developer.apple.com/documentation/watchos-apps/designing-your-app-for-the-always-on-state) · [Apple Watch haptic types](https://developer.apple.com/documentation/watchkit/wkhaptictype)

## Risks and verification

- **Delivery while the phone is locked.** Test a locked and suspended iPhone after first unlock, with the Xcode debugger detached. Check wake-up, session renewal, lost replies, and reconnect with the same queued point IDs.
- **Wrist-down input and hardware differences.** Test the smallest supported watch layout and real wrist raises. Check resume with and without Always On, accidental touches, fast successive rallies, VoiceOver, Reduce Motion, and cue distinction.
- **Parity with the shipped Android and Wear OS apps.** Compare against the implemented manual-scoring, stacked board, first-serve, takeover, rematch, Stats, identity, and deletion flows when implementing. Use the main requirements as the baseline and check any remaining device verification recorded in the archives. [Main specifications](../../specs) · [Archived changes](../archive)

## Rollout

Prove sign-in and one paired match against the staging session origin and fictional players before broadening device testing. Confirm Xcode deployment targets and pairing on hardware, then prepare signing and the selected Apple distribution path. Review the Access sign-in and deletion flows for the chosen release channel. Update `/about` and its Apple screenshots when the apps are available to that audience. A halted rollout leaves saved games and accounts in the shared service, where they remain accessible through existing clients.
