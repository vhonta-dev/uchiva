import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
ALTER TABLE competition_games ADD COLUMN creation_action_id uuid;
CREATE UNIQUE INDEX competition_games_creation_action_id
  ON competition_games (competition_id, creation_action_id)
  WHERE creation_action_id IS NOT NULL;
`)
    .execute(db);
}
