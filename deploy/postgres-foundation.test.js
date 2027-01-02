import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { sql } from "kysely";
import { Database } from "../apps/backend/dist/infrastructure/database/database.js";
import {
  migrateToLatest,
  migrationRunner,
} from "../apps/backend/dist/infrastructure/database/migrate.js";
import {
  createPostgresDatabase,
  postgresConfig,
} from "../apps/backend/dist/infrastructure/database/postgres.js";
import { queries } from "../apps/backend/dist/infrastructure/database/schema.js";
import { postgresFixture } from "./postgres.test-support.js";

test("PostgreSQL 17 migrations enforce the production role and TLS boundary", async (t) => {
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  const runtime = createPostgresDatabase("runtime", fixture.runtime);
  fixture.onCleanup(async () => {
    await runtime.destroy();
    await migration.destroy();
  });
  const runtimeConfig = postgresConfig("runtime", fixture.runtime);
  assert.equal(runtimeConfig.max, 4);
  assert.equal(runtimeConfig.keepAlive, true);
  assert.equal(
    postgresConfig("runtime", { ...fixture.runtime, PGPOOL_MAX: "6" }).max,
    6,
  );
  assert.equal(postgresConfig("housekeeping", fixture.runtime).max, 1);
  assert.equal(postgresConfig("migration", fixture.migration).max, 2);
  assert.throws(
    () =>
      postgresConfig("runtime", { ...fixture.runtime, PGSSLMODE: "disable" }),
    /TLS/,
  );
  const wrongCa = createPostgresDatabase("runtime", {
    ...fixture.runtime,
    PGSSLROOTCERT: fixture.wrongCa,
  });
  await assert.rejects(sql`SELECT 1`.execute(wrongCa));
  await wrongCa.destroy();
  assert.deepEqual(
    (
      await sql`SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()`.execute(
        runtime,
      )
    ).rows,
    [{ ssl: true }],
  );
  await assert.rejects(migrateToLatest(runtime), /migration role/);
  const preCutover = await migrationRunner(migration).migrateTo(
    "0010-game-creation-action-id",
  );
  assert.ifError(preCutover.error);
  assert.deepEqual(
    preCutover.results.map(({ migrationName, status }) => [
      migrationName,
      status,
    ]),
    [
      ["0001-baseline", "Success"],
      ["0002-player-identity", "Success"],
      ["0003-competition-events", "Success"],
      ["0004-firebase-deletions", "Success"],
      ["0005-performance-indexes", "Success"],
      ["0006-roster-roles", "Success"],
      ["0007-playing-operators-and-courtside-mode", "Success"],
      ["0008-native-uuid-keys", "Success"],
      ["0009-entitlements", "Success"],
      ["0010-game-creation-action-id", "Success"],
    ],
  );
  const migratedPlayer = randomUUID();
  await sql`INSERT INTO players (id, email, display_name, created_at)
    VALUES (${migratedPlayer}, 'pre-cutover@example.test', 'Ľuboš', '2026-01-01')`.execute(
    runtime,
  );
  assert.deepEqual(
    (await migrateToLatest(migration)).map(({ migrationName, status }) => [
      migrationName,
      status,
    ]),
    [
      ["0011-player-search", "Success"],
      ["0012-player-achievements", "Success"],
    ],
  );
  assert.deepEqual(
    (
      await sql`SELECT display_name FROM players WHERE id = ${migratedPlayer}`.execute(
        runtime,
      )
    ).rows,
    [{ display_name: "Ľuboš" }],
  );
  await sql`INSERT INTO player_search_quotas VALUES (${migratedPlayer}, now(), 1)`.execute(
    runtime,
  );
  await sql`UPDATE player_search_quotas SET searches = 2 WHERE player_id = ${migratedPlayer}`.execute(
    runtime,
  );
  assert.deepEqual(
    (
      await sql`SELECT searches FROM player_search_quotas WHERE player_id = ${migratedPlayer}`.execute(
        runtime,
      )
    ).rows,
    [{ searches: 2 }],
  );
  await sql`DELETE FROM player_search_quotas WHERE player_id = ${migratedPlayer}`.execute(
    runtime,
  );
  await sql`INSERT INTO player_achievements (player_id, sport, achievement_key, progress, current_tier, updated_at)
    VALUES (${migratedPlayer}, 'table_tennis', 'clean_sheet', 1, 'milestone', '2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  await sql`INSERT INTO player_achievement_unlocks (player_id, sport, achievement_key, tier, unlocked_at)
    VALUES (${migratedPlayer}, 'table_tennis', 'clean_sheet', 'milestone', '2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  await sql`INSERT INTO achievement_recalculation_jobs (player_id, sport, available_at, updated_at)
    VALUES (${migratedPlayer}, 'table_tennis', 0, '2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  await sql`DELETE FROM players WHERE id = ${migratedPlayer}`.execute(runtime);
  assert.deepEqual(
    (
      await sql`SELECT count(*)::int AS count FROM player_achievements WHERE player_id = ${migratedPlayer}`.execute(
        runtime,
      )
    ).rows,
    [{ count: 0 }],
  );
  assert.deepEqual(
    (
      await sql`SELECT count(*)::int AS count FROM player_achievement_unlocks WHERE player_id = ${migratedPlayer}`.execute(
        runtime,
      )
    ).rows,
    [{ count: 0 }],
  );
  assert.deepEqual(
    (
      await sql`SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ${migratedPlayer}`.execute(
        runtime,
      )
    ).rows,
    [{ count: 0 }],
  );
  assert.deepEqual(await migrateToLatest(migration), []);
  const { rows: tables } = await sql`SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND tablename NOT LIKE 'kysely_%' ORDER BY tablename`.execute(
    runtime,
  );
  assert.deepEqual(
    tables.map(({ tablename }) => tablename),
    [
      "account_deletions",
      "achievement_recalculation_jobs",
      "application_registration_grants",
      "application_session_consumed_tokens",
      "application_session_recoveries",
      "application_sessions",
      "avatar_cleanup",
      "capabilities",
      "competition_games",
      "competition_roster",
      "competitions",
      "entitlement_audit",
      "entitlement_tiers",
      "firebase_deletion_tombstones",
      "game_commands",
      "game_events",
      "game_invitations",
      "game_metrics",
      "game_scoring_mode_actions",
      "player_achievement_unlocks",
      "player_achievements",
      "player_approval_decisions",
      "player_friendships",
      "player_identity_recoveries",
      "player_search_quotas",
      "player_tier_assignments",
      "players",
      "push_subscriptions",
      "tier_capabilities",
      "watch_readiness",
    ],
  );
  await assert.rejects(
    sql`CREATE TABLE not_permitted (id text)`.execute(runtime),
    /permission denied/,
  );
  await assert.rejects(
    sql`ALTER TABLE players ADD COLUMN not_permitted text`.execute(runtime),
    /must be owner/,
  );
  const { rows } =
    await sql`SELECT tableowner FROM pg_tables WHERE schemaname='public' AND tablename='players'`.execute(
      runtime,
    );
  assert.deepEqual(rows, [{ tableowner: "uchiva_migration" }]);
  const first = randomUUID();
  const second = randomUUID();
  const competition = randomUUID();
  const game = randomUUID();
  const addPlayer = (id, email) =>
    sql`INSERT INTO players(id,email,display_name,created_at) VALUES(${id},${email},'Player','2026-01-01T00:00:00.000Z')`.execute(
      runtime,
    );
  await addPlayer(first, "one@example.test");
  await addPlayer(second, "two@example.test");
  await assert.rejects(
    addPlayer(randomUUID(), "one@example.test"),
    /duplicate key/,
  );
  await assert.rejects(
    addPlayer(randomUUID(), "UPPER@example.test"),
    /check constraint/,
  );
  await assert.rejects(addPlayer("invalid", "invalid@example.test"), {
    code: "22P02",
  });
  await assert.rejects(
    addPlayer("00000000-0000-1000-8000-000000000001", "uuid-v1@example.test"),
    { code: "23514" },
  );
  await sql`INSERT INTO competitions(id,organizer_id,created_at,name) VALUES(${competition},${first},'2026-01-01T00:00:00.000Z','Game')`.execute(
    runtime,
  );
  await sql`INSERT INTO competition_roster VALUES(${competition},${first}),(${competition},${second})`.execute(
    runtime,
  );
  await sql`INSERT INTO competition_games(id,competition_id,creator_id,first_player_id,second_player_id,target,created_at)
    VALUES(${game},${competition},${first},${first},${second},11,'2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  assert.deepEqual(
    (await sql`SELECT revision FROM competitions`.execute(runtime)).rows,
    [{ revision: 1 }],
  );
  await assert.rejects(
    sql`UPDATE competition_games SET first_score=11 WHERE id=${game}`.execute(
      runtime,
    ),
    /check constraint/,
  );
  await sql`INSERT INTO game_invitations(id,game_id,recipient_id,created_at) VALUES(${randomUUID()},${game},${second},'2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  assert.deepEqual(
    (
      await sql`SELECT invitation_sequence FROM game_invitations`.execute(
        runtime,
      )
    ).rows,
    [{ invitation_sequence: 1 }],
  );
  await sql`INSERT INTO account_deletions(player_id,handoffs,available_at) VALUES(${first},'[]',0)`.execute(
    runtime,
  );
  assert.equal(
    (await sql`SELECT id FROM available_competition_games`.execute(runtime))
      .rows.length,
    0,
  );
  await assert.rejects(
    sql`UPDATE competition_games SET first_score=1 WHERE id=${game}`.execute(
      runtime,
    ),
    /unavailable/,
  );

  const previous = Object.fromEntries(
    Object.keys(fixture.runtime).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, fixture.runtime);
  const database = new Database();
  fixture.onCleanup(async () => {
    await database.onApplicationShutdown();
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  assert.deepEqual(await database.health(), { status: "ok" });
  const revision =
    sql`SELECT revision FROM competitions WHERE id=${competition}`.compile(
      queries,
    );
  const advance =
    sql`UPDATE competitions SET revision=revision+1 WHERE id=${competition}`.compile(
      queries,
    );
  await assert.rejects(
    database.write(async (transaction) => {
      await transaction.executeQuery(advance);
      throw new Error("simulate interrupted write");
    }),
  );
  assert.deepEqual(await database.query(revision), [{ revision: 1 }]);
  // Both writers read before updating. The shared lock must serialize the read
  // and dependent write, so neither increment is lost.
  await Promise.all(
    [0, 1].map(() =>
      database.write(async (transaction) => {
        const { rows } = await transaction.executeQuery(revision);
        await sql`SELECT pg_sleep(0.05)`.execute(transaction);
        await sql`UPDATE competitions SET revision=${rows[0].revision + 1} WHERE id=${competition}`.execute(
          transaction,
        );
      }),
    ),
  );
  assert.deepEqual(await database.query(revision), [{ revision: 3 }]);
  assert.deepEqual(await database.batch([revision, revision]), [
    [{ revision: 3 }],
    [{ revision: 3 }],
  ]);
  await assert.rejects(database.batch([advance]));
  assert.deepEqual(await database.query(revision), [{ revision: 3 }]);

  // Hold a second advisory lock to let a concurrent commit occur between
  // the two snapshot reads. Neither query may see the newer revision.
  let reading;
  await runtime.transaction().execute(async (transaction) => {
    await sql`SELECT pg_advisory_xact_lock(81724002)`.execute(transaction);
    reading = database.batch([
      revision,
      sql`SELECT pg_advisory_xact_lock(81724002)`.compile(queries),
      revision,
    ]);
    let waiting = false;
    for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
      const { rows } = await sql`SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity WHERE wait_event='advisory'
        AND query LIKE '%81724002%' AND pid <> pg_backend_pid()
      ) AS waiting`.execute(runtime);
      waiting = rows[0].waiting;
      if (!waiting) await delay(10);
    }
    assert.equal(waiting, true);
    await transaction.executeQuery(advance);
  });
  const [firstRead, , secondRead] = await reading;
  assert.deepEqual(firstRead, [{ revision: 3 }]);
  assert.deepEqual(secondRead, [{ revision: 3 }]);
  assert.deepEqual(await database.query(revision), [{ revision: 4 }]);

  process.env.PGSSLROOTCERT = fixture.wrongCa;
  const unavailable = new Database();
  try {
    await assert.rejects(unavailable.health(), (error) => error.status === 503);
  } finally {
    await unavailable.onApplicationShutdown();
    process.env.PGSSLROOTCERT = fixture.runtime.PGSSLROOTCERT;
  }
});
