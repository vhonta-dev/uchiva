import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
ALTER TABLE players ADD COLUMN firebase_uid text UNIQUE
  CHECK (firebase_uid IS NULL OR length(firebase_uid) BETWEEN 1 AND 128);
ALTER TABLE players ADD COLUMN approval_status text NOT NULL DEFAULT 'approved'
  CHECK (approval_status IN ('pending','approved','rejected','suspended'));
CREATE OR REPLACE VIEW active_players AS
SELECT p.* FROM players p WHERE NOT EXISTS (SELECT 1 FROM account_deletions WHERE player_id=p.id);

ALTER TABLE application_registration_grants ADD COLUMN firebase_uid text
  CHECK (firebase_uid IS NULL OR length(firebase_uid) BETWEEN 1 AND 128);
ALTER TABLE application_sessions ADD COLUMN firebase_uid text
  CHECK (firebase_uid IS NULL OR length(firebase_uid) BETWEEN 1 AND 128);
CREATE INDEX application_registration_grants_by_uid ON application_registration_grants(firebase_uid);

CREATE TABLE player_approval_decisions (
  id text PRIMARY KEY,
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  actor_id text REFERENCES players(id) ON DELETE SET NULL,
  previous_status text NOT NULL CHECK (previous_status IN ('pending','approved','rejected','suspended')),
  status text NOT NULL CHECK (status IN ('pending','approved','rejected','suspended')),
  decided_at text NOT NULL
);
CREATE INDEX player_approval_decisions_by_player ON player_approval_decisions(player_id, decided_at);
CREATE TABLE player_identity_recoveries (
  id text PRIMARY KEY,
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  actor_id text REFERENCES players(id) ON DELETE SET NULL,
  linked_at text NOT NULL
);
`)
    .execute(db);
}
