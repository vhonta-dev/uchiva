# Tasks

## 1. NestJS and D1

- [x] 1.1 Enforce participation eligibility at creation, rematch and reopening, including concurrent writes and existing overlaps. Return an actionable participation conflict.
- [x] 1.2 Allow participant abandonment while preserving organizer authority and history.
- [x] 1.3 Add authenticated active-game discovery and current-invitation filtering. Verify invitation acknowledgement and terminal games never revive older notices.
- [x] 1.4 Update affected test fixtures and verify concurrency, rematch retry, correction, authorization, discovery and invitations in local D1.

## 2. Clients

- [x] 2.1 Update web, Android and iPhone abandonment and conflict handling.
- [x] 2.2 Relay server active games through Android and iPhone and prioritize them on Wear OS and Apple Watch, including recovery of legacy overlaps and pending actions.
- [ ] 2.3 Exercise active discovery after web creation and acknowledgement, terminal game exit, account switching and reconnect with both watch platforms. Backend integration and native offer-state/bridge regressions pass. A complete paired-device session against a staging API with fictional players remains to be verified.

## 3. Verification

- [x] 3.1 Run web/backend checks and native builds and tests.
- [x] 3.2 Review the public showcase and verify changed copy/screenshots at desktop and phone widths.
