# Proposal

## Why

Uchiva needs a way to grant future features to an account while keeping the community experience free. A database-backed catalog lets the owner change tier contents and account assignments as the product evolves.

## What Changes

- Store capabilities, tiers, tier-to-capability mappings, and account-to-tier assignments in PostgreSQL. Give capabilities stable keys that backend features can reference.
- Give approved accounts a protected Free tier automatically. Preserve current table tennis, free-form competition hosting, guest and operator play, courtside scoring, watch scoring, history, and analytics.
- Let the Uchiva owner manage the catalog and assignments through an authenticated admin API, with an audit trail. Keep account approval, gameplay permissions, and feature rollout independent from tier membership.
- Exercise the new policy in the existing head-to-head Stats service. Leave broader feature gating for the features that need it.
- Document the release sequence for community development, additional sports and analytics, tournaments and clubs, optional contributions, and eventual subscriptions.

## Capabilities

### New Capabilities

- `entitlements` covers the maintained capability catalog, configurable tiers and assignments, and backend evaluation for approved accounts.

### Modified Capabilities

Existing product requirements continue to apply.

## Impact

- **Backend and PostgreSQL.** New entitlement module, additive migration, owner-only admin API, and a policy check in Stats. Account deletion must handle the new player-linked records.
- **Web, Android, and iPhone.** Existing gameplay and Stats use the same routes and response shapes. Owner management starts with the admin API.
- **Wear OS and Apple Watch.** Paired scorekeeping continues through today's phone APIs and watch protocols. Existing pending point actions and reconciliation use the current game authorization.
- Payment processing, checkout, donations, subscriptions, organization management, new sports, and predictions are future work. The project keeps its current license and dependencies.
