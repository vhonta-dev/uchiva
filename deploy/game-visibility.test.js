import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { sql } from "kysely";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { visibleGame } from "../apps/backend/dist/competitions/persistence/competition-visibility.queries.js";
import { queries } from "../apps/backend/dist/infrastructure/database/schema.js";
import {
  fixtureSessions,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import { subscribeCompetition } from "./competition-events.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("competition game visibility follows accepted friends and the verified owner across reads and live updates", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);
  const address = (name) => `${name}@visibility.example.test`;
  const ownerBefore = process.env.UCHIVA_OWNER_FIREBASE_UID;
  process.env.UCHIVA_OWNER_FIREBASE_UID = testIdentity(address("owner")).uid;
  t.after(() => {
    if (ownerBefore === undefined) delete process.env.UCHIVA_OWNER_FIREBASE_UID;
    else process.env.UCHIVA_OWNER_FIREBASE_UID = ownerBefore;
  });
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");
  const url = `${await app.getUrl()}/api/`;
  const sessions = fixtureSessions(app, database);
  async function register(name) {
    const { player } = await sessions.registerApproved(address(name), name);
    return { ...player, token: await sessions.bearer(address(name)) };
  }
  const owner = await register("owner");
  const operator = await register("operator");
  const maya = await register("maya");
  const alex = await register("alex");
  const viewer = await register("viewer");
  const outsider = await register("outsider");

  async function api(
    actor,
    path,
    body,
    status = body === undefined ? 200 : 201,
  ) {
    const response = await fetch(url + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${actor.token}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const saved = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(saved)}`);
    return saved;
  }
  const competition = await api(operator, "competitions", {
    name: "Club night",
    operatorIds: [operator.id],
    playerIds: [maya.id, alex.id, viewer.id],
    guests: [{ name: "Guest one" }, { name: "Guest two" }],
  });
  const path = `competitions/${competition.id}`;
  const game = await api(operator, `${path}/games`, {
    firstPlayerId: maya.id,
    secondPlayerId: alex.id,
    target: 11,
  });
  const gamePath = `${path}/games/${game.id}`;
  const guestIDs = competition.roster
    .filter(({ role }) => role === "guest")
    .map(({ id }) => id);
  const guestGame = await api(operator, `${path}/games`, {
    firstPlayerId: guestIDs[0],
    secondPlayerId: guestIDs[1],
    target: 11,
  });
  const idsFor = async (actor) =>
    (await api(actor, path)).games.map(({ id }) => id).sort();

  assert.deepEqual((await api(outsider, "competitions")).competitions, []);
  await api(outsider, `${path}/operators/join`, {}, 404);
  await api(outsider, `${path}/events`, undefined, 404);
  assert.deepEqual(await idsFor(maya), [game.id]);
  assert.deepEqual(await idsFor(owner), [game.id, guestGame.id].sort());
  await api(owner, `${gamePath}/history`);
  assert.equal((await api(owner, `${gamePath}/scoreboard`)).canScore, false);
  await api(
    owner,
    `${gamePath}/points`,
    { playerId: maya.id, actionId: randomUUID() },
    403,
  );

  await api(viewer, `me/friendships/${maya.id}/request`, {}, 200);
  await api(maya, `me/friendships/${viewer.id}/accept`, {}, 200);
  await api(viewer, `me/friendships/${alex.id}/request`, {}, 200);
  assert.deepEqual(await idsFor(viewer), []);
  const missing = await api(
    viewer,
    `${path}/games/${randomUUID()}/history`,
    undefined,
    404,
  );
  assert.deepEqual(
    await api(viewer, `${gamePath}/history`, undefined, 404),
    missing,
  );
  await api(viewer, `${gamePath}/scoreboard`, undefined, 404);
  await api(viewer, `${path}/operators/join`, {}, 200);
  await api(viewer, `${gamePath}/scorer`, {}, 404);

  const stream = await subscribeCompetition(
    fetch,
    `${url}${path}/events`,
    viewer.token,
  );
  database.onCleanup(() => stream.close());
  assert.equal((await stream.read()).event, "ready");
  await api(
    operator,
    `${gamePath}/points`,
    { playerId: maya.id, actionId: randomUUID() },
    200,
  );
  assert.equal(await stream.read(200), undefined);

  await api(alex, `me/friendships/${viewer.id}/accept`, {}, 200);
  assert.deepEqual(await idsFor(viewer), [game.id]);
  const saved = await api(viewer, `${gamePath}/scoreboard`);
  assert.equal(saved.canScore, false);
  assert.equal((await api(viewer, `${gamePath}/history`)).rallies.length, 1);
  await api(maya, `${gamePath}/scorer`, {}, 200);
  await api(operator, `${gamePath}/scoreboard`, undefined, 404);
  const point = await api(
    maya,
    `${gamePath}/points`,
    { playerId: maya.id, actionId: randomUUID() },
    200,
  );
  const update = await stream.read();
  assert.equal(update.event, "competition-changed");
  assert.ok(update.data.revision <= point.competitionRevision);
  assert.deepEqual(await idsFor(operator), [guestGame.id]);
  assert.deepEqual(await idsFor(viewer), [game.id]);
  await stream.close();

  for (const competitor of [maya, alex]) {
    await api(outsider, `me/friendships/${competitor.id}/request`, {}, 200);
    await api(competitor, `me/friendships/${outsider.id}/accept`, {}, 200);
  }
  const narrowed = sql`SELECT g.id FROM available_competition_games AS g
    WHERE g.competition_id = ${competition.id} AND ${visibleGame({ playerId: outsider.id, isOwner: false }, "g")}`.compile(
    queries,
  );
  const plan = await database
    .prepare(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${narrowed.sql}`,
      narrowed.parameters,
    )
    .first("QUERY PLAN");
  assert.equal(plan[0].Plan["Actual Rows"], 1);
  const lostStream = await subscribeCompetition(
    fetch,
    `${url}${path}/events`,
    outsider.token,
  );
  database.onCleanup(() => lostStream.close());
  assert.equal((await lostStream.read()).event, "ready");
  await database
    .prepare(
      `DELETE FROM player_friendships WHERE first_player_id = ? AND second_player_id = ?`,
    )
    .bind(...[outsider.id, alex.id].sort())
    .run();

  for (let score = 2; score < 11; score++) {
    await api(
      maya,
      `${gamePath}/points`,
      { playerId: maya.id, actionId: randomUUID() },
      200,
    );
  }
  assert.equal(await lostStream.read(), null);
  await api(outsider, path, undefined, 404);
  await lostStream.close();
  for (let score = 0; score < 11; score++) {
    await api(
      operator,
      `${path}/games/${guestGame.id}/points`,
      { playerId: guestIDs[0], actionId: randomUUID() },
      200,
    );
  }
  const winnersFor = async (actor) =>
    (await api(actor, path)).games
      .filter(({ status }) => status === "finished")
      .map(({ winnerId }) => winnerId)
      .sort();
  assert.deepEqual(await winnersFor(owner), [maya.id, guestIDs[0]].sort());
  assert.deepEqual(await winnersFor(viewer), [maya.id]);
  const stats = await api(maya, "stats/opponents");
  assert.deepEqual(
    stats.opponents.map(({ id }) => id),
    [alex.id],
  );
});
