# Tasks

## 1. Apple project and parity baseline

- [ ] 1.1 Confirm the parity baseline against the main identity, deletion, Stats, first-serve, and watch scoreboard requirements. Check the planned Apple flows against installed Android and Wear OS builds and record any differences that affect parity.
- [ ] 1.2 Create the Xcode project in `apps/apple` with iPhone, Apple Watch, and test targets and a shared Swift module. Extend Uchiva token generation to Swift. Verify both targets build, the phone and watch install as a companion pair, and `npm run check:tokens` passes from the repository root.

## 2. iPhone application sessions

- [ ] 2.1 Implement Cloudflare Access OAuth and the existing Uchiva session exchange with a configurable HTTPS origin. Document the staging callback and verify on a physical iPhone that an approved existing player reaches the API, a new player reaches registration, and a denied or canceled sign-in stays signed out.
- [ ] 2.2 Implement Keychain-backed restore, renewal, and sign-out, plus the account menu entry for the existing verified deletion flow. Exercise restart, transient renewal failure, revoked credentials, and account switching. Verify sign-out on iPhone preserves the player's separate web session.

## 3. Apple Watch pairing and scoring

- [ ] 3.1 Implement the versioned Watch Connectivity exchange for account scope, offers, selected-game snapshots, and revision hints. Verify exact-game discovery for the creator and invited player, missing or incompatible companion states, and a fresh authorized snapshot after reconnection.
- [ ] 3.2 Implement the durable watch point queue, optimistic score projection, and iPhone forwarding through the existing API. Verify ordered delivery, a lost reply after commit, a restart with pending points, queue saturation, rollback, and account or game mismatch. In a staged match, confirm a point from a physical Apple Watch with the paired iPhone locked and the debugger detached.
- [ ] 3.3 Build the two-row score and management screens with full-face tap, right-to-left swipe, hold-and-release, and vertical page navigation. Verify the one-second point lockout, idle return from management, rejection of accidental contact, and equivalent named VoiceOver actions on hardware.
- [ ] 3.4 Implement exact-target hold-to-undo and management actions for undo, redo, takeover, and finish. Verify a never-sent point is removed locally, a lost acknowledgement is settled before undo, a newer action makes the old target ineligible, and role or dismissal changes reconcile on other clients.
- [ ] 3.5 Add and follow confirmed rematches. Verify a lost reply resolves to the same successor, an eligible participant follows a new successor, and deliberately reopened history stays on the source game.
- [ ] 3.6 Add the serve indicator, distinct haptics, and Reduce Motion-compatible switch-hands and rollback cues. Check serve before and at deuce on saved and projected scores. On physical Apple Watch, verify wrist-down transitions, resume with and without Always On, and recovery after missed updates without repeating a cue for the same point.
- [ ] 3.7 Implement paired invitation handoff and watch cleanup on sign-out, account change, and deletion. Verify the exact invitation opens or is offered on the phone and the watch clears the prior session's games and commands on its first successful reconnect.

## 4. iPhone feature parity

- [ ] 4.1 Build the iPhone app shell, navigation, registration, directory, profiles, avatar editing, and friendships. Verify the same player profile and friend state on iPhone and Android, including crop, replace, and remove with persisted avatar results.
- [ ] 4.2 Build competition creation and detail, roster suggestions and wins, game setup, and first-serve strategies. Verify iPhone creates valid competitions and games that Android and web can open and that serve assignment agrees across clients.
- [ ] 4.3 Build the scoreboard, elapsed time, serving indicator, and authorized scoring and game actions. Wire revision hints, reconnect, and foreground recovery to the same refresh path. Verify missed and duplicate hints, takeover, point retry, corrections, abandonment, competition closure, and confirmed rematch following against a second client.
- [ ] 4.4 Build invitation presentation, opening, and dismissal. Verify a foreground invitation keeps the current screen in place, an invitation received while away is found on return, and other clients clear a handled invitation.
- [ ] 4.5 Build saved rally history and head-to-head Stats with opponent selection, pagination, and accessible rally details. Verify sparse and failed reads, a corrected score in history, and return from an older game's scoreboard to the same Stats opponent and page.

## 5. Showcase and distribution preparation

- [ ] 5.1 Document how to build, pair, and verify Apple targets and how to configure the Access callback. Update the platform inventory in the README, architecture documentation, and OpenSpec project context. Verify the documented Xcode build and staging sign-in steps on the supported device pair.
- [ ] 5.2 Prepare signing and the selected Apple distribution path, including account deletion access and applicable review requirements for the configured identity provider. Verify a signed build installs on iPhone and its paired watch.
- [ ] 5.3 Update the public showcase copy and capture iPhone and watch screenshots from the actual apps with fictional players. Verify `/about` at desktop and phone widths, and time availability claims to the intended release audience.

## 6. Cross-platform verification

- [ ] 6.1 Play a staged match with fictional players using iPhone and Apple Watch on one side and an Android or Wear OS participant on the other, with web observing. Verify invitations, service, scoring, takeover, a saved correction, finish, and rematch against the same saved game IDs and scores across clients.
- [ ] 6.2 Repeat with the paired iPhone locked, the watch dimmed or suspended, a temporary disconnect, and a lost acknowledgement. Verify queued points save exactly once, stale actions are rejected following takeover or account changes, and sign-out or deletion clears private state on reconnect.
- [ ] 6.3 Run Apple target builds and tests and the repository's `npm run check`. Verify Android and Wear OS still build with the shared theme generation and complete their paired manual scoring smoke test.
