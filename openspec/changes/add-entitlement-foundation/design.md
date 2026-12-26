# Design

## Context

The [architecture guide](../../../ARCHITECTURE.md) describes the shared NestJS session boundary, PostgreSQL persistence, and phone-to-watch bridges. Firebase proves identity, an owner-managed approval decision controls admission, and the application session binds a request to an approved Uchiva player. Competition services and database constraints enforce organizer, operator, player, and guest behavior.

The courtside branch already supports free-form competition hosting, guest play, and playing operators. Stats reads are scoped to the viewer and opponent, and the current experience includes detailed analytics. Both are part of the free baseline.

## Goals / Non-Goals

- Give the owner data-driven tier composition and explicit account assignments.
- Prove the evaluation path through one shared feature while keeping gameplay authorization local to its existing services.
- Keep billing providers, pricing, organization membership, and feature rollout outside the entitlement model.

## Decisions

### Persist the catalog and its assignments

| Record                    | Purpose                                                                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `capabilities`            | Stable, unique capability key and editable display metadata. Backend services use typed keys for features they enforce.                   |
| `entitlement_tiers`       | Stable, unique tier key and editable display metadata. Seed `free` as the implicit default.                                               |
| `tier_capabilities`       | Unique tier and capability pairs. Adding or removing a link changes eligibility for everyone receiving that tier.                         |
| `player_tier_assignments` | One explicit assignment per tier and Uchiva player ID, with an optional expiry and revocation timestamp.                                  |
| `entitlement_audit`       | Append a record of each effective owner mutation with actor, operation, target, time, and the minimal state needed to explain the change. |

Use UUIDs for record IDs and foreign keys and a PostgreSQL enum for audit actions. Reference the player UUID primary key created by the native UUID migration. Use unique constraints for keys and links. Capability keys and tier keys are stable once created. The first admin API edits display metadata, membership, and assignments. Unlinking capabilities or revoking assignments handles withdrawal while retaining referenced catalog records. A code-only catalog would require a deployment for composition changes. The database catalog lets the owner stage entries while deployment of a feature remains a separate decision.

Seed `analytics.head_to_head` in Free and explicitly guard its mapping against removal. This key covers the entire existing Stats experience, including progression, streaks, and comebacks. Keep existing game reads and writes on their current authorization path. Introduce `sport.table_tennis` as a protected free capability when the first sport eligibility check is needed. Plus and Club are roadmap names. Their composition can be configured later through the same catalog.

### Evaluate at the owning backend service

After the session guard has authorized the current account, use a small NestJS entitlement service and Kysely DAO to check the requested key against Free and the account's active tiers. Use one indexed database lookup and the server clock. Assignments with an expiry are effective strictly before that instant. An unrecognized or ungranted capability evaluates to denied. Let database failures follow the API's error path so an outage is distinguishable from a missing entitlement.

Require `analytics.head_to_head` at the three Stats entry points for opponent discovery, pair summaries, and older games. Keep the existing viewer-to-opponent filtering. Use a typed forbidden error for a missing capability. No capabilities are carried in access or refresh tokens. Web, Android, and iPhone keep their current Stats contracts. Wear OS and Apple Watch continue to relay scoring through their paired phones with the current protocol and reconciliation rules.

### Reuse owner authentication for administration

Place the catalog and assignments under `/api/admin/entitlements`. Provide owner-only reads for capabilities, tiers and mappings, and explicit account assignments. Use keyed upserts for capability and tier metadata, set membership with add and remove operations, and upsert or revoke assignments by account and tier. Validate stable keys, referenced records, and any supplied expiry. Treat identical requests for the current desired state as no-ops.

Reuse the existing Firebase UID owner check and approved application session. Revalidate the actor for the mutation inside the database transaction, following the approval service's existing approach. Commit each effective change and its audit row in the same transaction. Tier administration uses its own routes and workflows. Account approval continues through its existing routes and audit trail.

Start with documented API operations and the existing owner credentials. This provides live configuration with a small administrative surface. Use structured account references in the audit model so account deletion can remove assignments and remove or redact identifying audit fields. Keep catalog history and avoid copying emails, identity tokens, or provider data into audit records.

For app review, use an approved, reusable review account and fictional opponents and games. Verify sign-in, relevant phone and paired-watch flows, and any future gated features before submission. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play review access requirements](https://support.google.com/googleplay/android-developer/answer/15748846)

### Leave room for grants with different sources and scopes

When a provider or direct grant is needed, extend assignment storage to track independent grant sources, with start time, expiry, revocation, and provenance. The first account assignment model deliberately has one source, the owner. Future expiry and revoke processing should affect only the recorded source. A capability remains available while any applicable grant is active.

When organization features arrive, introduce organization membership and organization-scoped grants together. Evaluate the resource's organization, its active capability, and the actor's organization role separately. Tournament participation follows the tournament's admission and visibility rules. Free-form competition hosting remains available to approved players.

## Risks / Trade-offs

- **A tier change applies to all its assignees.** Document this effect on add and remove operations, protect the Free baseline, and keep an audit trail. Decide grandfathering before making commitments to paid customers.
- **Stats adds a database read.** Index the lookup and keep it outside session bootstrap, refresh, SSE, and scoring. Read current grants on requests so admin changes take effect without waiting for a session refresh.
- **Catalog entries and deployed features can differ.** Entries can be staged before features ship. A new gated feature should check the corresponding key at its backend entry points and explicitly define any rollout and resource rules.
- **Existing history assumes table tennis.** Preserve those semantics. Extend rules and data only with a real second sport or match format.

## Migration Plan

1. After `0008-native-uuid-keys`, apply the additive `0009-entitlements` migration under the migration role before deploying the new backend. Create the catalog, links, assignments, and audit storage. Seed Free, `analytics.head_to_head`, and the protected link in the migration. Existing accounts inherit Free without per-player writes.
2. Deploy the backend and verify an existing approved player can load Stats and the owner can administer a sample tier. Verify pending and suspended accounts still fail protected requests. Verify ordinary and courtside scoring, paired watch reconciliation, and past games.
3. For an entitlement rollout rollback, deploy the UUID-compatible backend from the prerequisite and leave the entitlement schema in place. For recovery from the UUID conversion itself, follow the rehearsed snapshot or point-in-time recovery plan. Any future paid rollout needs a rollback plan that accounts for active subscriptions.

## Prioritized Product Roadmap

1. **Community foundation.** Ship entitlements, maintain controlled onboarding and free access, and use infrastructure costs and player feedback to choose the next product investment.
2. **Sports and analytics.** Pick one additional sport based on demand. Separate scoring, serving and side-switch rules, and match format from shared lifecycle and competition workflows. Persist sport, format, and ruleset version when those distinctions become real. Keep current table tennis games readable under their original semantics. Use existing commands, events, and derived metrics for head-to-head, match insights, and shareable recaps. The recorded first server and effective point sequence can derive service rotation where the first server is known. Add sport-specific ratings starting with Elo, and consider Glicko when uncertainty matters. Start live win probability with an explainable equal-skill model derived from score and format, with separate set and match estimates where applicable. Progress to rating-aware estimates, point-level models, then personalized ML when coverage and calibration justify it. Version models and evaluate with Brier score and log loss. Use shared match facts for rule reminders, timers, and paired-watch haptics.
3. **Organized play.** Pilot one structured tournament format, then consider round robin, elimination brackets, group stages and playoffs, invitations, and live standings as demand warrants. Extend to clubs, rankings, leagues, and seasons with organization-scoped access. Keep participant access separate from organizer purchases. Give shareable links, QR codes, and public scoreboards explicit visibility rules and a dedicated public read model.
4. **Optional contributions.** Consider website contributions after tax and legal consultation. Keep contributions independent of account approval, feature access, and mobile billing.
5. **Subscriptions.** Introduce provisional Free, Plus, and Club offers when incremental recurring value is established. Use configurable tier composition for additional sports and analytics, or for organization tools. Keep platform product identifiers and prices outside capabilities. Verify StoreKit and Google Play transactions on the server and associate them with the Uchiva account. Process notifications and restores idempotently and reconcile out-of-order renewals, cancellations, refunds, grace periods, and revocations from verified provider state. Prefer official promotional offers for supported products. Recheck storefront rules by distribution and region before offering web checkout or cross-platform purchase flows. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/10281818)

   Aim for the same standard price per tier and billing period across sales channels within each market. Before launching paid plans, define a configurable account-wide device limit, let the user remove devices, and count a paired watch with its phone. Apply the limit to paid features while preserving free access. See the [product roadmap](../../../docs/roadmap.md).
