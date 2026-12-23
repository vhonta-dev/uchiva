import { type ColumnTable, desc, from, op, rolling } from "arquero";
import { analyticsTimeZone, calendarMetrics } from "./calendar-metrics.ts";
import {
  COMEBACK_DEFICIT,
  type FinishedGame,
  FORM_SIZE,
  GAME_PAGE_SIZE,
  type GameMetrics,
  gameMetricsFor,
  gamePage,
  LAST_SESSION_POSITION,
  MIN_RATE_GAMES,
  type Pair,
  SESSION_GAP,
  SIDES,
  type Side,
} from "./game-metrics.ts";
import {
  consecutiveRuns,
  intervalMetrics,
  intervalRollups,
  longestRunRollups,
  type ResultTotals,
  resultRollups,
} from "./metric-tables.ts";

function rate(count: number, total: number, games: number) {
  return games >= MIN_RATE_GAMES && total > 0 ? count / total : null;
}

function tempoMetrics(games: readonly GameMetrics[]) {
  const history = from(
    games.map((game, index) => {
      const start = game.start ?? Date.parse(game.createdAt);
      return {
        index,
        start,
        end: game.end ?? start,
        viewerWon: Number(game.winner === "v"),
        viewerPoints: game.points.v,
        opponentPoints: game.points.o,
        intervals: game.intervals,
      };
    }),
    [
      "index",
      "start",
      "end",
      "viewerWon",
      "viewerPoints",
      "opponentPoints",
      "intervals",
    ],
  ).params({
    sessionGap: SESSION_GAP,
    lastPosition: LAST_SESSION_POSITION,
  }) as ColumnTable;
  const withPosition = history
    .orderby("start", "index")
    .derive({ previousEnd: op.lag("end") })
    .derive({
      session: rolling(
        (
          row: { start: number; previousEnd?: number },
          params: { sessionGap: number },
        ) =>
          op.sum(
            row.previousEnd === undefined ||
              row.start - row.previousEnd > params.sessionGap
              ? 1
              : 0,
          ),
      ),
    })
    .groupby("session")
    .derive({ gameNumber: op.row_number() })
    .ungroup()
    .derive({
      position: (row, params) => op.least(row.gameNumber, params.lastPosition),
    });
  const totals = withPosition
    .groupby("position")
    .rollup(resultRollups)
    .objects() as (ResultTotals & { position: number })[];
  const totalsByPosition = new Map(
    totals.map((bucket) => [bucket.position, bucket]),
  );
  const intervals = withPosition
    .select("position", { intervals: "interval" })
    .unroll("interval");
  const medians = intervals
    .groupby("position")
    .rollup({ medianIntervalMs: op.median("interval") })
    .objects() as { position: number; medianIntervalMs: number }[];
  const medianByPosition = new Map(
    medians.map(({ position, medianIntervalMs }) => [
      position,
      medianIntervalMs,
    ]),
  );

  return {
    ...intervalMetrics(intervals.rollup(intervalRollups).object()),
    sessions: Array.from({ length: LAST_SESSION_POSITION }, (_, index) => {
      const position = index + 1;
      const {
        games = 0,
        viewerWins = 0,
        viewerPoints = 0,
        opponentPoints = 0,
      } = totalsByPosition.get(position) ?? {};
      return {
        position,
        games,
        wins: viewerWins,
        pointShare: rate(viewerPoints, viewerPoints + opponentPoints, games),
        medianIntervalMs: medianByPosition.get(position) ?? null,
      };
    }),
  };
}

type SideTotals = {
  side: Side;
  wins: number;
  points: number;
  deuceWins: number;
  opportunities: number;
  converted: number;
  saved: number;
  comebacks: number;
};

function bestResult(results: ColumnTable, stat: "run" | "deficit") {
  const best = results
    .orderby(desc(stat), "index")
    .dedupe("side")
    .objects() as {
    side: Side;
    gameId: string;
    competitionId: string;
    run: number;
    deficit: number;
  }[];
  return new Map(
    best
      .filter((row) => row[stat] > 0)
      .map((row) => [
        row.side,
        {
          gameId: row.gameId,
          competitionId: row.competitionId,
          points: row[stat],
        },
      ]),
  );
}

function playerMetrics(games: readonly GameMetrics[]) {
  const withDeficit = from(
    games.flatMap((game, index) =>
      SIDES.map((side) => ({
        index,
        side,
        gameId: game.id,
        competitionId: game.competitionId,
        won: Number(game.winner === side),
        points: game.points[side],
        deuceWin: Number(game.deuce && game.winner === side),
        ...game.gamePoints[side],
        run: game.longestRun[side],
        deficit: game.winner === side ? game.winnerDeficit : 0,
      })),
    ),
    [
      "index",
      "side",
      "gameId",
      "competitionId",
      "won",
      "points",
      "deuceWin",
      "opportunities",
      "converted",
      "saved",
      "run",
      "deficit",
    ],
  ).params({ comebackDeficit: COMEBACK_DEFICIT }) as ColumnTable;
  const results = withDeficit.derive({
    comeback: (row, params) => (row.deficit >= params.comebackDeficit ? 1 : 0),
  });
  const totals = results
    .groupby("side")
    .rollup({
      wins: op.sum("won"),
      points: op.sum("points"),
      deuceWins: op.sum("deuceWin"),
      opportunities: op.sum("opportunities"),
      converted: op.sum("converted"),
      saved: op.sum("saved"),
      comebacks: op.sum("comeback"),
    })
    .objects() as SideTotals[];
  return {
    totals: new Map(totals.map((row) => [row.side, row])),
    longestRuns: bestResult(results, "run"),
    biggestComebacks: bestResult(
      results.filter((row) => row.comeback === 1),
      "deficit",
    ),
  };
}

export function headToHeadFromMetrics(
  ordered: readonly GameMetrics[],
  requestedTimeZone?: string,
) {
  const timeZone = analyticsTimeZone(requestedTimeZone);
  const runs = consecutiveRuns(
    from(
      ordered.map(({ winner }, index) => ({ side: winner, index: index + 1 })),
      ["side", "index"],
    ),
  );
  const [last] = runs.orderby(desc("runStart")).objects({ limit: 1 }) as {
    side: Side;
    length: number;
  }[];
  const longestStreak = runs
    .ungroup()
    .rollup(longestRunRollups)
    .object() as Partial<Pair<number>>;
  const { totals, longestRuns, biggestComebacks } = playerMetrics(ordered);
  const viewer = totals.get("v");
  const opponent = totals.get("o");
  const count = ordered.length;
  const points = { v: viewer?.points ?? 0, o: opponent?.points ?? 0 };
  const totalPoints = points.v + points.o;
  const gamePoints = (side: Side) => {
    const {
      opportunities = 0,
      converted = 0,
      saved = 0,
    } = totals.get(side) ?? {};
    return {
      opportunities,
      converted,
      saved,
      conversionRate: rate(converted, opportunities, count),
    };
  };
  const newest = ordered.toReversed();
  return {
    timeZone,
    record: {
      games: count,
      wins: { v: viewer?.wins ?? 0, o: opponent?.wins ?? 0 },
      points,
      pointShare: {
        v: rate(points.v, totalPoints, count),
        o: rate(points.o, totalPoints, count),
      },
      currentStreak: last ? { side: last.side, length: last.length } : null,
      longestStreak: { v: longestStreak.v ?? 0, o: longestStreak.o ?? 0 },
    },
    form: newest
      .slice(0, FORM_SIZE)
      .map(({ id, winner }) => ({ gameId: id, winner })),
    ...calendarMetrics(ordered, timeZone),
    decisive: {
      deuceWins: { v: viewer?.deuceWins ?? 0, o: opponent?.deuceWins ?? 0 },
      gamePoints: { v: gamePoints("v"), o: gamePoints("o") },
    },
    longestRuns: {
      v: longestRuns.get("v") ?? null,
      o: longestRuns.get("o") ?? null,
    },
    comebacks: {
      v: {
        count: viewer?.comebacks ?? 0,
        biggest: biggestComebacks.get("v") ?? null,
      },
      o: {
        count: opponent?.comebacks ?? 0,
        biggest: biggestComebacks.get("o") ?? null,
      },
    },
    tempo: tempoMetrics(ordered),
    ...gamePage(newest),
  };
}

export function headToHead(
  games: readonly FinishedGame[],
  requestedTimeZone?: string,
) {
  const chronological = games.toSorted(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  const ordered = gameMetricsFor(
    chronological,
    Math.max(0, games.length - GAME_PAGE_SIZE),
  );
  return headToHeadFromMetrics(ordered, requestedTimeZone);
}
