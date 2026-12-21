import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
ALTER TABLE account_deletions DROP CONSTRAINT account_deletions_pkey;
ALTER TABLE account_deletions ALTER COLUMN player_id DROP NOT NULL;
ALTER TABLE account_deletions ADD COLUMN job_id text NOT NULL DEFAULT gen_random_uuid()::text PRIMARY KEY;
ALTER TABLE account_deletions ADD UNIQUE (player_id);
ALTER TABLE account_deletions ADD COLUMN firebase_uid text UNIQUE
  CHECK (firebase_uid IS NULL OR length(firebase_uid) BETWEEN 1 AND 128);
ALTER TABLE account_deletions ADD CONSTRAINT deletion_target CHECK (player_id IS NOT NULL OR firebase_uid IS NOT NULL);
ALTER TABLE account_deletions ADD COLUMN receipt_player_id text;
ALTER TABLE account_deletions ADD COLUMN accepted_at bigint NOT NULL DEFAULT (extract(epoch from now())*1000)::bigint;
UPDATE account_deletions d SET firebase_uid=p.firebase_uid FROM players p WHERE p.id=d.player_id;
CREATE TABLE firebase_deletion_tombstones (
  firebase_uid text PRIMARY KEY CHECK (length(firebase_uid) BETWEEN 1 AND 128),
  expires_at bigint NOT NULL
);
`)
    .execute(db);
}
