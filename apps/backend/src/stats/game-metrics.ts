import { type ColumnTable, from, op, rolling } from "arquero";
import { replayCorrections } from "../competitions/game-corrections.ts";
import {
  consecutiveRuns,
  intervalMetrics,
  intervalRollups,
  longestRunRollups,
} from "./metric-tables.ts";
import type { TimedCommand } from "./persistence/stats.dao.ts";

export const COMEBACK_DEFICIT = 4;
export const BREAK_GAP = 3 * 60 * 1000;
export const SESSION_GAP = 3 * 60 * 60 * 1000;
export const MIN_RATE_GAMES = 5;
export const MIN_CALENDAR_GAMES = 3;
export const FORM_SIZE = 10;
export const GAME_PAGE_SIZE = 10;
export const LAST_SESSION_POSITION = 4;

export type Side = "v" | "o";
export type Pair<T> = Record<Side, T>;
export const SIDES = ["v", "o"] as const;

export type Rally = { side: Side; at: string };
export type FinishedGame = {
  id: string;
  competitionId: string;
  target: 11 | 21;
  createdAt: string;
  winner: Side;
  rallies: readonly Rally[];
};

const other = (side: Side): Side => (side === "v" ? "o" : "v");

// Analytics time comes from the original point effect, including after redo.
const pointTime = (command: TimedCommand) => command.occurred_at;

export function effectiveRallies(
  commands: readonly TimedCommand[],
  viewerId: string,
  opponentId: string,
): Rally[] {
  return replayCorrections(commands).applied.flatMap((command) => {
    if (command.kind !== "award_point") return [];
    if (command.player_id !== viewerId && command.player_id !== opponentId) {
      throw new Error("Invalid scoring player in game history");
    }
    return [
      {
        side: command.player_id === viewerId ? "v" : "o",
        at: pointTime(command),
      },
    ];
  });
}

export type Progression = {
  index: number;
  vScore: number;
  oScore: number;
  diff: number;
  at: string;
};

export function progressionFor(rallies: readonly Rally[]): Progression[] {
  let vScore = 0;
  let oScore = 0;
  return rallies.map((rally, index) => {
    if (rally.side === "v") vScore++;
    else oScore++;
    return {
      index: index + 1,
      vScore,
      oScore,
      diff: vScore - oScore,
      at: rally.at,
    };
  });
}

type ScoreSummary = {
  viewerPoints: number;
  opponentPoints: number;
  viewerLead: number;
  opponentLead: number;
  lastWithoutWinnerLead: number;
  reachedDeuce: number;
  viewerOpportunities: number;
  opponentOpportunities: number;
  viewerConverted: number;
  opponentConverted: number;
};

function rowsByGame<Row>(table: ColumnTable) {
  const rows = table.objects() as (Row & { gameIndex: number })[];
  return new Map(rows.map(({ gameIndex, ...row }) => [gameIndex, row]));
}

function scoreRallies(games: readonly FinishedGame[]) {
  return from(
    games.flatMap((game, gameIndex) =>
      game.rallies.map(({ side, at }) => ({
        gameIndex,
        side,
        at,
        time: Date.parse(at),
        oneBelowTarget: game.target - 1,
        winner: game.winner,
      })),
    ),
    ["gameIndex", "side", "at", "time", "oneBelowTarget", "winner"],
  )
    .groupby("gameIndex")
    .derive({
      index: op.row_number(),
      vScore: rolling((row: Rally) => op.sum(row.side === "v" ? 1 : 0)),
      oScore: rolling((row: Rally) => op.sum(row.side === "o" ? 1 : 0)),
      previousTime: op.lag("time"),
    })
    .derive({
      diff: (row) => row.vScore - row.oScore,
      interval: (row) => row.time - row.previousTime,
      vBefore: (row) => row.vScore - (row.side === "v" ? 1 : 0),
      oBefore: (row) => row.oScore - (row.side === "o" ? 1 : 0),
    })
    .derive({
      leader: (row) => (row.diff > 0 ? "v" : row.diff < 0 ? "o" : null),
      gamePoint: (row) =>
        row.vBefore >= row.oneBelowTarget && row.vBefore > row.oBefore
          ? "v"
          : row.oBefore >= row.oneBelowTarget && row.oBefore > row.vBefore
            ? "o"
            : null,
    });
}

export function gameMetricsFor(
  games: readonly FinishedGame[],
  progressionStart = 0,
  progressionEnd = games.length,
) {
  const scores = scoreRallies(games);
  const summaries = rowsByGame<ScoreSummary>(
    scores.rollup({
      viewerPoints: op.max("vScore"),
      opponentPoints: op.max("oScore"),
      viewerLead: op.max("diff"),
      opponentLead: (row) => op.max(-row.diff),
      // The following rally begins the winner's uninterrupted lead.
      lastWithoutWinnerLead: (row) =>
        op.max(row.leader === row.winner ? 0 : row.index),
      reachedDeuce: (row) =>
        op.max(
          row.vScore === row.oneBelowTarget && row.oScore === row.oneBelowTarget
            ? 1
            : 0,
        ),
      viewerOpportunities: (row) => op.sum(row.gamePoint === "v" ? 1 : 0),
      opponentOpportunities: (row) => op.sum(row.gamePoint === "o" ? 1 : 0),
      viewerConverted: (row) =>
        op.sum(row.gamePoint === "v" && row.side === "v" ? 1 : 0),
      opponentConverted: (row) =>
        op.sum(row.gamePoint === "o" && row.side === "o" ? 1 : 0),
    }),
  );
  const leadChanges = rowsByGame<{ changes: number }>(
    scores
      .filter((row) => row.leader !== null)
      .derive({ previousLeader: op.lag("leader") })
      .rollup({
        changes: (row) =>
          op.sum(
            row.previousLeader && row.previousLeader !== row.leader ? 1 : 0,
          ),
      }),
  );
  const longestRuns = rowsByGame<Pair<number>>(
    consecutiveRuns(scores, "gameIndex")
      .groupby("gameIndex")
      .rollup(longestRunRollups),
  );
  const intervals = scores.params({ breakGap: BREAK_GAP }) as ColumnTable;
  const intervalTotals = rowsByGame<{
    intervals: number[];
    intervalCount: number;
    intervalTotal: number;
    medianIntervalMs: number;
  }>(
    intervals
      .filter(
        (row, params) => row.interval > 0 && row.interval <= params.breakGap,
      )
      .rollup({ ...intervalRollups, intervals: op.array_agg("interval") }),
  );
  const progressionRows = scores.params({
    progressionStart,
    progressionEnd,
  }) as ColumnTable;
  const progressions = Map.groupBy(
    progressionRows
      .filter(
        (row, params) =>
          row.gameIndex >= params.progressionStart &&
          row.gameIndex < params.progressionEnd,
      )
      .select("gameIndex", "index", "vScore", "oScore", "diff", "at")
      .objects() as (Progression & { gameIndex: number })[],
    (row) => row.gameIndex,
  );

  return games.map(({ rallies, winner, ...game }, gameIndex) => {
    const first = rallies[0];
    const last = rallies.at(-1);
    const start = first ? Date.parse(first.at) : null;
    const end = last ? Date.parse(last.at) : null;
    const summary = summaries.get(gameIndex);
    const timing = intervalTotals.get(gameIndex);
    const biggestLead = {
      v: Math.max(0, summary?.viewerLead ?? 0),
      o: Math.max(0, summary?.opponentLead ?? 0),
    };
    const turningPoint = (summary?.lastWithoutWinnerLead ?? 0) + 1;
    const viewerOpportunities = summary?.viewerOpportunities ?? 0;
    const opponentOpportunities = summary?.opponentOpportunities ?? 0;
    const viewerConverted = summary?.viewerConverted ?? 0;
    const opponentConverted = summary?.opponentConverted ?? 0;

    return {
      ...game,
      winner,
      points: {
        v: summary?.viewerPoints ?? 0,
        o: summary?.opponentPoints ?? 0,
      },
      progression:
        progressions.get(gameIndex)?.map(({ gameIndex: _, ...row }) => row) ??
        [],
      leadChanges: leadChanges.get(gameIndex)?.changes ?? 0,
      biggestLead,
      turningPoint: turningPoint <= rallies.length ? turningPoint : null,
      longestRun: longestRuns.get(gameIndex) ?? { v: 0, o: 0 },
      winnerDeficit: biggestLead[other(winner)],
      deuce: summary?.reachedDeuce === 1,
      gamePoints: {
        v: {
          opportunities: viewerOpportunities,
          converted: viewerConverted,
          saved: opponentOpportunities - opponentConverted,
        },
        o: {
          opportunities: opponentOpportunities,
          converted: opponentConverted,
          saved: viewerOpportunities - viewerConverted,
        },
      },
      start,
      end,
      intervals: timing?.intervals ?? [],
      durationMs: start === null || end === null ? null : end - start,
      ...intervalMetrics(timing),
    };
  });
}

export type GameMetrics = ReturnType<typeof gameMetricsFor>[number];

export function gameMetrics(game: FinishedGame, includeProgression = true) {
  const [result] = gameMetricsFor([game], 0, includeProgression ? 1 : 0);
  if (!result) throw new Error("Missing game metrics");
  return result;
}

export function gamePage(newest: readonly GameMetrics[]) {
  const games = newest
    .slice(0, GAME_PAGE_SIZE)
    .map(
      ({
        start: _start,
        end: _end,
        intervals: _intervals,
        gamePoints: _gamePoints,
        ...game
      }) => game,
    );
  return {
    games,
    nextGameCursor:
      newest.length > GAME_PAGE_SIZE ? (games.at(-1)?.id ?? null) : null,
  };
}
