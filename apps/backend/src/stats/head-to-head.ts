import {
  addResult,
  analyticsTimeZone,
  calendarMetrics,
  totals,
} from "./calendar-metrics.ts";
import {
  COMEBACK_DEFICIT,
  emptyGamePoints,
  type FinishedGame,
  FORM_SIZE,
  GAME_PAGE_SIZE,
  gameMetrics,
  gamePage,
  LAST_SESSION_POSITION,
  MIN_RATE_GAMES,
  mean,
  median,
  type Pair,
  SESSION_GAP,
  SIDES,
  type Side,
} from "./game-metrics.ts";

type GameMetrics = ReturnType<typeof gameMetrics>;
type Best = { gameId: string; competitionId: string; points: number };

function rate(count: number, total: number, games: number) {
  return games >= MIN_RATE_GAMES && total > 0 ? count / total : null;
}

function sessionMetrics(games: readonly GameMetrics[]) {
  const positions = Array.from({ length: LAST_SESSION_POSITION }, () => ({
    ...totals(),
    intervals: [] as number[],
  }));
  const chronological = games.toSorted(
    (a, b) =>
      (a.start ?? Date.parse(a.createdAt)) -
      (b.start ?? Date.parse(b.createdAt)),
  );

  let position = 0;
  let previousEnd = null;
  for (const game of chronological) {
    const start = game.start ?? Date.parse(game.createdAt);
    position =
      previousEnd === null || start - previousEnd > SESSION_GAP
        ? 1
        : Math.min(position + 1, LAST_SESSION_POSITION);
    previousEnd = game.end ?? start;
    const bucket = positions[position - 1];
    if (!bucket) throw new Error("Invalid session position");
    addResult(bucket, game);
    for (const interval of game.intervals) bucket.intervals.push(interval);
  }

  return positions.map(({ games, wins, points, intervals }, index) => ({
    position: index + 1,
    games,
    wins: wins.v,
    pointShare: rate(points.v, points.v + points.o, games),
    medianIntervalMs: median(intervals),
  }));
}

export function headToHead(
  games: readonly FinishedGame[],
  requestedTimeZone?: string,
) {
  const timeZone = analyticsTimeZone(requestedTimeZone);
  const ordered = games
    .toSorted(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    )
    .map((game, index) =>
      gameMetrics(game, index >= games.length - GAME_PAGE_SIZE),
    );
  const record = totals();
  const longestStreak = { v: 0, o: 0 };
  let lastWinner: Side | null = null;
  let streakLength = 0;
  const deuceWins = { v: 0, o: 0 };
  const gamePoints = { v: emptyGamePoints(), o: emptyGamePoints() };
  const longestRuns: Pair<Best | null> = { v: null, o: null };
  const comebacks: Pair<{ count: number; biggest: Best | null }> = {
    v: { count: 0, biggest: null },
    o: { count: 0, biggest: null },
  };
  const intervals: number[] = [];

  for (const game of ordered) {
    const { winner, id, competitionId, winnerDeficit } = game;
    addResult(record, game);
    streakLength = lastWinner === winner ? streakLength + 1 : 1;
    lastWinner = winner;
    longestStreak[winner] = Math.max(longestStreak[winner], streakLength);
    if (game.deuce) deuceWins[winner]++;
    for (const side of SIDES) {
      gamePoints[side].opportunities += game.gamePoints[side].opportunities;
      gamePoints[side].converted += game.gamePoints[side].converted;
      gamePoints[side].saved += game.gamePoints[side].saved;
      if (game.longestRun[side] > (longestRuns[side]?.points ?? 0)) {
        longestRuns[side] = {
          gameId: id,
          competitionId,
          points: game.longestRun[side],
        };
      }
    }
    if (winnerDeficit >= COMEBACK_DEFICIT) {
      const comeback = comebacks[winner];
      comeback.count++;
      if (winnerDeficit > (comeback.biggest?.points ?? 0)) {
        comeback.biggest = { gameId: id, competitionId, points: winnerDeficit };
      }
    }
    for (const interval of game.intervals) intervals.push(interval);
  }

  const totalPoints = record.points.v + record.points.o;
  const pointShare = {
    v: rate(record.points.v, totalPoints, record.games),
    o: rate(record.points.o, totalPoints, record.games),
  };
  const conversionRate = (side: Side) =>
    rate(
      gamePoints[side].converted,
      gamePoints[side].opportunities,
      record.games,
    );

  const newest = ordered.toReversed();
  return {
    timeZone,
    record: {
      ...record,
      pointShare,
      currentStreak: lastWinner && { side: lastWinner, length: streakLength },
      longestStreak,
    },
    form: newest
      .slice(0, FORM_SIZE)
      .map(({ id, winner }) => ({ gameId: id, winner })),
    ...calendarMetrics(ordered, timeZone),
    decisive: {
      deuceWins,
      gamePoints: {
        v: { ...gamePoints.v, conversionRate: conversionRate("v") },
        o: { ...gamePoints.o, conversionRate: conversionRate("o") },
      },
    },
    longestRuns,
    comebacks,
    tempo: {
      meanIntervalMs: mean(intervals),
      medianIntervalMs: median(intervals),
      sessions: sessionMetrics(ordered),
    },
    ...gamePage(newest),
  };
}
