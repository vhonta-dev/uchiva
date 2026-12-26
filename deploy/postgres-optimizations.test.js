import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { sql } from "kysely";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { Database } from "../apps/backend/dist/infrastructure/database/database.js";
import { PushClient } from "../apps/backend/dist/infrastructure/push.client.js";
import {
  fixtureSessions,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

function planHasIndexScan(node, indexName) {
  if (!node || typeof node !== "object") return false;
  if (
    typeof node["Index Name"] === "string" &&
    (indexName ? node["Index Name"] === indexName : true)
  ) {
    return true;
  }
  if (Array.isArray(node.Plans)) {
    return node.Plans.some((child) => planHasIndexScan(child, indexName));
  }
  return false;
}

test("migration 0005 indexes support hot-path queries and FK cascades without sequential scans", async (t) => {
  const database = await postgresTestDatabase(t);
  const provider = new Database();
  database.onCleanup(() => provider.onApplicationShutdown());

  const { rows: indexRows } = await provider.transaction((tx) =>
    sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`.execute(
      tx,
    ),
  );
  const indexes = new Set(indexRows.map((row) => row.indexname));
  for (const expected of [
    "competition_games_by_first_server",
    "game_scoring_mode_actions_by_actor",
    "player_approval_decisions_by_actor",
    "player_identity_recoveries_by_player",
    "player_identity_recoveries_by_actor",
    "application_sessions_by_firebase_uid",
    "competition_games_by_pair_created",
    "competitions_by_created",
    "avatar_cleanup_by_eligible_at",
    "avatar_cleanup_by_prefix",
    "players_by_avatar_key",
    "players_approved_directory",
    "firebase_deletion_tombstones_by_expiry",
    "competition_games_in_progress_by_competition",
    "game_events_rematch_started",
    "game_events_recent_points",
    "application_sessions_active_by_player",
    "game_metrics_pkey",
  ]) {
    assert.ok(indexes.has(expected), `Expected index ${expected} to exist`);
  }

  const explainWithIndexOnly = async (query, expectedIndex) => {
    const plan = await provider.transaction(async (tx) => {
      await sql`SET LOCAL enable_seqscan = off`.execute(tx);
      const { rows } = await sql`EXPLAIN (FORMAT JSON) ${query}`.execute(tx);
      return rows[0]["QUERY PLAN"][0].Plan;
    });
    assert.ok(
      planHasIndexScan(plan, expectedIndex),
      `Expected plan to use ${expectedIndex}, got ${JSON.stringify(plan)}`,
    );
  };

  const p1 = randomUUID();
  const p2 = randomUUID();
  await explainWithIndexOnly(
    sql`SELECT id FROM competition_games
        WHERE least(first_player_id, second_player_id) = least(${p1}::uuid, ${p2}::uuid)
          AND greatest(first_player_id, second_player_id) = greatest(${p1}::uuid, ${p2}::uuid)`,
    "competition_games_by_pair_created",
  );
  await explainWithIndexOnly(
    sql`SELECT object_key FROM avatar_cleanup WHERE object_key LIKE ${`${p1}/%`} ESCAPE '\\'`,
    "avatar_cleanup_by_prefix",
  );
  await explainWithIndexOnly(
    sql`SELECT id FROM competition_games WHERE first_server_id = ${p1}`,
    "competition_games_by_first_server",
  );
  await explainWithIndexOnly(
    sql`SELECT id FROM application_sessions WHERE firebase_uid = 'uid-check'`,
    "application_sessions_by_firebase_uid",
  );
});

test("scoped competition locks allow concurrent writes in separate competitions and serialize same-competition writes", async (t) => {
  const database = await postgresTestDatabase(t);
  const provider = new Database();
  database.onCleanup(() => provider.onApplicationShutdown());

  const first = randomUUID();
  const second = randomUUID();
  const third = randomUUID();
  const fourth = randomUUID();
  for (const [id, email] of [
    [first, "a@example.test"],
    [second, "b@example.test"],
    [third, "c@example.test"],
    [fourth, "d@example.test"],
  ]) {
    await database
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(id, email, email, "2026-01-01T00:00:00.000Z")
      .run();
  }
  const compA = randomUUID();
  const compB = randomUUID();
  await database
    .prepare(
      "INSERT INTO competitions (id, organizer_id, created_at, name) VALUES (?, ?, ?, ?)",
    )
    .bind(compA, first, "2026-01-01T00:00:00.000Z", "Comp A")
    .run();
  await database
    .prepare(
      "INSERT INTO competitions (id, organizer_id, created_at, name) VALUES (?, ?, ?, ?)",
    )
    .bind(compB, third, "2026-01-01T00:00:00.000Z", "Comp B")
    .run();

  // Hold compA lock until compB finishes — this would deadlock under a global lock.
  let releaseCompA;
  const compAHold = new Promise((resolve) => {
    releaseCompA = resolve;
  });
  let compALocked;
  const waitCompALocked = new Promise((resolve) => {
    compALocked = resolve;
  });

  const taskA = provider.writeCompetition(compA, async (tx) => {
    compALocked();
    await compAHold;
    await sql`UPDATE competitions SET revision = revision + 1 WHERE id = ${compA}`.execute(
      tx,
    );
  });

  await waitCompALocked;
  await provider.writeCompetition(compB, async (tx) => {
    await sql`UPDATE competitions SET revision = revision + 1 WHERE id = ${compB}`.execute(
      tx,
    );
  });
  releaseCompA();
  await taskA;

  // Same competition writes still serialize without lost updates.
  await Promise.all(
    [0, 1].map(() =>
      provider.writeCompetition(compA, async (tx) => {
        const {
          rows: [row],
        } =
          await sql`SELECT revision FROM competitions WHERE id = ${compA}`.execute(
            tx,
          );
        await sql`SELECT pg_sleep(0.05)`.execute(tx);
        await sql`UPDATE competitions SET revision = ${row.revision + 1} WHERE id = ${compA}`.execute(
          tx,
        );
      }),
    ),
  );
  const compARevision = await database
    .prepare("SELECT revision FROM competitions WHERE id = ?")
    .bind(compA)
    .first("revision");
  const compBRevision = await database
    .prepare("SELECT revision FROM competitions WHERE id = ?")
    .bind(compB)
    .first("revision");
  assert.equal(compARevision, 3);
  assert.equal(compBRevision, 1);
});

test("game_metrics stays in sync across finish, undo/reopen, redo, and compact competition detail targets", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  t.mock.method(app.get(PushClient), "send", async () => []);
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, database);

  const createdAt = "2026-01-01T00:00:00.000Z";
  const alice = {
    id: randomUUID(),
    email: "alice-opt@example.test",
    name: "Alice",
  };
  const bob = {
    id: randomUUID(),
    email: "bob-opt@example.test",
    name: "Bob",
  };
  for (const player of [alice, bob]) {
    await database
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at, firebase_uid) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        player.id,
        player.email,
        player.name,
        createdAt,
        testIdentity(player.email).uid,
      )
      .run();
  }

  const send = async (path, actor, body, expectedStatus) => {
    const token = await auth.bearer(actor.email);
    const response = await fetch(`${url}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const json = text ? JSON.parse(text) : undefined;
    if (expectedStatus !== undefined) {
      assert.equal(response.status, expectedStatus, text);
    } else {
      assert.ok(response.ok, `${response.status}: ${text}`);
    }
    return json;
  };

  const competition = await send("competitions", alice, {
    name: "Metrics Check",
    playerIds: [alice.id, bob.id],
  });
  const game = await send(`competitions/${competition.id}/games`, alice, {
    firstPlayerId: alice.id,
    secondPlayerId: bob.id,
    target: 11,
  });

  // Score 10 points for Alice and 2 for Bob, then test multi-undo / redo / new-point.
  const pointAction = async (scorer) => {
    const actionId = randomUUID();
    const saved = await send(
      `competitions/${competition.id}/games/${game.id}/points`,
      alice,
      { playerId: scorer.id, actionId },
    );
    return { actionId, saved };
  };

  await pointAction(bob);
  await pointAction(bob);
  let lastPoint;
  for (let i = 0; i < 10; i++) {
    lastPoint = await pointAction(alice);
  }
  // Not finished yet (10-2) -> game_metrics must not have a row yet.
  assert.equal(
    await database
      .prepare("SELECT game_id FROM game_metrics WHERE game_id = ?")
      .bind(game.id)
      .first(),
    null,
  );

  // Check compact detail targets before any undo.
  let detail = await send(`competitions/${competition.id}`, alice);
  let gameDetail = detail.games.find((g) => g.id === game.id);
  assert.equal(gameDetail.history.undo.targetId, lastPoint.actionId);
  assert.equal(gameDetail.history.redo, null);

  // Score winning point (11-2) -> game_metrics row must be created.
  const winning = await pointAction(alice);
  assert.equal(winning.saved.status, "finished");
  const metricsRow = await database
    .prepare("SELECT * FROM game_metrics WHERE game_id = ?")
    .bind(game.id)
    .first();
  assert.ok(metricsRow, "game_metrics row must be populated on game finish");
  assert.equal(metricsRow.first_points, 11);
  assert.equal(metricsRow.second_points, 2);

  // Verify head-to-head stats match.
  const h2hFinished = await send(
    `stats/head-to-head?opponentId=${bob.id}`,
    alice,
  );
  assert.equal(h2hFinished.record.games, 1);
  assert.deepEqual(h2hFinished.record.wins, { v: 1, o: 0 });
  assert.deepEqual(h2hFinished.record.points, { v: 11, o: 2 });

  // Undo winning point -> game reopens, game_metrics row must be deleted,
  // and compact detail targets must show both undo (10th point) and redo (11th point).
  const undone = await send(
    `competitions/${competition.id}/games/${game.id}/undo`,
    alice,
    {
      actionId: randomUUID(),
      expectedSequence: winning.saved.historyVersion,
      targetId: winning.actionId,
    },
  );
  assert.equal(undone.status, "in_progress");
  assert.equal(
    await database
      .prepare("SELECT game_id FROM game_metrics WHERE game_id = ?")
      .bind(game.id)
      .first(),
    null,
  );
  detail = await send(`competitions/${competition.id}`, alice);
  gameDetail = detail.games.find((g) => g.id === game.id);
  assert.equal(gameDetail.history.undo.targetId, lastPoint.actionId);
  assert.equal(gameDetail.history.redo.targetId, winning.actionId);

  // Redo winning point -> game finishes again, game_metrics row restored!
  const redone = await send(
    `competitions/${competition.id}/games/${game.id}/redo`,
    alice,
    {
      actionId: randomUUID(),
      expectedSequence: undone.historyVersion,
      targetId: winning.actionId,
    },
  );
  assert.equal(redone.status, "finished");
  const metricsAfterRedo = await database
    .prepare("SELECT * FROM game_metrics WHERE game_id = ?")
    .bind(game.id)
    .first();
  assert.ok(metricsAfterRedo);
  assert.equal(metricsAfterRedo.first_points, 11);
  assert.equal(metricsAfterRedo.second_points, 2);

  detail = await send(`competitions/${competition.id}`, alice);
  gameDetail = detail.games.find((g) => g.id === game.id);
  assert.equal(gameDetail.history.undo.targetId, winning.actionId);
  assert.equal(gameDetail.history.redo, null);
});
