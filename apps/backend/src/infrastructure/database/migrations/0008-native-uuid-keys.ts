import { type Kysely, sql } from "kysely";

const uuidColumns = {
  account_deletions: [
    "job_id",
    "player_id",
    "receipt_player_id",
    "lease_id",
    "game_id",
  ],
  application_session_consumed_tokens: ["session_id"],
  application_session_recoveries: ["session_id"],
  application_sessions: ["id", "player_id"],
  competition_games: [
    "id",
    "competition_id",
    "creator_id",
    "first_player_id",
    "second_player_id",
    "winner_id",
    "rematch_of_id",
    "first_server_id",
  ],
  competition_roster: ["competition_id", "player_id", "member_id"],
  competitions: ["id", "organizer_id"],
  game_commands: ["game_id", "actor_id"],
  game_events: ["game_id"],
  game_invitations: ["id", "game_id", "recipient_id"],
  game_metrics: ["game_id"],
  game_scoring_mode_actions: ["game_id", "actor_id"],
  player_approval_decisions: ["id", "player_id", "actor_id"],
  player_friendships: ["first_player_id", "second_player_id", "requester_id"],
  player_identity_recoveries: ["id", "player_id", "actor_id"],
  players: ["id"],
  push_subscriptions: ["id", "player_id"],
  watch_readiness: ["session_id"],
};

export async function up(db: Kysely<unknown>) {
  const tables = Object.entries(uuidColumns);
  // Exclude writers between preflight and the conversion, even if an old pod
  // is still connected. The migrator runs every step in one transaction.
  await sql`LOCK TABLE ${sql.join(tables.map(([table]) => sql.table(table)))} IN ACCESS EXCLUSIVE MODE`.execute(
    db,
  );

  for (const [table, columns] of tables) {
    for (const column of columns) {
      const field = sql.ref(column);
      // Reject values PostgreSQL would normalize as well as invalid input.
      // These IDs can also appear in saved links, cookies and JSON history.
      const {
        rows: [result],
      } = await sql<{ invalid: boolean }>`
        SELECT EXISTS (
          SELECT 1 FROM ${sql.table(table)}
          WHERE ${field} IS NOT NULL AND CASE
            WHEN pg_input_is_valid(${field}, 'uuid') THEN (${field}::uuid)::text <> ${field}
            ELSE true
          END
        ) AS invalid
      `.execute(db);
      if (result?.invalid)
        throw new Error(`Noncanonical UUIDs in ${table}.${column}`);
    }
  }

  // Capture the existing FK clauses, including deletion behavior and composite keys.
  const tableNames = tables.map(([table]) => table);
  const { rows: foreignKeys } = await sql<{
    table: string;
    name: string;
    definition: string;
  }>`
    SELECT relation.relname AS "table", fk.conname AS name, pg_get_constraintdef(fk.oid) AS definition
    FROM pg_constraint AS fk
    JOIN pg_class AS relation ON relation.oid = fk.conrelid
    JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public' AND fk.contype = 'f'
      AND (relation.relname = ANY(${tableNames}::text[]) OR fk.confrelid IN (
        SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace
          AND relname = ANY(${tableNames}::text[])
      ))
    ORDER BY relation.relname, fk.conname
  `.execute(db);
  for (const key of foreignKeys) {
    await sql`ALTER TABLE ${sql.table(key.table)} DROP CONSTRAINT ${sql.id(key.name)}`.execute(
      db,
    );
  }

  const { rows: triggers } = await sql<{
    table: string;
    name: string;
    definition: string;
  }>`
    SELECT relation.relname AS "table", trigger.tgname AS name, pg_get_triggerdef(trigger.oid) AS definition
    FROM pg_trigger AS trigger
    JOIN pg_class AS relation ON relation.oid = trigger.tgrelid
    WHERE relation.relnamespace = 'public'::regnamespace
      AND trigger.tgname IN (
        'competition_game_update_revision', 'prevent_pending_game_mutation',
        'enforce_game_scoring_roles', 'competitions_require_open_organizer_on_change'
      )
    ORDER BY relation.relname, trigger.tgname
  `.execute(db);
  for (const trigger of triggers) {
    await sql`DROP TRIGGER ${sql.id(trigger.name)} ON ${sql.table(trigger.table)}`.execute(
      db,
    );
  }

  await sql
    .raw(`
DROP VIEW active_players;
DROP VIEW available_competition_games;
ALTER TABLE players DROP CONSTRAINT players_id_check;
ALTER TABLE competition_roster DROP CONSTRAINT competition_roster_member_id_uuid;
ALTER TABLE account_deletions ALTER COLUMN job_id DROP DEFAULT;
`)
    .execute(db);

  for (const [table, columns] of tables) {
    // One rewrite per table even when it has several UUID columns.
    const conversions = columns.map((column) => {
      const field = sql.ref(column);
      return sql`ALTER COLUMN ${field} TYPE uuid USING ${field}::uuid`;
    });
    await sql`ALTER TABLE ${sql.table(table)} ${sql.join(conversions)}`.execute(
      db,
    );
  }

  await sql
    .raw(`
ALTER TABLE players ADD CONSTRAINT players_id_check
  CHECK (id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
ALTER TABLE competition_roster ADD CONSTRAINT competition_roster_member_id_uuid
  CHECK (member_id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$');
ALTER TABLE account_deletions ALTER COLUMN job_id SET DEFAULT gen_random_uuid();

CREATE VIEW active_players AS
SELECT p.* FROM players p WHERE NOT EXISTS (SELECT 1 FROM account_deletions WHERE player_id=p.id);

CREATE VIEW available_competition_games AS
SELECT g.* FROM competition_games g
WHERE NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.player_id IN (g.first_player_id,g.second_player_id,g.creator_id))
  AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE game_id=g.id)
  AND NOT EXISTS (SELECT 1 FROM game_commands c JOIN account_deletions d ON d.player_id=c.actor_id WHERE c.game_id=g.id);

`)
    .execute(db);

  for (const trigger of triggers) {
    await sql.raw(trigger.definition).execute(db);
  }
  for (const key of foreignKeys) {
    await sql`ALTER TABLE ${sql.table(key.table)} ADD CONSTRAINT ${sql.id(key.name)} ${sql.raw(key.definition)}`.execute(
      db,
    );
  }
}
