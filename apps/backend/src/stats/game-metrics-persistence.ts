import { type Kysely, sql, type Transaction } from "kysely";
import {
  effectiveRallies,
  type GameMetrics,
  gameMetrics,
  type Progression,
} from "./game-metrics.ts";
import type { TimedCommand } from "./persistence/stats.dao.ts";

export type GameMetricsRow = {
  game_id: string;
  first_points: number;
  second_points: number;
  lead_changes: number;
  first_biggest_lead: number;
  second_biggest_lead: number;
  turning_point: number | null;
  first_longest_run: number;
  second_longest_run: number;
  winner_deficit: number;
  deuce: boolean;
  first_gp_opportunities: number;
  first_gp_converted: number;
  first_gp_saved: number;
  second_gp_opportunities: number;
  second_gp_converted: number;
  second_gp_saved: number;
  start_ms: number | null;
  end_ms: number | null;
  duration_ms: number | null;
  intervals_json: string;
  median_interval_ms: number | null;
  mean_interval_ms: number | null;
};

type FinishedGameIdentity = {
  id: string;
  competition_id: string;
  first_player_id: string;
  second_player_id: string;
  target: 11 | 21;
  winner_id: string | null;
  created_at: string;
};

export function computeGameMetricsRow(
  game: FinishedGameIdentity,
  commands: readonly TimedCommand[],
): GameMetricsRow {
  if (
    game.winner_id !== game.first_player_id &&
    game.winner_id !== game.second_player_id
  ) {
    throw new Error("Invalid finished game winner for game_metrics");
  }
  const metrics = gameMetrics(
    {
      id: game.id,
      competitionId: game.competition_id,
      target: game.target,
      createdAt: game.created_at,
      winner: game.winner_id === game.first_player_id ? "v" : "o",
      rallies: effectiveRallies(
        commands,
        game.first_player_id,
        game.second_player_id,
      ),
    },
    false,
  );
  return {
    game_id: game.id,
    first_points: metrics.points.v,
    second_points: metrics.points.o,
    lead_changes: metrics.leadChanges,
    first_biggest_lead: metrics.biggestLead.v,
    second_biggest_lead: metrics.biggestLead.o,
    turning_point: metrics.turningPoint,
    first_longest_run: metrics.longestRun.v,
    second_longest_run: metrics.longestRun.o,
    winner_deficit: metrics.winnerDeficit,
    deuce: metrics.deuce,
    first_gp_opportunities: metrics.gamePoints.v.opportunities,
    first_gp_converted: metrics.gamePoints.v.converted,
    first_gp_saved: metrics.gamePoints.v.saved,
    second_gp_opportunities: metrics.gamePoints.o.opportunities,
    second_gp_converted: metrics.gamePoints.o.converted,
    second_gp_saved: metrics.gamePoints.o.saved,
    start_ms: metrics.start,
    end_ms: metrics.end,
    duration_ms: metrics.durationMs,
    intervals_json: JSON.stringify(metrics.intervals),
    median_interval_ms: metrics.medianIntervalMs,
    mean_interval_ms: metrics.meanIntervalMs,
  };
}

export function metricsFromRow(
  game: FinishedGameIdentity,
  row: GameMetricsRow,
  viewerId: string,
  progression: Progression[] = [],
): GameMetrics {
  const viewerIsFirst = game.first_player_id === viewerId;
  const v = <T>(first: T, second: T) => (viewerIsFirst ? first : second);
  const o = <T>(first: T, second: T) => (viewerIsFirst ? second : first);
  return {
    id: game.id,
    competitionId: game.competition_id,
    target: game.target,
    createdAt: game.created_at,
    winner: game.winner_id === viewerId ? "v" : "o",
    points: {
      v: v(row.first_points, row.second_points),
      o: o(row.first_points, row.second_points),
    },
    progression,
    leadChanges: row.lead_changes,
    biggestLead: {
      v: v(row.first_biggest_lead, row.second_biggest_lead),
      o: o(row.first_biggest_lead, row.second_biggest_lead),
    },
    turningPoint: row.turning_point,
    longestRun: {
      v: v(row.first_longest_run, row.second_longest_run),
      o: o(row.first_longest_run, row.second_longest_run),
    },
    winnerDeficit: row.winner_deficit,
    deuce: row.deuce,
    gamePoints: {
      v: {
        opportunities: v(
          row.first_gp_opportunities,
          row.second_gp_opportunities,
        ),
        converted: v(row.first_gp_converted, row.second_gp_converted),
        saved: v(row.first_gp_saved, row.second_gp_saved),
      },
      o: {
        opportunities: o(
          row.first_gp_opportunities,
          row.second_gp_opportunities,
        ),
        converted: o(row.first_gp_converted, row.second_gp_converted),
        saved: o(row.first_gp_saved, row.second_gp_saved),
      },
    },
    start: row.start_ms,
    end: row.end_ms,
    intervals: JSON.parse(row.intervals_json) as number[],
    durationMs: row.duration_ms,
    medianIntervalMs: row.median_interval_ms,
    meanIntervalMs: row.mean_interval_ms,
  };
}

export async function insertGameMetricsRow(
  executor: Kysely<unknown> | Transaction<unknown>,
  row: GameMetricsRow,
) {
  await sql`
    INSERT INTO game_metrics (
      game_id, first_points, second_points, lead_changes,
      first_biggest_lead, second_biggest_lead, turning_point,
      first_longest_run, second_longest_run, winner_deficit, deuce,
      first_gp_opportunities, first_gp_converted, first_gp_saved,
      second_gp_opportunities, second_gp_converted, second_gp_saved,
      start_ms, end_ms, duration_ms, intervals_json,
      median_interval_ms, mean_interval_ms
    )
    VALUES (
      ${row.game_id}, ${row.first_points}, ${row.second_points}, ${row.lead_changes},
      ${row.first_biggest_lead}, ${row.second_biggest_lead}, ${row.turning_point},
      ${row.first_longest_run}, ${row.second_longest_run}, ${row.winner_deficit}, ${row.deuce},
      ${row.first_gp_opportunities}, ${row.first_gp_converted}, ${row.first_gp_saved},
      ${row.second_gp_opportunities}, ${row.second_gp_converted}, ${row.second_gp_saved},
      ${row.start_ms}, ${row.end_ms}, ${row.duration_ms}, ${row.intervals_json},
      ${row.median_interval_ms}, ${row.mean_interval_ms}
    )
    ON CONFLICT (game_id) DO UPDATE SET
      first_points = excluded.first_points,
      second_points = excluded.second_points,
      lead_changes = excluded.lead_changes,
      first_biggest_lead = excluded.first_biggest_lead,
      second_biggest_lead = excluded.second_biggest_lead,
      turning_point = excluded.turning_point,
      first_longest_run = excluded.first_longest_run,
      second_longest_run = excluded.second_longest_run,
      winner_deficit = excluded.winner_deficit,
      deuce = excluded.deuce,
      first_gp_opportunities = excluded.first_gp_opportunities,
      first_gp_converted = excluded.first_gp_converted,
      first_gp_saved = excluded.first_gp_saved,
      second_gp_opportunities = excluded.second_gp_opportunities,
      second_gp_converted = excluded.second_gp_converted,
      second_gp_saved = excluded.second_gp_saved,
      start_ms = excluded.start_ms,
      end_ms = excluded.end_ms,
      duration_ms = excluded.duration_ms,
      intervals_json = excluded.intervals_json,
      median_interval_ms = excluded.median_interval_ms,
      mean_interval_ms = excluded.mean_interval_ms
  `.execute(executor);
}

export async function upsertGameMetrics(
  executor: Kysely<unknown> | Transaction<unknown>,
  game: FinishedGameIdentity,
) {
  const { rows: commands } = await sql<TimedCommand>`
    SELECT c.command_id, c.kind, c.target_command_id,
      c.request_json::jsonb ->> 'playerId' AS player_id,
      e.occurred_at
    FROM game_commands AS c
    JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
      AND e.kind = CASE c.kind
        WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
        WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
      END
    WHERE c.game_id = ${game.id}
      AND c.kind IN ('award_point', 'abandon', 'undo', 'redo')
    ORDER BY e.sequence
  `.execute(executor);
  const row = computeGameMetricsRow(game, commands);
  await insertGameMetricsRow(executor, row);
}

export async function deleteGameMetrics(
  executor: Kysely<unknown> | Transaction<unknown>,
  gameId: string,
) {
  await sql`DELETE FROM game_metrics WHERE game_id = ${gameId}`.execute(
    executor,
  );
}
