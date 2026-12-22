import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { Miniflare } from "miniflare";
import { Client } from "pg";
import { migrateToLatest } from "../apps/backend/dist/infrastructure/database/migrate.js";
import {
  createPostgresDatabase,
  postgresConfig,
} from "../apps/backend/dist/infrastructure/database/postgres.js";
import {
  assetReferences,
  collectSnapshot,
  importSnapshot,
  tables,
} from "./migration-data.mjs";
import { postgresFixture } from "./postgres.test-support.js";

test("D1 migration 0019 snapshot imports into an empty PostgreSQL schema with preserved revisions and ordering", async (t) => {
  const local = new Miniflare({
    workers: [
      {
        config: {
          name: "uchiva-transfer-test",
          compatibilityDate: "2026-12-03",
          manifest: {
            mainModule: "test.mjs",
            modules: {
              "test.mjs": { type: "esm", contents: "export default {};" },
            },
          },
          env: { DB: { type: "d1", id: "uchiva-transfer-test" } },
          exports: {},
        },
      },
    ],
  });
  t.after(() => local.dispose());
  const database = await local.getD1Database("DB");
  for (const file of (
    await readdir(new URL("./migrations/", import.meta.url))
  ).sort()) {
    const migration = await readFile(
      new URL(`./migrations/${file}`, import.meta.url),
      "utf8",
    );
    await database.batch(
      migration
        .trim()
        .split(/\n\s*\n/)
        .map((statement) => database.prepare(statement)),
    );
  }
  const source = {
    prepare(query) {
      return {
        run: (...values) =>
          database
            .prepare(query)
            .bind(...values)
            .run(),
        async all() {
          return (await database.prepare(query).all()).results;
        },
      };
    },
  };
  const created = "2026-01-01T00:00:00.000Z";
  const [first, second, departing, competition, finished, live] = Array.from(
    { length: 6 },
    () => randomUUID(),
  );
  const avatar = `${first}/${randomUUID()}.webp`;
  const cleanup = `${departing}/${randomUUID()}.webp`;
  for (const [id, email, photo] of [
    [first, "first@example.test", avatar],
    [second, "second@example.test", null],
    [departing, "departing@example.test", null],
  ]) {
    await source
      .prepare(
        "INSERT INTO players(id,email,display_name,created_at,avatar_key) VALUES(?,?,?,?,?)",
      )
      .run(id, email, "Player", created, photo);
  }
  await source
    .prepare(
      "INSERT INTO competitions(id,organizer_id,created_at,name) VALUES(?,?,?,?)",
    )
    .run(competition, first, created, "Synthetic migration cup");
  for (const id of [first, second, departing])
    await source
      .prepare("INSERT INTO competition_roster VALUES(?,?)")
      .run(competition, id);
  await source
    .prepare(
      "INSERT INTO competition_games(id,competition_id,creator_id,first_player_id,second_player_id,target,created_at,first_score,second_score,status,winner_id,ended_at) VALUES(?,?,?,?,?,11,?,11,7,'finished',?,?)",
    )
    .run(finished, competition, first, first, second, created, first, created);
  await source
    .prepare(
      "INSERT INTO competition_games(id,competition_id,creator_id,first_player_id,second_player_id,target,created_at) VALUES(?,?,?,?,?,11,?)",
    )
    .run(live, competition, first, first, second, created);
  const action = randomUUID();
  await source
    .prepare(
      "INSERT INTO game_commands(game_id,command_id,kind,actor_id,request_json) VALUES(?,?,'create',?,'{}')",
    )
    .run(live, action, first);
  await source
    .prepare(
      "INSERT INTO game_events(game_id,sequence,event_id,command_id,occurred_at,kind,payload_json) VALUES(?,1,?,?,?,'created','{}')",
    )
    .run(live, randomUUID(), action, created);
  await source
    .prepare("INSERT INTO competition_point_actions VALUES(?,?,?)")
    .run(live, randomUUID(), first);
  await source
    .prepare(
      "INSERT INTO game_invitations(id,game_id,recipient_id,created_at) VALUES(?,?,?,?)",
    )
    .run("z-older", finished, second, created);
  await source
    .prepare(
      "INSERT INTO game_invitations(id,game_id,recipient_id,created_at) VALUES(?,?,?,?)",
    )
    .run("a-newer", live, second, created);
  await source
    .prepare("INSERT INTO player_friendships VALUES(?,?,?,?)")
    .run(...[first, second].sort(), first, created);
  await source
    .prepare("INSERT INTO avatar_cleanup VALUES(?,?)")
    .run(cleanup, created);
  await source
    .prepare(
      "INSERT INTO account_deletions(player_id,handoffs,available_at,lease_id,lease_until,failures) VALUES(?,'[]',100,'old-lease',999,2)",
    )
    .run(departing);
  await source
    .prepare(
      "INSERT INTO application_sessions(id,player_id,refresh_digest,issued_at,expires_at) VALUES(?,?,?,1,10)",
    )
    .run(randomUUID(), first, "legacy-secret-digest");
  assert.deepEqual(await source.prepare("PRAGMA foreign_key_check").all(), []);
  const snapshot = await collectSnapshot(async (query) =>
    source.prepare(query).all(),
  );
  assert.equal(snapshot.excludedCounts.application_sessions, 1);
  assert.ok(!JSON.stringify(snapshot).includes("legacy-secret-digest"));
  assert.deepEqual(assetReferences(snapshot), {
    required: [avatar],
    optional: [cleanup],
    deleting: [departing],
  });
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  await migrateToLatest(migration);
  await migration.destroy();
  const client = new Client(postgresConfig("migration", fixture.migration));
  await client.connect();
  fixture.onCleanup(() => client.end());
  const corrupted = structuredClone(snapshot);
  corrupted.data.competitions[0][6] += 1;
  await assert.rejects(importSnapshot(client, corrupted), /manifest mismatch/);
  const bad = structuredClone(snapshot);
  // Capture a source snapshot that fails a destination FK check, proving the
  // transaction rolls back without committing partially imported rows.
  const invalid = await collectSnapshot(async (query) => {
    const rows = await source.prepare(query).all();
    if (
      query.startsWith(
        "SELECT competition_id,player_id FROM competition_roster",
      )
    )
      rows[0].player_id = randomUUID();
    return rows;
  });
  await assert.rejects(importSnapshot(client, invalid));
  assert.equal(
    (await client.query("SELECT count(*) AS total FROM players")).rows[0].total,
    0,
  );
  const result = await importSnapshot(client, bad);
  assert.equal(
    result.competitions.sha256,
    snapshot.manifest.competitions.sha256,
  );
  assert.deepEqual(
    (
      await client.query(
        "SELECT id,invitation_sequence FROM game_invitations ORDER BY invitation_sequence",
      )
    ).rows,
    [
      { id: "z-older", invitation_sequence: 1 },
      { id: "a-newer", invitation_sequence: 2 },
    ],
  );
  assert.deepEqual(
    (
      await client.query(
        "SELECT available_at,lease_id,lease_until,failures FROM account_deletions",
      )
    ).rows,
    [{ available_at: 0, lease_id: null, lease_until: null, failures: 2 }],
  );
  assert.equal(
    (await client.query("SELECT count(*) AS total FROM application_sessions"))
      .rows[0].total,
    0,
  );
  assert.equal(
    (
      await client.query(
        "SELECT count(*) AS total FROM players WHERE firebase_uid IS NULL AND approval_status='approved'",
      )
    ).rows[0].total,
    3,
  );
  assert.equal(
    (
      await client.query(
        "SELECT nextval(pg_get_serial_sequence('game_invitations','invitation_sequence')) AS next",
      )
    ).rows[0].next,
    3,
  );
  await assert.rejects(importSnapshot(client, snapshot), /not empty/);
  assert.equal(
    (await client.query("SELECT count(*) AS total FROM competition_games"))
      .rows[0].total,
    2,
  );
  // Rehearse a repeat of the import into an empty isolated destination.
  await client.query(`TRUNCATE ${Object.keys(tables).join(",")} CASCADE`);
  assert.deepEqual(await importSnapshot(client, snapshot), result);
});
