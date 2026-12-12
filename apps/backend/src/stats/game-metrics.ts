import { replayCorrections } from "../competitions/game-corrections.ts";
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

export function median(values: readonly number[]) {
  const ordered = values.toSorted((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  const upper = ordered[middle];
  const lower = ordered[middle - 1];
  if (upper === undefined) return null;
  return values.length % 2 || lower === undefined ? upper : (lower + upper) / 2;
}

export function mean(values: readonly number[]) {
  return values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : null;
}

type GamePoints = { opportunities: number; converted: number; saved: number };
export const emptyGamePoints = (): GamePoints => ({
  opportunities: 0,
  converted: 0,
  saved: 0,
});

export function gameMetrics(
  { rallies, winner, target, ...game }: FinishedGame,
  includeProgression = true,
) {
  const points = { v: 0, o: 0 };
  const biggestLead = { v: 0, o: 0 };
  const longestRun = { v: 0, o: 0 };
  const gamePoints = { v: emptyGamePoints(), o: emptyGamePoints() };
  const intervals: number[] = [];
  const progression: {
    index: number;
    vScore: number;
    oScore: number;
    diff: number;
    at: string;
  }[] = [];
  const start = rallies[0] ? Date.parse(rallies[0].at) : null;
  let previousTime = start;
  let leadChanges = 0;
  let lastLeader: Side | null = null;
  let turningPoint: number | null = null;
  let run = 0;
  let previousSide: Side | null = null;
  let deuce = false;

  for (const [offset, { side, at }] of rallies.entries()) {
    const index = offset + 1;
    const rival = other(side);
    if (points[side] >= target - 1 && points[side] > points[rival]) {
      gamePoints[side].opportunities++;
      gamePoints[side].converted++;
    } else if (points[rival] >= target - 1 && points[rival] > points[side]) {
      gamePoints[rival].opportunities++;
      gamePoints[side].saved++;
    }

    points[side]++;
    deuce ||= points.v === target - 1 && points.o === target - 1;
    const diff = points.v - points.o;
    biggestLead.v = Math.max(biggestLead.v, diff);
    biggestLead.o = Math.max(biggestLead.o, -diff);
    const leader = diff === 0 ? null : diff > 0 ? "v" : "o";
    if (leader) {
      if (lastLeader && leader !== lastLeader) leadChanges++;
      lastLeader = leader;
    }
    // A tie or a lost lead invalidates any earlier candidate.
    turningPoint = leader === winner ? (turningPoint ?? index) : null;

    run = side === previousSide ? run + 1 : 1;
    previousSide = side;
    longestRun[side] = Math.max(longestRun[side], run);

    const time = Date.parse(at);
    if (offset > 0 && previousTime !== null) {
      const interval = time - previousTime;
      if (interval > 0 && interval <= BREAK_GAP) intervals.push(interval);
    }
    previousTime = time;
    if (includeProgression) {
      progression.push({ index, vScore: points.v, oScore: points.o, diff, at });
    }
  }

  return {
    ...game,
    target,
    winner,
    points,
    progression,
    leadChanges,
    biggestLead,
    turningPoint,
    longestRun,
    winnerDeficit: biggestLead[other(winner)],
    deuce,
    gamePoints,
    start,
    end: previousTime,
    intervals,
    durationMs:
      start === null || previousTime === null ? null : previousTime - start,
    medianIntervalMs: median(intervals),
    meanIntervalMs: mean(intervals),
  };
}

export function gamePage(newest: readonly ReturnType<typeof gameMetrics>[]) {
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
