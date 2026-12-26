import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import {
  fixtureSessions,
  testApplicationKeys,
} from "./application-auth.test-support.js";
import { subscribeCompetition } from "./competition-events.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("game mutations return competitionRevision, ?view=scoreboard returns compact scoreboard in 1 RTT, and SSE ready carries revision", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);

  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, database);

  const { player: alex } = await auth.registerApproved(
    "alex-watch@example.test",
    "Alex",
  );
  const { player: sam } = await auth.registerApproved(
    "sam-watch@example.test",
    "Sam",
  );
  const alexToken = await auth.bearer("alex-watch@example.test");
  const samToken = await auth.bearer("sam-watch@example.test");

  const api = async (path, { token = alexToken, data, status = 200 } = {}) => {
    const response = await fetch(`${url}/api/${path}`, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(data !== undefined && { "Content-Type": "application/json" }),
      },
      ...(data !== undefined && { body: JSON.stringify(data) }),
    });
    const body = await response.json();
    assert.equal(
      response.status,
      status,
      `${path} expected ${status}, got ${response.status}: ${JSON.stringify(body)}`,
    );
    return body;
  };

  // Create competition & check SSE ready carries revision 0.
  const competition = await api("competitions", {
    data: { name: "Watch Contracts", playerIds: [alex.id, sam.id] },
    status: 201,
  });
  const compPath = `competitions/${competition.id}`;

  const initialStream = await subscribeCompetition(
    fetch,
    `${url}/api/${compPath}/events`,
    alexToken,
  );
  try {
    assert.deepEqual(await initialStream.read(), {
      event: "ready",
      data: { revision: 0 },
    });
  } finally {
    await initialStream.close();
  }

  // 1. createGame returns competitionRevision (backwards-compatible shape).
  const game = await api(`${compPath}/games`, {
    data: { firstPlayerId: alex.id, secondPlayerId: sam.id, target: 11 },
    status: 201,
  });
  const gamePath = `${compPath}/games/${game.id}`;
  assert.equal(game.competitionRevision, 1);
  assert.equal((await api(compPath)).revision, 1);

  // Invalid view query param is rejected cleanly.
  await api(`${gamePath}/points?view=invalid`, {
    data: { playerId: alex.id, actionId: randomUUID() },
    status: 400,
  });

  // 2. Default points (no ?view) returns CompetitionGame + competitionRevision.
  const firstPointId = randomUUID();
  const pointDefault = await api(`${gamePath}/points`, {
    data: { playerId: alex.id, actionId: firstPointId },
  });
  assert.equal(pointDefault.id, game.id);
  assert.equal(pointDefault.competitionRevision, 2);
  assert.equal(pointDefault.players[0].score, 1);
  // Idempotent replay keeps competitionRevision.
  const pointReplay = await api(`${gamePath}/points`, {
    data: { playerId: alex.id, actionId: firstPointId },
  });
  assert.equal(pointReplay.competitionRevision, 2);

  // 3. ?view=scoreboard on points returns exact WatchScoreboardResponse in 1 RTT.
  const secondPointId = randomUUID();
  const pointScoreboard = await api(`${gamePath}/points?view=scoreboard`, {
    data: { playerId: sam.id, actionId: secondPointId },
  });
  const fetchedAfterPoint = await api(`${gamePath}/scoreboard`);
  assert.deepEqual(pointScoreboard, fetchedAfterPoint);
  assert.equal(pointScoreboard.revision, 3);
  assert.equal(pointScoreboard.players[1].score, 1);
  assert.equal(pointScoreboard.undo.targetId, secondPointId);

  // SSE ready on a new connection reflects current revision 3.
  const midStream = await subscribeCompetition(
    fetch,
    `${url}/api/${compPath}/events`,
    alexToken,
  );
  try {
    assert.deepEqual(await midStream.read(), {
      event: "ready",
      data: { revision: 3 },
    });
  } finally {
    await midStream.close();
  }

  // 4. ?view=scoreboard on undo & redo.
  const undoScoreboard = await api(`${gamePath}/undo?view=scoreboard`, {
    data: {
      actionId: randomUUID(),
      expectedSequence: pointScoreboard.historyVersion,
      targetId: pointScoreboard.undo.targetId,
    },
  });
  assert.deepEqual(undoScoreboard, await api(`${gamePath}/scoreboard`));
  assert.equal(undoScoreboard.revision, 4);
  assert.equal(undoScoreboard.players[1].score, 0);
  assert.equal(undoScoreboard.redo.targetId, secondPointId);

  // Stale undo with ?view=scoreboard still returns structured 409 conflict.
  const staleConflict = await api(`${gamePath}/undo?view=scoreboard`, {
    data: {
      actionId: randomUUID(),
      expectedSequence: pointScoreboard.historyVersion,
      targetId: secondPointId,
    },
    status: 409,
  });
  assert.equal(staleConflict.code, "STALE_GAME_HISTORY");

  const redoScoreboard = await api(`${gamePath}/redo?view=scoreboard`, {
    data: {
      actionId: randomUUID(),
      expectedSequence: undoScoreboard.historyVersion,
      targetId: undoScoreboard.redo.targetId,
    },
  });
  assert.deepEqual(redoScoreboard, await api(`${gamePath}/scoreboard`));
  assert.equal(redoScoreboard.revision, 5);
  assert.equal(redoScoreboard.players[1].score, 1);

  // 5. ?view=scoreboard on scoring-mode & scorer takeover.
  const dualScoreboard = await api(`${gamePath}/scoring-mode?view=scoreboard`, {
    data: {
      actionId: randomUUID(),
      mode: "two-watch",
      modeVersion: redoScoreboard.modeVersion,
    },
  });
  assert.deepEqual(dualScoreboard, await api(`${gamePath}/scoreboard`));
  assert.equal(dualScoreboard.scoringMode, "two-watch");
  assert.equal(dualScoreboard.revision, 6);

  const singleScoreboard = await api(
    `${gamePath}/scoring-mode?view=scoreboard`,
    {
      data: {
        actionId: randomUUID(),
        mode: "single",
        modeVersion: dualScoreboard.modeVersion,
      },
    },
  );
  assert.deepEqual(singleScoreboard, await api(`${gamePath}/scoreboard`));
  assert.equal(singleScoreboard.scoringMode, "single");
  assert.equal(singleScoreboard.revision, 7);

  const takeoverScoreboard = await api(`${gamePath}/scorer?view=scoreboard`, {
    token: samToken,
    data: { modeVersion: singleScoreboard.modeVersion },
  });
  assert.deepEqual(
    takeoverScoreboard,
    await api(`${gamePath}/scoreboard`, { token: samToken }),
  );
  assert.equal(takeoverScoreboard.organizer, true);
  assert.equal(takeoverScoreboard.organizerId, sam.id);
  assert.equal(takeoverScoreboard.revision, 8);

  // 6. ?view=scoreboard on abandon.
  const abandonedScoreboard = await api(`${gamePath}/abandon?view=scoreboard`, {
    token: samToken,
    data: {},
  });
  assert.deepEqual(
    abandonedScoreboard,
    await api(`${gamePath}/scoreboard`, { token: samToken }),
  );
  assert.equal(abandonedScoreboard.result, "Game abandoned");
  assert.equal(abandonedScoreboard.revision, 9);

  // 7. Create a second game, win it, verify ?view=scoreboard on dismiss, and rematch competitionRevision.
  const game2 = await api(`${compPath}/games`, {
    data: { firstPlayerId: alex.id, secondPlayerId: sam.id, target: 11 },
    status: 201,
  });
  const game2Path = `${compPath}/games/${game2.id}`;
  assert.equal(game2.competitionRevision, 10);

  let latest;
  for (let i = 0; i < 11; i++) {
    latest = await api(`${game2Path}/points?view=scoreboard`, {
      data: { playerId: alex.id, actionId: randomUUID() },
    });
  }
  assert.equal(latest.winnerId, alex.id);
  assert.equal(latest.canFinish, true);

  const dismissedScoreboard = await api(
    `${game2Path}/dismiss?view=scoreboard`,
    {
      data: { expectedHistoryVersion: latest.historyVersion },
    },
  );
  assert.deepEqual(dismissedScoreboard, await api(`${game2Path}/scoreboard`));
  assert.equal(dismissedScoreboard.canFinish, false);
  assert.equal(
    dismissedScoreboard.dismissalRevision,
    dismissedScoreboard.revision,
  );

  // Verify rematch returns competitionRevision matching the snapshot.
  const rematchGame = await api(`${game2Path}/rematch`, {
    data: { actionId: randomUUID() },
    status: 201,
  });
  assert.equal(rematchGame.competitionRevision, (await api(compPath)).revision);
});

test("watch-setup returns open competition rosters with availability/readiness, and createGame supports actionId idempotency + ?view=scoreboard", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);

  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, database);

  const { player: nazar } = await auth.registerApproved(
    "nazar-party@example.test",
    "Nazar",
  );
  const { player: maya } = await auth.registerApproved(
    "maya-party@example.test",
    "Maya",
  );
  const { player: liam } = await auth.registerApproved(
    "liam-party@example.test",
    "Liam",
  );
  await auth.registerApproved("outsider-party@example.test", "Outsider");
  const nazarToken = await auth.bearer("nazar-party@example.test");
  const mayaToken = await auth.bearer("maya-party@example.test");
  const liamToken = await auth.bearer("liam-party@example.test");
  const outsiderToken = await auth.bearer("outsider-party@example.test");

  const api = async (path, { token = nazarToken, data, status = 200 } = {}) => {
    const response = await fetch(`${url}/api/${path}`, {
      method: data === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(data !== undefined && { "Content-Type": "application/json" }),
      },
      ...(data !== undefined && { body: JSON.stringify(data) }),
    });
    const body = await response.json();
    assert.equal(
      response.status,
      status,
      `${path} expected ${status}, got ${response.status}: ${JSON.stringify(body)}`,
    );
    return body;
  };

  // Report watch readiness for Nazar & Liam (not Maya).
  await api("competitions/watch-readiness", {
    token: nazarToken,
    data: { ready: true },
  });
  await api("competitions/watch-readiness", {
    token: liamToken,
    data: { ready: true },
  });

  const party = await api("competitions", {
    data: {
      name: "Saturday Party",
      playerIds: [nazar.id, maya.id, liam.id],
      guests: [{ name: "Chloe" }],
    },
    status: 201,
  });
  const chloe = party.roster.find((m) => m.role === "guest");
  assert.ok(chloe);

  // Outsider sees no open competitions in watch-setup.
  const outsiderSetup = await api("competitions/watch-setup", {
    token: outsiderToken,
  });
  assert.deepEqual(outsiderSetup, { competitions: [] });

  // Nazar starts a game against Maya using actionId + ?view=scoreboard in 1 RTT.
  const actionId = randomUUID();
  const createdScoreboard = await api(
    `competitions/${party.id}/games?view=scoreboard`,
    {
      data: {
        firstPlayerId: nazar.id,
        secondPlayerId: maya.id,
        target: 21,
        scoringMode: "single",
        actionId,
      },
      status: 201,
    },
  );
  assert.equal(createdScoreboard.target, 21);
  assert.equal(createdScoreboard.players[0].score, 0);
  assert.equal(createdScoreboard.players[1].score, 0);
  assert.equal(createdScoreboard.canScore, true);

  // Retrying the exact same actionId returns the exact same game idempotently.
  const retriedScoreboard = await api(
    `competitions/${party.id}/games?view=scoreboard`,
    {
      data: {
        firstPlayerId: nazar.id,
        secondPlayerId: maya.id,
        target: 21,
        scoringMode: "single",
        actionId,
      },
      status: 201,
    },
  );
  assert.equal(retriedScoreboard.game.gameId, createdScoreboard.game.gameId);

  // Reusing the same actionId with a different opponent or target fails with 409.
  const conflict = await api(`competitions/${party.id}/games`, {
    data: {
      firstPlayerId: nazar.id,
      secondPlayerId: liam.id,
      target: 11,
      scoringMode: "single",
      actionId,
    },
    status: 409,
  });
  assert.equal(conflict.code, "GAME_CREATION_ACTION_CONFLICT");

  // Liam checks watch-setup while Nazar & Maya are busy playing each other.
  const liamSetup = await api("competitions/watch-setup", { token: liamToken });
  assert.equal(liamSetup.competitions.length, 1);
  const compSetup = liamSetup.competitions[0];
  assert.equal(compSetup.competitionId, party.id);
  assert.equal(compSetup.defaultTarget, 11);
  // Available opponent (Chloe) sorts before busy players (Maya, Nazar).
  assert.equal(compSetup.opponents[0].id, chloe.id);
  assert.equal(compSetup.opponents[0].inActiveGame, false);
  assert.equal(compSetup.opponents[0].twoWatchEligible, false);
  const nazarOption = compSetup.opponents.find((o) => o.id === nazar.id);
  const mayaOption = compSetup.opponents.find((o) => o.id === maya.id);
  assert.equal(nazarOption.inActiveGame, true);
  assert.equal(nazarOption.twoWatchEligible, true);
  assert.equal(mayaOption.inActiveGame, true);
  assert.equal(mayaOption.twoWatchEligible, false);

  // Attempting to start a match against busy Maya fails with PLAYER_ALREADY_IN_GAME.
  const busyErr = await api(`competitions/${party.id}/games`, {
    token: liamToken,
    data: {
      firstPlayerId: liam.id,
      secondPlayerId: maya.id,
      target: 11,
      actionId: randomUUID(),
    },
    status: 409,
  });
  assert.equal(busyErr.code, "PLAYER_ALREADY_IN_GAME");

  // Finish Nazar vs Maya (Maya wins), then check Nazar's watch-setup defaults and ordering.
  for (let i = 0; i < 21; i++) {
    await api(
      `competitions/${party.id}/games/${createdScoreboard.game.gameId}/points`,
      {
        data: { playerId: maya.id, actionId: randomUUID() },
      },
    );
  }
  const nazarSetup = await api("competitions/watch-setup");
  const nazarComp = nazarSetup.competitions[0];
  assert.equal(nazarComp.defaultTarget, 21);
  assert.equal(nazarComp.lastOpponentId, maya.id);
  // Non-last opponents (Chloe, Liam) sort before last opponent Maya; Maya has 1 win.
  assert.equal(nazarComp.opponents[nazarComp.opponents.length - 1].id, maya.id);
  assert.equal(nazarComp.opponents[nazarComp.opponents.length - 1].wins, 1);
  const liamOption = nazarComp.opponents.find((o) => o.id === liam.id);
  assert.equal(liamOption.twoWatchEligible, true);

  // Ending the competition removes it from watch-setup.
  await api(`competitions/${party.id}/end`, { data: {} });
  const endedSetup = await api("competitions/watch-setup");
  assert.deepEqual(endedSetup, { competitions: [] });
  assert.ok(mayaToken);
});
