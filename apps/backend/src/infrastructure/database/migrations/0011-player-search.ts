import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql`
    CREATE COLLATION uchiva_player_names (provider = icu, locale = 'und', deterministic = true);
    CREATE TABLE player_search_quotas (
      player_id uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      window_start timestamptz NOT NULL,
      searches int NOT NULL CHECK (searches BETWEEN 1 AND 30)
    );
    CREATE INDEX player_search_quotas_window ON player_search_quotas (window_start);
  `.execute(db);
}
