import { randomUUID } from "node:crypto";

export async function createAnalyticsFixture(request, database) {
  async function register(displayName) {
    const email = `${displayName.toLowerCase()}@analytics.example.test`;
    const { player } = await request("players", {
      email,
      data: { email, displayName },
      status: 201,
    });
    return { ...player, email };
  }

  const [maya, alex, june, lee] = await Promise.all(
    ["Maya", "Alex", "June", "Lee"].map(register),
  );
  const competition = await request("competitions", {
    email: maya.email,
    data: {
      name: "Friday Table Tennis",
      playerIds: [maya.id, alex.id, june.id, lee.id],
    },
    status: 201,
  });
  const base = `competitions/${competition.id}/games`;
  const create = (first, second, path = base) =>
    request(path, {
      email: first.email,
      data: { firstPlayerId: first.id, secondPlayerId: second.id, target: 11 },
      status: 201,
    });
  const award = (game, scorer, player) =>
    request(`competitions/${game.competitionId}/games/${game.id}/points`, {
      email: scorer.email,
      data: { playerId: player.id, actionId: randomUUID() },
    });
  const correct = (game, direction) =>
    request(`${base}/${game.id}/${direction}`, {
      email: maya.email,
      data: {
        expectedSequence: game.history.version,
        targetId: game.history[direction].targetId,
        actionId: randomUUID(),
      },
    });

  const comeback = await create(maya, alex);
  const savedComeback = async () => {
    const saved = await request(`competitions/${competition.id}`, {
      email: maya.email,
    });
    return saved.games.find(({ id }) => id === comeback.id);
  };
  for (let point = 0; point < 4; point++) await award(comeback, maya, alex);
  await award(comeback, maya, maya);
  await correct(await savedComeback(), "undo");
  for (let point = 0; point < 9; point++) await award(comeback, maya, maya);
  for (let point = 0; point < 6; point++) await award(comeback, maya, alex);
  for (const player of [maya, maya, alex, maya])
    await award(comeback, maya, player);
  await award(comeback, maya, maya);
  const finished = await savedComeback();
  await correct(await correct(finished, "undo"), "redo");

  const saveTime = (time) => new Date(time).toISOString();
  const createdAt = "2026-01-05T00:05:00.000Z";
  const firstPoint = Date.parse(createdAt) + 1000;
  const lastPointAt = saveTime(firstPoint + 460000);
  const redoAt = saveTime(firstPoint + 600000);
  const setCreated = (game, time) =>
    database
      .prepare("UPDATE competition_games SET created_at = ? WHERE id = ?")
      .bind(time, game.id);
  const { results: pointEvents } = await database
    .prepare(
      "SELECT sequence FROM game_events WHERE game_id = ? AND kind = 'point_awarded' ORDER BY sequence",
    )
    .bind(comeback.id)
    .all();
  const originalPoint = database.prepare(
    "UPDATE game_events SET occurred_at = ? WHERE game_id = ? AND sequence = ?",
  );
  let index = 0;
  await database.batch([
    setCreated(comeback, createdAt),
    ...pointEvents.map(({ sequence }, offset) => {
      // The discarded fifth award does not advance the effective rally clock.
      const time = firstPoint + index * 10000 + (index >= 12 ? 230000 : 0);
      if (offset !== 4) index++;
      return originalPoint.bind(saveTime(time), comeback.id, sequence);
    }),
    database
      .prepare(
        "UPDATE game_events SET occurred_at = ? WHERE game_id = ? AND kind = 'redone'",
      )
      .bind(redoAt, comeback.id),
  ]);

  async function shutout(first, second, winner, path) {
    const game = await create(first, second, path);
    for (let point = 0; point < 11; point++) await award(game, first, winner);
    return game;
  }

  const reverse = await shutout(alex, maya, alex);
  const otherOpponent = await shutout(maya, june, maya);
  const unrelated = await shutout(alex, lee, alex);
  await database.batch([
    setCreated(reverse, "2026-01-05T00:15:00.000Z"),
    setCreated(otherOpponent, "2026-01-05T00:30:00.000Z"),
    setCreated(unrelated, "2026-01-05T00:45:00.000Z"),
  ]);

  async function addMoreGames() {
    // The prior live fixture has already been checked. End it before the next games.
    await request(`${base}/${live.id}/abandon`, {
      email: maya.email,
      data: {},
    });
    const earlier = await request("competitions", {
      email: maya.email,
      data: { name: "December Table Tennis", playerIds: [maya.id, alex.id] },
      status: 201,
    });
    for (const [timestamp, winner] of [
      ["2025-12-29T00:15:00.000Z", maya],
      ["2025-12-29T00:30:00.000Z", alex],
      ["2025-12-28T22:15:00.000Z", maya],
    ]) {
      const match = await shutout(
        maya,
        alex,
        winner,
        `competitions/${earlier.id}/games`,
      );
      await setCreated(match, timestamp).run();
    }
    return earlier.id;
  }

  async function addPaginationGames() {
    const ids = [];
    for (let index = 0; index < 17; index++) {
      const match = await shutout(maya, alex, index % 2 === 0 ? maya : alex);
      await setCreated(match, "2026-01-06T00:15:00.000Z").run();
      ids.push(match.id);
    }
    return ids.toSorted().toReversed();
  }

  const abandoned = await create(maya, alex);
  await request(`${base}/${abandoned.id}/abandon`, {
    email: maya.email,
    data: {},
  });
  const live = await create(maya, alex);
  for (const player of [
    maya,
    alex,
    maya,
    alex,
    maya,
    maya,
    alex,
    maya,
    alex,
    maya,
    alex,
    maya,
    alex,
    maya,
  ]) {
    await award(live, maya, player);
  }
  return {
    competition,
    maya,
    alex,
    june,
    lee,
    comeback,
    reverse,
    otherOpponent,
    live,
    lastPointAt,
    addMoreGames,
    addPaginationGames,
  };
}
