# Tasks

## 1. Backend PostgreSQL foundation

- [x] 1.1 Add PostgreSQL driver and Kysely dialect, versioned migration runner and separate runtime/migration configuration. Verify isolated PostgreSQL connectivity, wrong-CA rejection, migration-role schema ownership, runtime denial of DDL, bounded pool and shutdown. Document the local database setup and commands.
- [x] 1.2 Implement the current-schema PostgreSQL baseline through D1 migration 0019, including foreign keys, checks, revision logic, views, indexes and explicit invitation ordering. Verify clean migration, repeat invocation, constraint rejection and preservation of the expected schema. Keep source D1 history for transfer.
- [x] 1.3 Add PostgreSQL transactions, consistent read snapshots and the invariant-sensitive write lock. Replace the D1 transport and shared query execution with native execution. Verify rollback, concurrent connections, safely converted row types, and database health/unavailable responses.
- [x] 1.4 Port player, roster, friendship, invitation and push subscription persistence. Verify unique normalized identity, avatar compare-and-swap, invitation ordering and relationship authorization against PostgreSQL.
- [x] 1.5 Port competition creation, game/rematch creation, scoring and closure, including all former `changes()` dependencies. Test concurrent game creation with a shared participant, overlapping closure and scoring, duplicate action IDs, terminal scores, revisions and one live game per player.
- [x] 1.6 Port event history, undo/redo, dismissal, scoring mode, two-watch rally claiming and stats reads to PostgreSQL, preserving recorded event order and response shapes. Verify existing golden scoring fixtures, consistent snapshots and concurrent stale claims/corrections using separate connections.
- [x] 1.7 Port session refresh, consumed-token and recovery transactions, lease/expiry and watch readiness queries. Test concurrent renewal, lost responses, duplicate grants, expiry and independent sign-out.
- [x] 1.8 Port bounded account deletion and pending-account isolation queries, foreign-key deletion ordering and claims/lease handling. Test overlapping game mutations, concurrent deletion claims, retry and unrelated game integrity.

## 2. Backend Firebase identity, approval and HTTP boundary

- [x] 2.1 Configure per-project Firebase token verification and administrative credentials with separate GCS and Firebase identity clients. Verify synthetic correct-project tokens, malformed/expired/revoked/disabled credentials, unverified identities, wrong issuer/audience and cross-project denial.
- [x] 2.2 Add the UID link and approval-state migrations. Implement first verified-email linking for existing players and UID-first lookup, conflicting UID denial and owner-assisted recovery for nonmatching Apple relay addresses. Test atomic competing links, repeat sign-in, provider linking, email privacy and migrated player IDs.
- [x] 2.3 Implement self-service profile requests, limited registration/status grants and approval-aware session issuance, renewal and authorization. Test pending/rejected/suspended accounts, concurrent repeat registration, re-approval, deletion-pending denial and existing approved profiles.
- [x] 2.4 Implement owner UID enrollment/configuration and authorized administration endpoints with private request details and attributable decisions. Verify direct non-owner calls, spoofed owner values, approve/reject/suspend/re-approve and revocation of sessions/grants/watch readiness without deleting historical games.
- [x] 2.5 Move cookie handling, Firebase bootstrap, web origin/CSRF checks and security headers into NestJS. Make route-level authorization explicit and remove caller-trusted former Worker headers and internal job route. Test safe public endpoints, forged identity/route headers, invalid or legacy session credentials, unauthorized cookie mutations, protected API categories and secure cookie issuance/refresh/logout.

## 3. Backend storage, events, notifications and deletion

- [ ] 3.1 Replace the R2 transport with private GCS client operations and per-player serialized upload/purge, retain normalization, version keys and cleanup queues. Test authorized downloads, concurrent upload/replace/removal/deletion, partial failures and late upload denial, including scoped live credentials in the candidate environment.
- [x] 3.2 Implement committed PostgreSQL revision notifications and authenticated Nest SSE streams using one dedicated listener. Test post-commit hints for points/closure/rematch/deletion, no hints from rollback, bounded subscribers and lease, denied subscriptions and reconnection/polling after disconnect.
- [x] 3.3 Integrate Web Push signing/encryption with the approved restricted HTTPS egress path, configured VAPID keys and subscription cleanup. Test approved and denied URL/redirects, timeout and expiration, one alert per action, and best-effort delivery independent of scoring transactions. Document push config and replacement-key re-enrollment.
- [x] 3.4 Run the deletion processor inside NestJS using non-overlapping bounded leases, resumable database work and graceful shutdown. Extend the job to include the verified Firebase UID, revoke application sessions and deny re-registration; support profile-less/pending applicants and verified owner-assisted deletion. Test restarts, concurrent claims and profile/identity ownership.
- [ ] 3.5 Implement recoverable GCS and Firebase erasure and private deletion receipts with retention bounded to recovery needs. Verify storage/provider partial failure, lost successful deletion response, idempotent retry for the recorded UID, approval data cleanup, unrelated game availability and a restored database containing a previously accepted deletion. Document receipt and recovery handling.

## 4. Web application

- [ ] 4.1 Add Firebase Google and Apple social sign-in using the registered web configuration and branded auth domain, exchange proof for HttpOnly application-session cookies, and handle cancellation and transient errors. Test desktop and mobile Safari, restricted browser storage, restore/renewal, sign-out and same-origin return navigation.
- [ ] 4.2 Implement the registration, pending/rejected/suspended status and retry/approval flow, identity conflict and assisted linking messaging. Verify an existing migrated account reaches its original profile and a new requester cannot browse private data until approved.
- [ ] 4.3 Implement the owner-only administration page using the backend approval endpoints. Test pending request review, approve/reject/suspend/re-approve, private email handling and non-owner denial, and check layouts at desktop and phone widths.
- [ ] 4.4 Update public deletion entry, fresh Firebase ownership verification, pending status and support route. Test with an uninstalled-app browser scenario, profile-less applicant and existing player, and sign-out/cache reconciliation when deletion is accepted.
- [ ] 4.5 Bundle and serve the public showcase, privacy and deletion pages through Nest, update sign-in and service-provider copy and actual retention disclosures, recapture affected showcase screenshots using fictional players, and verify /about and public deletion/privacy at desktop and phone widths. Run web type check and both builds.

## 5. Android phone and Wear OS

- [ ] 5.1 Add Firebase and registered Google/Apple provider integration to the existing Android application ID and approved signing configuration. Replace Cloudflare Managed OAuth discovery and callbacks with supported sign-in, exchange Firebase proof for existing app credentials and preserve Keystore storage and refresh semantics. Test provider cancellation, wrong callback/proof, offline retry, restart and sign-out.
- [ ] 5.2 Handle approval state, registration and existing-player linking/recovery. Verify fresh sign-in at cutover, pending-to-approved transition, old session invalidation, cross-account cache clearing and in-app account deletion navigation.
- [ ] 5.3 Verify existing Wear Data Layer scoring/readiness with refreshed phone sessions, two-watch claims and invitation handoff. Test revocation or account change clearing old scope and preventing stale queued actions from syncing with another account. Run Android mobile/wear unit tests, assembleDebug and affected lint tasks, and exercise a phone/watch pairing.

## 6. iPhone and Apple Watch

- [ ] 6.1 Register the Firebase iPhone configuration and supported Google and Sign in with Apple flows with existing bundle ID and signing capability. Replace Managed OAuth and exchange Firebase proof for the retained Keychain app-session contract. Test cancellation, restart, renewal recovery, sign-out and mismatched provider proof.
- [ ] 6.2 Implement registration and approval-state views, linking/recovery including Apple relay addresses, and fresh verified account deletion entry. Verify existing profile restoration, pending approval/denial and fresh sign-in after the legacy credential expires.
- [ ] 6.3 Verify Watch Connectivity readiness and account-scope reconciliation on sign-out, deletion, fresh sign-in and switch of player, including stale outbox actions and two-watch scoring. Run the Apple build and test workflow and an iPhone/Apple Watch pairing smoke test.

## 7. Data transfer rehearsal

- [x] 7.1 Implement operator export/import tooling and document commands from the repository root, including access-restricted D1 export, explicit invitation row-order export, object inventory, intentional credential exclusions, protected temporary file handling and repeated import into an empty destination. Verify using an isolated D1 fixture through the current source migration.
- [x] 7.2 Transform and import the source snapshot into the PostgreSQL baseline and new migrations using the migration role. Preserve durable identifiers, scores, revisions, command/event order, relationships, push subscriptions for compatible keys, pending jobs and cleanup state. Verify canonical counts/digests, orphan/constraint checks, correct sequence reseeding, reset leases, approved existing profiles and no legacy credential acceptance.
- [ ] 7.3 Copy private R2 objects to GCS by original key with size/checksum and content-type verification, including pending cleanup/deletion references. Verify imported avatar reads, interrupted-copy recovery and no public access. Document original VAPID key transfer or required re-subscription.
- [ ] 7.4 Rehearse end-to-end migration using synthetic or protected source data, including an existing player with game history, active game and invitation order, previous action replay, pending deletion and representative statistics. Verify restartable import and compare database/asset manifest without exposing personal data. Document the maintenance, rollback and recovery procedure.

## 8. Packaging and application delivery

- [ ] 8.1 Update container build/start, local development and test scripts to use PostgreSQL, GCS/Firebase test configuration and Nest-hosted web/public pages. Remove obsolete Worker-dependent runtime paths and Miniflare gateway tests after matching coverage is ported; retain the D1 export and migration history needed at cutover. Verify `npm run check`, production build and container startup/health with isolated PostgreSQL.
- [ ] 8.2 Implement protected-main image publishing using the shared Artifact Registry federation contract; publish a checked image for the assigned repository and report exact immutable digest and source revision. Verify denied unrelated registry access with the shared onboarding, and document release commands without exposing deployment credentials.
- [ ] 8.3 Update ARCHITECTURE, AGENTS guides, README, TODO entries and OpenSpec project context to reflect PostgreSQL/Kysely, Firebase, GCS, K3s/GitOps, local verification and production recovery. Remove obsolete Cloudflare app deployment instructions only after the migration procedure is captured. Verify documented local build, check, migration and release commands.

## 9. Coordinated production cutover

- [ ] 9.1 Coordinate with shared onboarding and identity changes. Confirm trusted candidate ingress, actual Google/Apple provider flows, owner UID, short-lived credential access, resource budget and backing services, and prepare distributed updated phone builds staged for fresh sign-in. Verify candidate image and client revisions against the approved release.
- [ ] 9.2 Agree on maintenance window and freeze Cloudflare mutations, scheduled cleanup and deployment automation; let in-flight operations drain. Take protected final snapshot and R2 inventory. Validate stable source counts, checksum manifest and recovery access before applying the final import.
- [ ] 9.3 Run final schema migrations, import and object transfer through the operations path, verify all durable data and pending deletion work, ensure legacy sessions are invalid and check the new release before enabling writes. Coordinate rollback on failed integrity checks with shared onboarding.
- [ ] 9.4 Switch production routing with the shared operator, verify trusted HTTPS and fresh Google/Apple login from web, Android and iPhone, owner approval, private avatars, live updates, both paired watch flows and scoring/retry behavior. Confirm account deletion, notifications and recovery export using synthetic test accounts without altering unrelated games.
- [ ] 9.5 Verify new writes remain authoritative, backup recency, isolated recovery and receipt reconciliation, and actual retention disclosures. After verified operation and agreed source recovery retention, retire obsolete Uchiva-specific Cloudflare deployment, access policies and storage through the coordinated reviewed removal. Ensure the Firebase callback and other DNS records remain functional and dispose of protected migration files according to the agreed retention.

## Workflow follow-up

- Record verified application release, data migration and related infra and shared change references before archiving.

## Implementation review checkpoint

The PostgreSQL API, Firebase session boundary, GCS avatar operations, committed
revision streams, Web Push sender, deletion processor and transfer tools are
implemented for review. The live scoped GCS credential and receipt lifecycle
checks require the shared Uchiva onboarding. The asset copy has a synthetic
resume/checksum test and still needs the actual private storage allocation and
end-to-end asset rehearsal. Web and native Firebase client migration, release
publication, browser and paired-device verification, and coordinated cutover
remain open. Browser sessions and showcase screenshot verification will follow
the author's review.

## Client integration review checkpoint

The web, Android and iPhone clients now exchange verified Google or Apple Firebase ID tokens for Uchiva application sessions using the registered public client configuration. The registration/approval path fences non-approved profiles, the web owner page uses the protected approval endpoints, and the web deletion flow requires a fresh Firebase proof, including for profile-less identities. Android and iPhone continue using encrypted Uchiva credentials and the paired watch transports. Updated public copy is pending confirmation of the actual production retention periods. The browser, provider, showcase screenshot and physical pairing verification in sections 4–6 remains open for the owner's review, so those task checkboxes remain unchanged. The production server and both native releases must be coordinated at the cutover.
