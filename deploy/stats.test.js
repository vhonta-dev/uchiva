import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BREAK_GAP,
  effectiveRallies,
  gameMetrics,
  gameMetricsFor,
  SESSION_GAP,
} from "../apps/backend/src/stats/game-metrics.ts";
import { headToHead } from "../apps/backend/src/stats/head-to-head.ts";
import { playerStatsSummary } from "../apps/backend/src/stats/player-summary.ts";

const start = Date.parse("2026-01-05T00:05:00Z");
const at = (time) => new Date(time).toISOString();
const shutout = (side, target = 11) => side.repeat(target);
const game = (
  id,
  winners,
  { winner = winners.at(-1), target = 11, time = start, offsets } = {},
) => ({
  id,
  competitionId: "competition",
  target,
  createdAt: at(time),
  winner,
  rallies: Array.from(winners, (side, index) => ({
    side,
    at: at(time + (offsets?.[index] ?? index * 1000)),
  })),
});

test("replay counts only effective points and restores their original times", () => {
  const commands = [];
  function command(kind, id, fields) {
    commands.push({
      command_id: id,
      kind,
      target_command_id: null,
      player_id: null,
      occurred_at: at(start + commands.length * 1000),
      ...fields,
    });
  }
  command("award_point", "a", { player_id: "Maya" });
  command("award_point", "b", { player_id: "Alex" });
  command("undo", "c", { target_command_id: "b" });
  command("redo", "d", { target_command_id: "b" });
  command("award_point", "e", { player_id: "Alex" });
  command("undo", "f", { target_command_id: "e" });
  const rallies = effectiveRallies(commands, "Maya", "Alex");
  assert.deepEqual(rallies, [
    { side: "v", at: at(start) },
    { side: "o", at: at(start + 1000) },
  ]);
  assert.deepEqual(
    gameMetrics({ ...game("fixture", "vo"), rallies }).progression,
    [
      { index: 1, vScore: 1, oScore: 0, diff: 1, at: at(start) },
      { index: 2, vScore: 1, oScore: 1, diff: 0, at: at(start + 1000) },
    ],
  );
});

test("score progression finds lead changes, the final lead, runs, comeback and saved game points", () => {
  const fixture = game("comeback", `oooo${"v".repeat(9)}${"o".repeat(6)}vvovv`);
  const result = gameMetrics(fixture);
  assert.deepEqual(result.points, { v: 13, o: 11 });
  assert.equal(result.progression.length, 24);
  assert.deepEqual(result.progression[19], {
    index: 20,
    vScore: 10,
    oScore: 10,
    diff: 0,
    at: at(start + 19000),
  });
  assert.equal(result.leadChanges, 3);
  assert.equal(result.turningPoint, 23);
  assert.deepEqual(result.biggestLead, { v: 5, o: 4 });
  assert.deepEqual(result.longestRun, { v: 9, o: 6 });
  assert.equal(result.winnerDeficit, 4);
  assert.equal(result.deuce, true);
  assert.deepEqual(result.gamePoints, {
    v: { opportunities: 2, converted: 1, saved: 1 },
    o: { opportunities: 1, converted: 0, saved: 1 },
  });

  const opposite = game("opposite", `vvv${shutout("o")}`);
  const result21 = gameMetrics(
    game("to-21", `${"vo".repeat(20)}oo`, { target: 21 }),
  );
  assert.equal(result21.deuce, true);
  assert.equal(result21.turningPoint, 41);
  assert.deepEqual(result21.gamePoints.o, {
    opportunities: 1,
    converted: 1,
    saved: 1,
  });

  const aggregate = headToHead([fixture, opposite]);
  assert.deepEqual(aggregate.decisive.deuceWins, { v: 1, o: 0 });
  assert.deepEqual(aggregate.comebacks, {
    v: {
      count: 1,
      biggest: { gameId: "comeback", competitionId: "competition", points: 4 },
    },
    o: { count: 0, biggest: null },
  });
  assert.deepEqual(aggregate.longestRuns, {
    v: { gameId: "comeback", competitionId: "competition", points: 9 },
    o: { gameId: "opposite", competitionId: "competition", points: 11 },
  });
});

test("result totals, win streaks and form are ordered, with rates available from five games", () => {
  const games = Array.from("vvooovovvvvv", (winner, index) =>
    game(String(index), shutout(winner), { time: start + index * 20000 }),
  );
  for (let count = 0; count <= 4; count++) {
    const sparse = headToHead(games.slice(0, count));
    assert.deepEqual(sparse.record.pointShare, { v: null, o: null });
    assert.equal(sparse.decisive.gamePoints.v.conversionRate, null);
  }
  const five = headToHead(games.slice(0, 5));
  assert.deepEqual(five.record.pointShare, { v: 2 / 5, o: 3 / 5 });
  assert.equal(five.decisive.gamePoints.v.conversionRate, 1);
  assert.equal(
    headToHead(Array.from({ length: 5 }, () => games[0])).decisive.gamePoints.o
      .conversionRate,
    null,
  );
  const all = headToHead(games.toReversed());
  assert.deepEqual(all.record, {
    games: 12,
    wins: { v: 8, o: 4 },
    points: { v: 88, o: 44 },
    pointShare: { v: 2 / 3, o: 1 / 3 },
    currentStreak: { side: "v", length: 5 },
    longestStreak: { v: 5, o: 3 },
  });
  assert.deepEqual(
    all.form.map(({ gameId }) => gameId),
    ["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"],
  );
  assert.deepEqual(
    all.games.map(({ id }) => id),
    all.form.map(({ gameId }) => gameId),
  );
  assert.equal(all.nextGameCursor, "2");
  assert.equal(headToHead(games.slice(0, 10)).nextGameCursor, null);
  assert.deepEqual(all.tempo.sessions[3], {
    position: 4,
    games: 9,
    wins: 6,
    pointShare: 2 / 3,
    medianIntervalMs: 1000,
  });
  const empty = headToHead([]);
  assert.deepEqual(empty.games, []);
  assert.equal(empty.nextGameCursor, null);
  assert.deepEqual(empty.trends, { weeks: [], months: [] });
  assert.deepEqual(empty.calendar, { weekdays: [], hours: [] });
  assert.equal(empty.record.currentStreak, null);
  assert.equal(empty.tempo.medianIntervalMs, null);
});

test("rally windows reset per game and only selected games include progression", () => {
  const [viewer, empty, opponent] = gameMetricsFor(
    [
      game("viewer", shutout("v")),
      game("empty", "", { winner: "v" }),
      game("opponent", shutout("o"), {
        time: start + 11000,
        offsets: Array.from({ length: 11 }, (_, i) => i * 2000),
      }),
    ],
    2,
  );
  assert.deepEqual(viewer.points, { v: 11, o: 0 });
  assert.deepEqual(viewer.progression, []);
  assert.deepEqual(empty.points, { v: 0, o: 0 });
  assert.equal(empty.turningPoint, null);
  assert.equal(empty.medianIntervalMs, null);
  assert.deepEqual(opponent.points, { v: 0, o: 11 });
  assert.deepEqual(opponent.longestRun, { v: 0, o: 11 });
  assert.equal(opponent.leadChanges, 0);
  assert.equal(opponent.turningPoint, 1);
  assert.deepEqual(opponent.progression[0], {
    index: 1,
    vScore: 0,
    oScore: 1,
    diff: -1,
    at: at(start + 11000),
  });
  assert.deepEqual(opponent.intervals, Array(10).fill(2000));
});

test("tempo ignores non-positive intervals and breaks, and sessions use the prior last rally", () => {
  const slow = game("slow", "vvvvvv", {
    offsets: [0, 0, -1000, 1000, BREAK_GAP + 1000, 2 * BREAK_GAP + 2000],
  });
  const result = gameMetrics(slow);
  assert.deepEqual(result.intervals, [2000, BREAK_GAP]);
  assert.equal(result.medianIntervalMs, 91000);
  assert.equal(result.meanIntervalMs, 91000);
  assert.equal(result.durationMs, 362000);
  const next = game("next", shutout("o"), {
    time: start + result.durationMs + SESSION_GAP,
  });
  const split = game("split", shutout("v"), {
    time: start + result.durationMs + 2 * SESSION_GAP + 10001,
  });
  const sessions = headToHead([split, slow, next]).tempo.sessions;
  assert.deepEqual(
    sessions.map(({ games, wins }) => [games, wins]),
    [
      [2, 2],
      [1, 0],
      [0, 0],
      [0, 0],
    ],
  );
  assert.equal(sessions[0].medianIntervalMs, 1000);
  assert.equal(sessions[1].pointShare, null);
});

test("local weekdays, hours, months and ISO weeks respect the zone and bucket sample", () => {
  const games = [
    game("a", shutout("v"), { time: Date.parse("2026-01-01T00:00:00Z") }),
    game("b", shutout("o"), { time: Date.parse("2026-01-01T00:15:00Z") }),
    game("c", shutout("v"), { time: Date.parse("2026-01-01T00:30:00Z") }),
    game("d", shutout("o")),
  ];
  const stats = headToHead(games, "America/Los_Angeles");
  assert.deepEqual(stats.calendar, {
    weekdays: [{ bucket: 3, games: 3, winShare: 2 / 3 }],
    hours: [{ bucket: 16, games: 4, winShare: 1 / 2 }],
  });
  assert.deepEqual(stats.trends.weeks, [
    {
      period: "2026-W01",
      games: 4,
      wins: { v: 2, o: 2 },
      points: { v: 22, o: 22 },
    },
  ]);
  assert.deepEqual(
    stats.trends.months.map(({ period, games }) => [period, games]),
    [
      ["2025-12", 3],
      ["2026-01", 1],
    ],
  );
  for (const zone of ["Not/AZone", "+05:00", undefined]) {
    const utc = headToHead(games, zone);
    assert.equal(utc.timeZone, "UTC");
    assert.deepEqual(
      utc.trends.weeks.map(({ period }) => period),
      ["2026-W01", "2026-W02"],
    );
  }
});

test("playerStatsSummary computes wins, losses, immediate win rate, win/loss streaks, tie-breaking, and 5-game form", () => {
  assert.deepEqual(playerStatsSummary([], "viewer"), {
    wins: 0,
    losses: 0,
    totalGames: 0,
    winRate: null,
    currentStreak: null,
    recentForm: [],
  });

  assert.deepEqual(
    playerStatsSummary(
      [{ id: "g1", createdAt: "2026-01-05T00:05:00.000Z", winnerId: "viewer" }],
      "viewer",
    ),
    {
      wins: 1,
      losses: 0,
      totalGames: 1,
      winRate: 1,
      currentStreak: { outcome: "win", count: 1 },
      recentForm: ["W"],
    },
  );

  // Includes guest winners, handles losing streaks, caps recentForm at 5, and breaks timestamp ties by id DESC.
  const games = [
    { id: "0001", createdAt: "2026-01-05T00:01:00.000Z", winnerId: "viewer" },
    { id: "0002", createdAt: "2026-01-05T00:02:00.000Z", winnerId: "guest-1" },
    { id: "0003", createdAt: "2026-01-05T00:03:00.000Z", winnerId: "viewer" },
    { id: "0004", createdAt: "2026-01-05T00:04:00.000Z", winnerId: "viewer" },
    { id: "0005", createdAt: "2026-01-05T00:05:00.000Z", winnerId: "guest-1" },
    { id: "0006", createdAt: "2026-01-05T00:05:00.000Z", winnerId: "other" },
    { id: "0007", createdAt: "2026-01-05T00:05:00.000Z", winnerId: null },
  ];
  assert.deepEqual(playerStatsSummary(games, "viewer"), {
    wins: 3,
    losses: 3,
    totalGames: 6,
    winRate: 0.5,
    currentStreak: { outcome: "loss", count: 2 },
    recentForm: ["L", "L", "W", "W", "L"],
  });
});
