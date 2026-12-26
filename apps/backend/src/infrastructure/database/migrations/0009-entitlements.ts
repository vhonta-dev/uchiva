import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  const freeTierId = "69e59c34-befc-417c-96dc-a4a6f45a3055";
  await sql
    .raw(`
CREATE TABLE capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*)*$' AND length(key) <= 80),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120)
);
CREATE TABLE entitlement_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_]*$' AND length(key) <= 80),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  CHECK ((key = 'free') = (id = '${freeTierId}'))
);
CREATE TABLE tier_capabilities (
  tier_id uuid REFERENCES entitlement_tiers(id),
  capability_id uuid REFERENCES capabilities(id),
  PRIMARY KEY (tier_id, capability_id)
);
CREATE INDEX tier_capabilities_by_capability ON tier_capabilities(capability_id, tier_id);
CREATE TABLE player_tier_assignments (
  player_id uuid REFERENCES players(id) ON DELETE CASCADE,
  tier_id uuid REFERENCES entitlement_tiers(id) CHECK (tier_id <> '${freeTierId}'),
  expires_at timestamptz,
  revoked_at timestamptz,
  PRIMARY KEY (player_id, tier_id)
);
CREATE INDEX player_tier_assignments_by_tier ON player_tier_assignments(tier_id);
CREATE TYPE entitlement_audit_action AS ENUM (
  'save_capability', 'save_tier', 'add_capability', 'remove_capability', 'assign_tier', 'revoke_tier'
);
CREATE TABLE entitlement_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES players(id) ON DELETE SET NULL,
  subject_player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  tier_id uuid REFERENCES entitlement_tiers(id),
  capability_id uuid REFERENCES capabilities(id),
  action entitlement_audit_action NOT NULL,
  expiry timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX entitlement_audit_by_actor ON entitlement_audit(actor_id);
CREATE INDEX entitlement_audit_by_subject ON entitlement_audit(subject_player_id);
INSERT INTO capabilities(key, name) VALUES ('analytics.head_to_head', 'Head-to-head analytics');
INSERT INTO entitlement_tiers(id, key, name) VALUES ('${freeTierId}', 'free', 'Free');
INSERT INTO tier_capabilities(tier_id, capability_id)
SELECT tier.id, capability.id FROM entitlement_tiers AS tier CROSS JOIN capabilities AS capability
WHERE tier.key = 'free' AND capability.key = 'analytics.head_to_head';
`)
    .execute(db);
}
