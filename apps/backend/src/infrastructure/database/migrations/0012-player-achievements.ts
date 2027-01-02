import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
CREATE TABLE player_achievements (
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  sport text NOT NULL,
  achievement_key text NOT NULL,
  progress integer NOT NULL CHECK (progress >= 0),
  current_tier text CHECK (current_tier IS NULL OR current_tier IN ('bronze', 'silver', 'gold', 'milestone')),
  updated_at text NOT NULL,
  PRIMARY KEY (player_id, sport, achievement_key)
);

CREATE TABLE player_achievement_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  sport text NOT NULL,
  achievement_key text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('bronze', 'silver', 'gold', 'milestone')),
  unlocked_at text NOT NULL,
  acknowledged_at text,
  UNIQUE (player_id, sport, achievement_key, tier)
);

CREATE INDEX player_achievement_unlocks_unacknowledged
  ON player_achievement_unlocks (player_id, sport, unlocked_at)
  WHERE acknowledged_at IS NULL;

CREATE TABLE achievement_recalculation_jobs (
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  sport text NOT NULL,
  generation bigint NOT NULL DEFAULT 1 CHECK (generation >= 1),
  silent_backfill boolean NOT NULL DEFAULT false,
  available_at bigint NOT NULL,
  lease_id uuid,
  lease_until bigint,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  updated_at text NOT NULL,
  PRIMARY KEY (player_id, sport)
);

CREATE INDEX achievement_recalculation_jobs_ready
  ON achievement_recalculation_jobs (available_at, lease_until);
`)
    .execute(db);
}
