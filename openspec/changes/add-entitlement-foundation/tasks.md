# Tasks

## 1. Backend persistence and evaluation

- [x] 1.1 Add the entitlement schema and seed Free with `analytics.head_to_head` in an additive PostgreSQL migration. Verify on fresh and populated isolated databases that approved accounts inherit Free without per-player rows and existing data is preserved.
- [x] 1.2 Implement capability evaluation with the server clock in the NestJS entitlement module. Verify through PostgreSQL tests that unknown keys are denied, different active tiers combine, an assignment expires at its expiry instant, and revoking one of two overlapping assignments preserves the other grant.
- [x] 1.3 Add assignment cleanup and audit redaction to account deletion. Verify the existing erasure flow removes player-linked entitlement data and preserves shared catalog records and unrelated assignments.

## 2. Backend owner administration and documentation

- [x] 2.1 Add owner-only API operations to list and edit catalog metadata, tier composition, and player assignments with transactional auditing. Verify unauthorized requests, unknown records, Free baseline protection, duplicate retries, a failed audit write rolling back its mutation, and the next evaluation observing a saved change.
- [x] 2.2 Document the entitlement model and migration in `ARCHITECTURE.md` and the owner API workflow in the repository. Verify the documented API sequence against a local test instance with a fictional account.
- [x] 2.3 Publish the prioritized community, feature, and subscription roadmap in the repository and link it from `PRODUCT.md`. Check that it distinguishes available Free functionality from proposed additions and states the dependencies for future contributions and subscriptions.

## 3. Backend Stats and cross-platform regression

- [x] 3.1 Apply the capability to all three existing Stats operations. Verify an approved account with only Free receives its usual pair-scoped results and pagination, pending and suspended accounts still fail protected requests, and client-supplied tier claims have no effect.
- [x] 3.2 Run `npm run check` from the repository root, including the PostgreSQL, roster, watch contract, and Stats suites. Verify existing authorization still blocks an unrelated player from protected scoring operations.
- [ ] 3.3 Exercise Stats from web, Android, and iPhone as the same approved fictional player. On Wear OS and Apple Watch, verify paired scoring and reconciliation through the updated backend, including that courtside remains isolated from watch scoring offers.
