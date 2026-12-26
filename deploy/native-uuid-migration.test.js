import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { sql } from "kysely";
import {
  migrateToLatest,
  migrationRunner,
} from "../apps/backend/dist/infrastructure/database/migrate.js";
import { createPostgresDatabase } from "../apps/backend/dist/infrastructure/database/postgres.js";
import { postgresFixture } from "./postgres.test-support.js";

test("the UUID migration rejects noncanonical IDs and preserves populated relationships and history", async (t) => {
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  const runtime = createPostgresDatabase("runtime", fixture.runtime);
  fixture.onCleanup(() => migration.destroy());
  fixture.onCleanup(() => runtime.destroy());
  assert.ifError(
    (
      await migrationRunner(migration).migrateTo(
        "0007-playing-operators-and-courtside-mode",
      )
    ).error,
  );

  const first = randomUUID();
  const second = randomUUID();
  const competition = randomUUID();
  const game = randomUUID();
  const session = randomUUID();
  const timestamp = "2026-01-01T00:00:00.000Z";
  const command = "legacy-end-command";
  const event = `${command}:${game}`;
  await sql`INSERT INTO players(id,email,display_name,created_at)
    VALUES (${first},'first@example.test','First',${timestamp}),(${second},'second@example.test','Second',${timestamp})`.execute(
    runtime,
  );
  await sql`INSERT INTO competitions(id,organizer_id,name,created_at)
    VALUES(${competition},${first},'Competition',${timestamp}),('legacy-key',${first},'Invalid ID',${timestamp})`.execute(
    runtime,
  );
  await sql`INSERT INTO competition_roster(competition_id,player_id)
    VALUES(${competition},${first}),(${competition},${second})`.execute(
    runtime,
  );
  await sql`INSERT INTO competition_games(id,competition_id,creator_id,first_player_id,second_player_id,target,created_at)
    VALUES(${game},${competition},${first},${first},${second},11,${timestamp})`.execute(
    runtime,
  );
  await sql`INSERT INTO game_commands (game_id,command_id,kind,request_json)
    VALUES(${game},${command},'end_competition','{}')`.execute(runtime);
  await sql`INSERT INTO game_events (game_id,sequence,event_id,command_id,occurred_at,kind,payload_json)
    VALUES(${game},1,${event},${command},${timestamp},'abandoned','{}')`.execute(
    runtime,
  );
  await sql`INSERT INTO application_sessions(id,player_id,refresh_digest,issued_at,expires_at)
    VALUES(${session},${first},'fixture',1,2)`.execute(runtime);
  await sql`INSERT INTO watch_readiness(session_id,expires_at) VALUES(${session},2)`.execute(
    runtime,
  );

  await assert.rejects(
    migrateToLatest(migration),
    /Noncanonical UUIDs in competitions.id/,
  );
  assert.deepEqual(
    (
      await sql`SELECT id FROM competitions WHERE id='legacy-key'`.execute(
        runtime,
      )
    ).rows,
    [{ id: "legacy-key" }],
  );
  await sql`DELETE FROM competitions WHERE id='legacy-key'`.execute(runtime);

  const migrated = await migrationRunner(migration).migrateTo(
    "0008-native-uuid-keys",
  );
  assert.ifError(migrated.error);
  assert.deepEqual(
    migrated.results?.map(({ migrationName }) => migrationName),
    ["0008-native-uuid-keys"],
  );
  assert.deepEqual(
    (
      await sql`SELECT event_id, command_id, pg_typeof(game_id)::text AS game_type
      FROM game_events WHERE game_id=${game}`.execute(runtime)
    ).rows,
    [{ event_id: event, command_id: command, game_type: "uuid" }],
  );
  assert.deepEqual(
    (
      await sql`SELECT g.id, p.id AS player_id FROM available_competition_games g
      JOIN active_players p ON p.id=g.creator_id WHERE g.id=${game}`.execute(
        runtime,
      )
    ).rows,
    [{ id: game, player_id: first }],
  );
  await assert.rejects(
    sql`DELETE FROM players WHERE id=${second}`.execute(runtime),
    { code: "23503" },
  );
  await sql`DELETE FROM application_sessions WHERE id=${session}`.execute(
    runtime,
  );
  assert.deepEqual(
    (await sql`SELECT session_id FROM watch_readiness`.execute(runtime)).rows,
    [],
  );
  const repeated = await migrationRunner(migration).migrateTo(
    "0008-native-uuid-keys",
  );
  assert.ifError(repeated.error);
  assert.deepEqual(repeated.results, []);
});
