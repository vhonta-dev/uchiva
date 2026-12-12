import { type ColumnTable, op, rolling } from "arquero";
import type { Side } from "./game-metrics.ts";

export type ResultTotals = {
  games: number;
  viewerWins: number;
  viewerPoints: number;
  opponentPoints: number;
};

export const resultRollups = {
  games: op.count(),
  viewerWins: op.sum("viewerWon"),
  viewerPoints: op.sum("viewerPoints"),
  opponentPoints: op.sum("opponentPoints"),
};

type RunStart = { side: Side; previousSide?: Side; index: number };
type Run = { side: Side; length: number };

// The input has one ordered row per game result or rally, with its winning side and index.
export function consecutiveRuns(
  sequence: ColumnTable,
  ...partitions: string[]
) {
  return sequence
    .groupby(...partitions)
    .derive({ previousSide: op.lag("side") })
    .derive({
      runStart: rolling((row: RunStart) =>
        op.max(row.side === row.previousSide ? 0 : row.index),
      ),
    })
    .groupby(...partitions, "side", "runStart")
    .rollup({ length: op.count() });
}

export const longestRunRollups = {
  v: (row: Run) => op.max(row.side === "v" ? row.length : 0),
  o: (row: Run) => op.max(row.side === "o" ? row.length : 0),
};

type IntervalTotals = {
  intervalCount?: number;
  intervalTotal?: number;
  medianIntervalMs?: number;
};

export const intervalRollups = {
  intervalCount: op.count(),
  intervalTotal: op.sum("interval"),
  medianIntervalMs: op.median("interval"),
};

export function intervalMetrics(totals?: IntervalTotals) {
  return {
    medianIntervalMs: totals?.medianIntervalMs ?? null,
    meanIntervalMs: totals?.intervalCount
      ? (totals.intervalTotal ?? 0) / totals.intervalCount
      : null,
  };
}
