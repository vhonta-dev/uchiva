# Manage Uchiva entitlements

Use an approved Uchiva owner session, backed by the Firebase UID configured in `UCHIVA_OWNER_FIREBASE_UID`. These operations use the existing application bearer credential or a same-origin request with the owner's web session. Keep session credentials out of examples, scripts, and logs.

## Catalog and assignments

| Method | Path under `/api/admin/entitlements`          | Body or result                                                             |
| ------ | --------------------------------------------- | -------------------------------------------------------------------------- |
| GET    | Base path                                     | Capabilities and tiers, including each tier's `capabilityKeys`             |
| PUT    | `/capabilities/:key`                          | `{"name":"Display name"}`                                                  |
| PUT    | `/tiers/:key`                                 | `{"name":"Display name"}`                                                  |
| PUT    | `/tiers/:tierKey/capabilities/:capabilityKey` | Add the capability to the tier                                             |
| DELETE | `/tiers/:tierKey/capabilities/:capabilityKey` | Remove the capability from the tier                                        |
| GET    | `/players/:playerId/tiers`                    | Explicit assignments, including expiry and revocation timestamps           |
| PUT    | `/players/:playerId/tiers/:tierKey`           | `{"expiresAt":null}` for no expiry, or an ISO 8601 timestamp with timezone |
| DELETE | `/players/:playerId/tiers/:tierKey`           | Revoke the assignment                                                      |

Tier keys are lowercase letters, digits, and underscores, beginning with a letter. Capability keys additionally allow dots between segments. Player IDs are Uchiva UUIDs. Display names are editable. Keys stay stable. Each write returns `{"changed":true}` for a committed change or `{"changed":false}` if the requested state is already saved.

For example, stage early access for an existing fictional player in a test environment.

1. Save `analytics.advanced` with the name **Advanced analytics**.
2. Save an `early` tier with the name **Early access**.
3. Add `analytics.advanced` to `early`.
4. Assign `early` to the player's Uchiva ID. Read their explicit assignments to verify it.
5. Revoke the assignment or remove the capability from `early` to withdraw that grant. A tier composition edit affects all of its assignees.

An entry for a feature that has yet to ship is useful for planning its tier composition. Shipped features enforce the relevant capability in the backend. Free applies automatically to approved accounts, and its head-to-head analytics capability is protected. Granting a tier leaves account approval and existing game permissions independent. Catalog changes, assignments, and revocations are recorded in the entitlement audit.
