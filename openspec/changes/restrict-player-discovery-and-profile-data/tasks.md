# Tasks

## 1. NestJS, PostgreSQL, and private storage

- [ ] 1.1 Add the bounded player-name search and per-player rate limit. Verify admission, Unicode case and normalization, literal punctuation, empty and one-character inputs, result order and cap, inaccessible accounts, and shared quota in integration tests. Verify expired counters are pruned and runtime grants work after the versioned migration.
- [ ] 1.2 Include eligible counterparty names in friendship responses and recheck request targets. Verify outgoing, incoming, acceptance, and suspension behavior across distinct signed-in users.
- [ ] 1.3 Add the caller's top three eligible roster suggestions. Verify ranking and ties, participant-only and completed-game counts, guest and suspension filtering, and access for an approved player without analytics entitlement.
- [ ] 1.4 Replace player projections at non-admin HTTP response boundaries and remove email from verified deletion options and registration responses. Verify registration, bootstrap, renewals, profile changes, deletion targeting, and owner moderation, including nested competition, invitation, scoreboard, stats, and watch-setup data.
- [ ] 1.5 Implement authorized photo reads and preserve self-service upload, replacement, and removal. Verify self and accepted friends can read current photos. Verify pending requests, unrelated players, suspended or deleting accounts, and non-friend moderators receive no image, including on conditional requests. Check private cache headers and that replacement and removal still queue cleanup.
- [ ] 1.6 Retire the directory and legacy versioned image route at cutover and document the new responses in `ARCHITECTURE.md`. Verify former image URLs respect the new access rule during overlap and give a non-storable gone response after retirement.

## 2. Web

- [ ] 2.1 Replace the global React query with viewer-scoped relationships and query-scoped player search. Verify blank, empty, retry, and throttled states, stale-result handling, and connecting to a player by name.
- [ ] 2.2 Add roster search and frequent opponents and preserve selections, roles, accepted-friend defaults, and guests. Verify sorting, duplicate names, overlapping suggestions, and submitting across multiple searches.
- [ ] 2.3 Use sanitized session and deletion responses and load photos through the authorized image route. Verify upload, replacement, removal, accepted-friend photos, and fallback initials, including after switching viewers. Verify registration, profile editing, and account deletion on desktop and phone widths. Run web type and production builds and update affected showcase assets and copy with fictional players. If edited, check `/about` at desktop and phone widths.

## 3. Android phone and Wear OS

- [ ] 3.1 Update Android authentication and player models, directory state, and profile screens. Verify registration, search, friendship refresh, photo editing and authorized reads, and an upgrade from a build with cached avatars.
- [ ] 3.2 Add roster search and frequent opponents using independently loaded selections. Run Android phone lint and build, and verify creation with a non-friend and a guest after changing the query.
- [ ] 3.3 Verify the Wear OS bridge sends only scoped competition and game data. Build and lint the watch target and start and score a match from a paired Wear OS device.

## 4. iPhone and Apple Watch

- [ ] 4.1 Update UchivaCore identity decoding, the iPhone session and directory, and profile views to use sanitized responses and the authorized image route. Verify registration, name search, friendship actions, photo cropping and self-management, and an upgrade from cached avatars.
- [ ] 4.2 Add iPhone roster search and frequent opponents. Verify selected roles survive a search change and the saved roster contains the intended players and guests.
- [ ] 4.3 Run Swift tests, iPhone XCTest, and the watch scheme build. Verify Watch Connectivity and the Live Activity retain the expected names and scores without carrying removed profile fields.

## 5. Cross-client rollout and verification

- [ ] 5.1 Verify the cutover on a trusted staging origin. Discover a player by name, verify fallback initials before acceptance, then accept the request on another client and verify both players can see each other's photos. Create a competition with a different non-friend, verify their photo stays hidden, finish a match through a paired watch, and confirm the opponent can appear in the next roster's scoped suggestions. Check old and new clients during the contract transition.
- [ ] 5.2 Run `npm run check` and the PostgreSQL integration suite from the root. Verify pre-cutover migration, sanitized responses, old-route rejection, and the cutover rollback plan. Review the privacy policy, public deletion copy, and release data-disclosure documentation for any claims about photos or directory visibility that need updating.

## Workflow follow-up

- Sync or archive `auto-approve-new-players` before applying these registration spec deltas so they build on the current automatic-approval contract.
