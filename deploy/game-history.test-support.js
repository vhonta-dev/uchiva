import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { subscribeCompetition } from "./competition-events.test-support.js";

export async function assertGameHistory(database, snapshot) {
  const { results } = await database
    .prepare(`
      SELECT e.*, c.actor_id, c.target_command_id, c.kind AS command_kind
      FROM game_events AS e
      JOIN game_commands AS c ON c.game_id = e.game_id AND c.command_id = e.command_id
      JOIN competition_games AS g ON g.id = e.game_id
      WHERE g.competition_id = ? ORDER BY e.game_id, e.sequence
    `)
    .bind(snapshot.id)
    .all();
  const byGame = Map.groupBy(results, (event) => event.game_id);
  const rallies = new Map();

  for (const game of snapshot.games) {
    const history = byGame.get(game.id);
    assert.ok(history, `Missing history for ${game.id}`);
    const [creation] = history;
    const initial = JSON.parse(creation.payload_json);
    assert.equal(creation.kind, "created");
    assert.equal(creation.occurred_at, game.createdAt);
    assert.equal(creation.actor_id, game.creatorId);
    assert.deepEqual(initial, {
      firstPlayerId: game.players[0].id,
      secondPlayerId: game.players[1].id,
      organizerId: game.creatorId,
      target: game.target,
      firstScore: 0,
      secondScore: 0,
      rematchOfId: game.rematchOfId,
      firstServerId: game.firstServerId ?? null,
    });
    if (game.rematchOfId) {
      const link = byGame
        .get(game.rematchOfId)
        .find(
          (event) =>
            event.kind === "rematch_started" &&
            JSON.parse(event.payload_json).rematchId === game.id,
        );
      assert.ok(link);
      assert.equal(link.actor_id, creation.actor_id);
      assert.equal(JSON.parse(link.payload_json).rematchId, game.id);
    }
    const rally = [];
    const awards = new Map();
    let outcome = { status: "in_progress", winnerId: null, endedAt: null };
    const tally = (playerId) =>
      rally.filter((award) => award.playerId === playerId).length;

    for (const [index, event] of history.entries()) {
      assert.equal(event.sequence, index + 1);
      assert.ok(Number.isFinite(Date.parse(event.occurred_at)));
      const payload = JSON.parse(event.payload_json);
      switch (event.kind) {
        case "point_awarded": {
          assert.equal(event.actor_id, game.creatorId);
          assert.equal(outcome.status, "in_progress");
          const award = { id: event.command_id, playerId: payload.playerId };
          awards.set(award.id, award);
          rally.push(award);
          break;
        }
        case "undone":
        case "redone": {
          assert.equal(event.actor_id, game.creatorId);
          assert.equal(payload.targetCommandId, event.target_command_id);
          const award = awards.get(event.target_command_id);
          if (award && event.kind === "undone")
            assert.deepEqual(rally.pop(), award);
          if (award && event.kind === "redone") rally.push(award);
          break;
        }
        case "finished":
        case "abandoned":
          assert.equal(payload.firstScore, tally(initial.firstPlayerId));
          assert.equal(payload.secondScore, tally(initial.secondPlayerId));
          if (payload.reason === "competition_ended") {
            assert.equal(event.command_kind, "end_competition");
            assert.equal(event.actor_id, snapshot.organizer.id);
            assert.equal(payload.competitionId, snapshot.id);
          }
          if (event.kind === "finished") {
            assert.equal(history[index - 1].command_id, event.command_id);
            assert.ok(tally(payload.winnerId) >= game.target);
            assert.ok(Math.abs(payload.firstScore - payload.secondScore) >= 2);
          }
          outcome = {
            status: payload.status,
            winnerId: payload.winnerId,
            endedAt: payload.endedAt,
          };
          break;
        case "reopened":
          assert.equal(payload.firstScore, tally(initial.firstPlayerId));
          assert.equal(payload.secondScore, tally(initial.secondPlayerId));
          assert.notEqual(outcome.status, "in_progress");
          outcome = { status: "in_progress", winnerId: null, endedAt: null };
          break;
      }
    }
    assert.deepEqual(outcome, {
      status: game.status,
      winnerId: game.winnerId,
      endedAt: game.endedAt,
    });
    assert.deepEqual(
      game.players.map(({ id }) => ({ id, score: tally(id) })),
      game.players,
    );
    assert.equal(game.historyVersion, history.length);
    if (game.history) assert.equal(game.history.version, game.historyVersion);
    rallies.set(game.id, rally);
  }
  return rallies;
}

export async function checkGameHistoryApi({
  database,
  appUrl,
  fetchHttp,
  issueSession,
  organizer,
  opponent,
  owner,
}) {
  const [phone, web, observer, competitionOrganizer] = await Promise.all([
    issueSession(owner.email),
    issueSession(owner.email),
    issueSession(opponent.email),
    issueSession(organizer.email),
  ]);
  assert.notEqual(phone, web);
  const origin = "https://uchiva.vhonta.dev";
  async function send(
    path,
    { session = phone, data, status = 200, code } = {},
  ) {
    const headers =
      session === web
        ? { Cookie: `__Host-uchiva-access=${session}`, Origin: origin }
        : { Authorization: `Bearer ${session}` };
    const response = await fetchHttp(`${appUrl}/api/competitions${path}`, {
      headers:
        data === undefined
          ? headers
          : { ...headers, "Content-Type": "application/json" },
      ...(data === undefined
        ? {}
        : { method: "POST", body: JSON.stringify(data) }),
    });
    const body = await response.json();
    assert.ok(
      [status].flat().includes(response.status),
      `Unexpected ${response.status} for ${path}: ${JSON.stringify(body)}`,
    );
    if (code) assert.equal(body.code, code);
    assert.equal(
      response.headers.has("X-Ping-Pong-Competition-Revision"),
      false,
    );
    return body;
  }
  const makeCompetition = () =>
    send("", {
      session: competitionOrganizer,
      data: {
        name: "Game history rehearsal",
        playerIds: [organizer.id, owner.id, opponent.id],
      },
      status: 201,
    });
  const competition = await makeCompetition();
  const path = `/${competition.id}`;
  const createGame = (competitionPath = path) =>
    send(`${competitionPath}/games`, {
      data: {
        firstPlayerId: owner.id,
        secondPlayerId: opponent.id,
        target: 11,
      },
      status: 201,
    });
  const game = await createGame();
  const gamePath = `${path}/games/${game.id}`;
  const snapshot = (session = web) => send(path, { session });
  const current = async () =>
    (await snapshot()).games.find(({ id }) => id === game.id);
  const score = (playerId, game = gamePath, options = {}) =>
    send(`${game}/points`, {
      data: { playerId, actionId: randomUUID() },
      ...options,
    });
  const correct = (direction, request, options = {}, target = gamePath) =>
    send(`${target}/${direction}`, { session: web, data: request, ...options });
  const makeCorrection = (game, direction) => ({
    actionId: randomUUID(),
    expectedSequence: game.history.version,
    targetId: game.history[direction].targetId,
  });
  const counts = (saved) => saved.players.map(({ score }) => score);

  const eventUrl = `${appUrl}/api/competitions${path}/events`;
  assert.equal((await fetchHttp(eventUrl)).status, 401);
  assert.equal(
    (
      await fetchHttp(eventUrl, {
        headers: {
          Authorization: `Bearer ${phone}`,
          Origin: "https://unrelated.example",
        },
      })
    ).status,
    403,
  );
  const stream = await subscribeCompetition(fetchHttp, eventUrl, phone);
  assert.deepEqual(await stream.read(), {
    event: "ready",
    data: { revision: (await snapshot()).revision },
  });
  const first = await current();
  assert.equal(game.historyVersion, 1);
  assert.deepEqual(first.history, { version: 1, undo: null, redo: null });
  await assertGameHistory(database, await snapshot());
  await database.migration(`
    CREATE FUNCTION reject_test_point_event() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'test rollback'; END;
    $$;
    CREATE TRIGGER reject_test_point_event BEFORE INSERT ON game_events
    FOR EACH ROW WHEN (NEW.kind = 'point_awarded')
    EXECUTE FUNCTION reject_test_point_event();
  `);
  try {
    await score(owner.id, gamePath, { status: 503 });
    assert.deepEqual(await current(), first);
    assert.equal(
      await stream.read(150),
      undefined,
      "Rolled-back point cannot send a hint",
    );
    assert.equal(
      await database
        .prepare(
          "SELECT count(*) AS total FROM game_commands WHERE game_id = ?",
        )
        .bind(game.id)
        .first("total"),
      1,
    );
  } finally {
    await database.migration(`
      DROP TRIGGER reject_test_point_event ON game_events;
      DROP FUNCTION reject_test_point_event();
    `);
  }

  await score(owner.id);
  await stream.revision((await snapshot()).revision);
  await stream.close();
  for (let point = 1; point < 10; point++) await score(owner.id);
  for (let point = 0; point < 9; point++) await score(opponent.id);
  const originalWin = randomUUID();
  const winningWrite = await score(owner.id, gamePath, {
    data: { playerId: owner.id, actionId: originalWin },
  });
  const finished = await current();
  assert.equal(finished.status, "finished");
  assert.equal(winningWrite.historyVersion, finished.historyVersion);
  assert.deepEqual(finished.history.undo, {
    targetId: originalWin,
    kind: "award_point",
    playerName: "Pat",
    label: "Point for Pat",
  });

  const undoWinningPoint = makeCorrection(finished, "undo");
  for (const session of [observer, competitionOrganizer]) {
    const saved = (await snapshot(session)).games.find(
      ({ id }) => id === game.id,
    );
    assert.equal(saved.history, undefined);
    assert.equal(saved.historyVersion, finished.historyVersion);
    for (const direction of ["undo", "redo"]) {
      await correct(direction, undoWinningPoint, {
        session,
        status: 403,
        code: "NOT_GAME_ORGANIZER",
      });
    }
  }
  await correct(
    "undo",
    { ...undoWinningPoint, targetId: randomUUID() },
    { status: 409, code: "STALE_GAME_HISTORY" },
  );
  await correct(
    "undo",
    { ...undoWinningPoint, expectedSequence: 0 },
    { status: 400, code: "INVALID_INPUT" },
  );

  const beforeUndo = await snapshot();
  const undoStream = await subscribeCompetition(fetchHttp, eventUrl, phone);
  assert.deepEqual(await undoStream.read(), {
    event: "ready",
    data: { revision: beforeUndo.revision },
  });
  const [reopened, retry] = await Promise.all([
    correct("undo", undoWinningPoint),
    correct("undo", undoWinningPoint, { session: phone }),
  ]);
  assert.deepEqual(reopened, retry);
  assert.deepEqual(counts(reopened), [10, 9]);
  assert.equal(reopened.status, "in_progress");
  assert.equal(reopened.winnerId, null);
  assert.equal(reopened.createdAt, finished.createdAt);
  assert.equal(reopened.endedAt, null);
  assert.equal(reopened.history.version, finished.history.version + 2);
  await undoStream.revision(beforeUndo.revision + 1);
  assert.equal(
    await undoStream.read(150),
    undefined,
    "Retry cannot emit a duplicate revision",
  );
  await undoStream.close();
  const { competitionRevision: reopenedRev, ...reopenedGame } = reopened;
  assert.equal(reopenedRev, beforeUndo.revision + 1);
  assert.deepEqual((await snapshot(phone)).games[0], reopenedGame);
  await correct("redo", undoWinningPoint, {
    status: 409,
    code: "CORRECTION_ACTION_CONFLICT",
  });
  await correct(
    "undo",
    { ...undoWinningPoint, actionId: randomUUID() },
    { status: 409, code: "STALE_GAME_HISTORY" },
  );

  const competingUndos = await Promise.all([
    correct("undo", makeCorrection(reopened, "undo"), { status: [200, 409] }),
    correct("undo", makeCorrection(reopened, "undo"), {
      session: phone,
      status: [200, 409],
    }),
  ]);
  assert.equal(
    competingUndos.filter(({ code }) => code === "STALE_GAME_HISTORY").length,
    1,
  );
  const previous = competingUndos.find(({ code }) => !code);
  assert.deepEqual(counts(previous), [10, 8]);
  const restored = await correct("redo", makeCorrection(previous, "redo"), {
    session: phone,
  });
  assert.deepEqual(counts(restored), [10, 9]);
  const restoredFinish = await correct(
    "redo",
    makeCorrection(restored, "redo"),
    { session: phone },
  );
  assert.equal(restoredFinish.endedAt, finished.endedAt);
  assert.equal(restoredFinish.winnerId, finished.winnerId);
  assert.deepEqual(counts(restoredFinish), [11, 9]);
  await correct("undo", makeCorrection(restoredFinish, "undo"));
  await score(opponent.id);
  const tied = await current();
  assert.deepEqual(counts(tied), [10, 10]);
  assert.equal(tied.history.redo, null);
  await score(owner.id);
  await score(owner.id);
  const source = await current();
  const rematchStream = await subscribeCompetition(fetchHttp, eventUrl, phone);
  assert.deepEqual(await rematchStream.read(), {
    event: "ready",
    data: { revision: (await snapshot()).revision },
  });
  const [rematch, edit] = await Promise.all([
    send(`${gamePath}/rematch`, { session: web, data: {}, status: [201, 409] }),
    correct("undo", makeCorrection(source, "undo"), { status: [200, 409] }),
  ]);
  assert.notEqual(Boolean(rematch.code), Boolean(edit.code));
  let child;
  if (rematch.code) {
    assert.equal(rematch.code, "GAME_NOT_FINISHED");
    await score(owner.id);
    child = await send(`${gamePath}/rematch`, {
      session: web,
      data: {},
      status: 201,
    });
  } else {
    assert.equal(edit.code, "GAME_HISTORY_LOCKED");
    child = rematch;
  }
  await rematchStream.revision((await snapshot()).revision);
  await rematchStream.close();
  assert.equal(child.rematchOfId, game.id);
  assert.deepEqual(counts(child), [0, 0]);
  const locked = await current();
  assert.deepEqual(counts(locked), [12, 10]);
  assert.equal(locked.history.undo, null);
  assert.equal(locked.history.redo, null);
  await correct("undo", makeCorrection(source, "undo"), {
    status: 409,
    code: "GAME_HISTORY_LOCKED",
  });
  const { competitionRevision: _lockedRev, ...replayedLocked } = await correct(
    "undo",
    undoWinningPoint,
  );
  assert.deepEqual(replayedLocked, locked);
  assert.deepEqual(await current(), locked);
  const saved = await snapshot();
  assert.deepEqual(saved, await snapshot(phone));
  const rallies = await assertGameHistory(database, saved);
  assert.equal(rallies.get(game.id).length, 22);
  assert.equal(
    rallies.get(game.id).some(({ id }) => id === originalWin),
    false,
  );
  assert.deepEqual(rallies.get(child.id), []);

  const childPath = `${path}/games/${child.id}`;
  const currentChild = async () =>
    (await snapshot()).games.find(({ id }) => id === child.id);
  await score(opponent.id, childPath);
  const abandoned = await send(`${childPath}/abandon`, {
    session: competitionOrganizer,
    data: {},
  });
  const savedAbandonment = await currentChild();
  assert.equal(savedAbandonment.history.undo.label, "Abandon game");
  const resume = await correct(
    "undo",
    makeCorrection(savedAbandonment, "undo"),
    {},
    childPath,
  );
  assert.equal(resume.endedAt, null);
  assert.equal(resume.status, "in_progress");
  assert.deepEqual(counts(resume), counts(abandoned));
  const redo = await correct(
    "redo",
    makeCorrection(resume, "redo"),
    {},
    childPath,
  );
  assert.equal(redo.endedAt, abandoned.endedAt);
  assert.equal(redo.status, "abandoned");

  const closeStream = await subscribeCompetition(fetchHttp, eventUrl, phone);
  assert.deepEqual(await closeStream.read(), {
    event: "ready",
    data: { revision: (await snapshot()).revision },
  });
  const [close, correction] = await Promise.all([
    send(`${path}/end`, { session: competitionOrganizer, data: {} }),
    correct(
      "undo",
      makeCorrection(redo, "undo"),
      { status: [200, 409] },
      childPath,
    ),
  ]);
  await closeStream.revision((await snapshot()).revision);
  await closeStream.close();
  const afterClose = await currentChild();
  assert.equal(close.status, "ended");
  assert.equal(afterClose.status, "abandoned");
  assert.equal(
    afterClose.endedAt,
    correction.code ? abandoned.endedAt : close.endedAt,
  );
  if (correction.code) assert.equal(correction.code, "GAME_HISTORY_LOCKED");
  await correct(
    "undo",
    makeCorrection(redo, "undo"),
    { status: 409, code: "GAME_HISTORY_LOCKED" },
    childPath,
  );
  await assertGameHistory(database, await snapshot());
}
