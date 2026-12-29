# Tasks

## 1. NestJS, PostgreSQL, and private storage

- [x] 1.1 Add the bounded player-name search and per-player rate limit. Verify admission, Unicode case and normalization, literal punctuation, empty and one-character inputs, result order and cap, inaccessible accounts, and shared quota in integration tests. Verify expired counters are pruned and runtime grants work after the versioned migration.
- [x] 1.2 Include eligible counterparty names in friendship responses and recheck request targets. Verify outgoing, incoming, acceptance, and suspension behavior across distinct signed-in users.
- [x] 1.3 Add the caller's top three eligible roster suggestions. Verify ranking and ties, participant-only and completed-game counts, guest and suspension filtering, and access for an approved player without analytics entitlement.
- [x] 1.4 Replace player projections at non-admin HTTP response boundaries to omit photo information everywhere and omit email from all other-player records, while preserving the caller's verified email on verified self-account flows (session bootstrap, registration/approval, `/api/me`, profile/photo updates, and verified account-deletion options). Verify registration, bootstrap, renewals, profile changes, deletion targeting, and owner moderation, including nested competition, invitation, scoreboard, stats, and watch-setup data.
- [x] 1.5 Implement authorized photo reads and preserve self-service upload, replacement, and removal. Verify self and accepted friends can read current photos. Verify pending requests, unrelated players, suspended or deleting accounts, and non-friend moderators receive no image, including on conditional requests. Check private cache headers and that replacement and removal still queue cleanup.
- [x] 1.6 Scope `GET /api/players` to the caller and active, approved accepted friends. Retire the legacy versioned image route at cutover and document both responses in `ARCHITECTURE.md`. Verify scoped, non-storable list responses and confirm former image URLs respect the new access rule during overlap and give a non-storable gone response after retirement.

## 2. Web

- [x] 2.1 Replace the global React query with viewer-scoped relationships and query-scoped player search. Verify blank, empty, retry, and throttled states, stale-result handling, and connecting to a player by name.
- [x] 2.2 Add roster search and frequent opponents and preserve selections, roles, accepted-friend defaults, and guests. Verify sorting, duplicate names, overlapping suggestions, and submitting across multiple searches.
- [x] 2.3 Use photo-free player models while preserving verified self-email in registration and deletion flows, and load photos through the authorized image route. Verify upload, replacement, removal, accepted-friend photos, and fallback initials, including after switching viewers. Verify registration, profile editing, and account deletion on desktop and phone widths. Run web type and production builds and update affected showcase assets and copy with fictional players. If edited, check `/about` at desktop and phone widths.

## 3. Android phone and Wear OS

- [ ] 3.1 Update Android authentication and player models, directory state, and profile screens. Verify registration, search, friendship refresh, photo editing and authorized reads, and an upgrade from a build with cached avatars.
- [ ] 3.2 Add roster search and frequent opponents using independently loaded selections. Run Android phone lint and build, and verify creation with a non-friend and a guest after changing the query.
- [ ] 3.3 Verify the Wear OS bridge sends only scoped competition and game data. Build and lint the watch target and start and score a match from a paired Wear OS device.

## 4. iPhone and Apple Watch

- [ ] 4.1 Update UchivaCore identity decoding, the iPhone session and directory, and profile views to use sanitized responses and the authorized image route. Verify registration, name search, friendship actions, photo cropping and self-management, and an upgrade from cached avatars.
- [ ] 4.2 Add iPhone roster search and frequent opponents. Verify selected roles survive a search change and the saved roster contains the intended players and guests.
- [x] 4.3 Run Swift tests, iPhone XCTest, and the watch scheme build. Verify Watch Connectivity and the Live Activity retain the expected names and scores without carrying removed profile fields.

## 5. Cross-client rollout and verification

- [ ] 5.1 Verify the cutover on a trusted staging origin. Discover a player by name, verify fallback initials before acceptance, then accept the request on another client and verify both players can see each other's photos. Create a competition with a different non-friend, verify their photo stays hidden, finish a match through a paired watch, and confirm the opponent can appear in the next roster's scoped suggestions. Check the scoped player list and retired versioned avatar route at cutover.
- [x] 5.2 Run `npm run check` and the PostgreSQL integration suite from the root. Verify pre-cutover migration, sanitized responses, the scoped player list, retired image route rejection, and the cutover rollback plan. Review the privacy policy, public deletion copy, and release data-disclosure documentation for any claims about photos or directory visibility that need updating.
