# Tasks

## 1. NestJS and D1 request acceptance

- [ ] 1.1 Add versioned D1 migrations for pending accounts, durable deletion jobs, and the indexes and ownership constraints needed by cleanup. Verify migration from populated isolated fixtures and a fresh database. Check foreign keys, existing results, and access for unaffected accounts.
- [ ] 1.2 Add the authenticated confirmation endpoint, ownership and successor validation, and atomic acceptance with session revocation and write fences. Verify rejected ownership and cross-origin cases, repeated confirmations, revoked access and refresh, blocked registration while pending, and stale confirmation after re-registration.

## 2. NestJS, D1, R2, and Cloudflare Worker jobs

- [ ] 2.1 Implement bounded, private Worker-driven scheduling and resumable processing with expiring claims. Verify processing without user traffic, duplicate invocation, restart, and progress after a failed batch against isolated bindings.
- [ ] 2.2 Delete relationships, invites, rosters, push subscriptions, sessions, registration grants, matches, and identifying event history. Implement organizer handoff or closure and publish saved revisions. Verify in D1 that related data is gone, unaffected games still replay and accept live points, and both successors and closed competitions behave as described.
- [ ] 2.3 Delete profile and avatar data to completion. Verify a failed R2 operation, a retry after the object is already absent, retired and orphaned objects, and a concurrent upload using isolated D1/R2. Check directory, direct avatar, and analytics entry points for remaining references.
- [ ] 2.4 Document the worker retry and restore procedure and operator checks for D1 backups and exports, R2 copies and logs, Worker and Access telemetry and exports, and sign-in, push, and historical voice providers. Exercise the restore reconciliation with fictional data and mark actual account settings as unverified where evidence is unavailable.

## 3. Web and Android/Wear OS

- [ ] 3.1 Add the public `/delete-account` entry, authenticated confirmation, optional successor selection, and assisted support instructions. Verify anonymous access without an app installation, correct identity confirmation, retry feedback, and the public/private Worker boundary. Run the web type check and build and verify desktop and phone widths.
- [ ] 3.2 Add the discoverable Android account entry and reconcile revoked application state and unavailable games on the phone and paired watch. Verify the browser flow launches, existing credentials are cleared when the app learns of revocation, and queued watch actions cannot sync against a deleted account or game. Run Android and Wear builds, unit tests, and lint for changed variants.
- [ ] 3.3 Update privacy-policy draft and showcase links and copy for the new path. Verify `/privacy`, `/delete-account`, and `/about` locally, including desktop and phone layouts. Recapture any affected screenshots from the changed app with fictional players.

## 4. Internal Testing readiness

- [ ] 4.1 Revalidate current official Play requirements for deletion, privacy, Data Safety, Internal Testing, target API levels, app access, and Wear OS. Update the Data Safety worksheet, store listing, and release checklist to reflect both changes. Keep the public policy labeled Draft until the contact, effective date, and actual retention terms are confirmed. Keep the Play listing title and application ID fixed. [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en) · [Data Safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) · [Internal Testing](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en) · [Target API levels](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) · [Wear OS app quality](https://developer.android.com/docs/quality-guidelines/wear-app-quality)
- [ ] 4.2 Run `npm run check` and production web and backend builds. Rehearse deletion from Android and the anonymous web entry using isolated bindings while another paired player keeps scoring. Verify both erasure and uninterrupted manual scoring, including a retry after partial failure.
- [ ] 4.3 Build both Play bundles and run the signed verifier where a dedicated upload key is available. If signing is unavailable, validate both unsigned bundles and record that limitation. Report platform checks, paired-device and bundle verification, and outstanding operator, deployment, and Play Console steps before inviting testers.

## Workflow follow-up

- Coordinate the implementation PR with `remove-voice-scoring`. Preserve unrelated changes and use isolated data throughout verification. No Cloudflare deployment, live deletions, or Play publishing are part of the follow-up PR.
