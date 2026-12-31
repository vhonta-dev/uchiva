import { Inject, Injectable } from "@nestjs/common";
import { type RawBuilder, sql } from "kysely";
import type { CompetitionGameRow } from "../../competitions/persistence/competitions.dao.ts";
import { completedOpponents } from "../../competitions/persistence/completed-opponents.queries.ts";
import type { CorrectionCommandRow } from "../../competitions/persistence/game-history.queries.ts";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";
import type { GameMetricsRow } from "../game-metrics-persistence.ts";

type OpponentRow = {
  id: string;
  display_name: string;
};

export type PlayerSummaryRow = {
  id: string;
  winner_id: string | null;
  created_at: string;
};

export type TimedCommand = Pick<
  CorrectionCommandRow,
  "command_id" | "kind" | "target_command_id" | "player_id"
> & {
  occurred_at: string;
};

type PairGame = Pick<
  CompetitionGameRow,
  "competition_id" | "target" | "status" | "winner_id" | "created_at"
>;

export type PairHistoryRow = {
  game_id: string;
} & PairGame & {
    [Key in keyof TimedCommand]: TimedCommand[Key] | null;
  };

export type PairSummaryGameRow = {
  id: string;
  competition_id: string;
  first_player_id: string;
  second_player_id: string;
  target: 11 | 21;
  winner_id: string | null;
  created_at: string;
} & {
  [Key in keyof GameMetricsRow]: GameMetricsRow[Key] | null;
};

const pairPredicate = (viewerId: string, opponentId: string) => sql`
  least(first_player_id, second_player_id) = least(${viewerId}::uuid, ${opponentId}::uuid)
  AND greatest(first_player_id, second_player_id) = greatest(${viewerId}::uuid, ${opponentId}::uuid)
`;

@Injectable()
export class StatsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  opponents(viewerId: string) {
    return this.database.query(
      sql<OpponentRow>`
      WITH opponents AS (${completedOpponents(viewerId)})
      SELECT p.id, p.display_name
      FROM opponents AS o JOIN active_players AS p ON p.id = o.id
      GROUP BY p.id, p.display_name
      ORDER BY lower(p.display_name), p.id
    `.compile(queries),
    );
  }

  playerSummary(viewerId: string) {
    return this.database.query(
      sql<PlayerSummaryRow>`
      SELECT id, winner_id, created_at
      FROM available_competition_games
      WHERE (first_player_id = ${viewerId}::uuid OR second_player_id = ${viewerId}::uuid)
        AND status = 'finished'
        AND winner_id IS NOT NULL
      ORDER BY created_at DESC, id DESC
    `.compile(queries),
    );
  }

  async pairSummary(viewerId: string, opponentId: string) {
    const [[counts], games] = await this.database.batch([
      sql<{ excluded_games: number }>`
        SELECT count(*) FILTER (WHERE status <> 'finished')::int AS excluded_games
        FROM available_competition_games
        WHERE ${pairPredicate(viewerId, opponentId)}
      `.compile(queries),
      sql<PairSummaryGameRow>`
        SELECT g.id, g.competition_id, g.first_player_id, g.second_player_id,
          g.target, g.winner_id, g.created_at,
          gm.game_id, gm.first_points, gm.second_points, gm.lead_changes,
          gm.first_biggest_lead, gm.second_biggest_lead, gm.turning_point,
          gm.first_longest_run, gm.second_longest_run, gm.winner_deficit, gm.deuce,
          gm.first_gp_opportunities, gm.first_gp_converted, gm.first_gp_saved,
          gm.second_gp_opportunities, gm.second_gp_converted, gm.second_gp_saved,
          gm.start_ms, gm.end_ms, gm.duration_ms, gm.intervals_json,
          gm.median_interval_ms, gm.mean_interval_ms
        FROM available_competition_games AS g
        LEFT JOIN game_metrics AS gm ON gm.game_id = g.id
        WHERE least(g.first_player_id, g.second_player_id) = least(${viewerId}::uuid, ${opponentId}::uuid)
          AND greatest(g.first_player_id, g.second_player_id) = greatest(${viewerId}::uuid, ${opponentId}::uuid)
          AND g.status = 'finished'
        ORDER BY g.created_at DESC, g.id DESC
      `.compile(queries),
    ]);
    return { excludedGames: counts?.excluded_games ?? 0, games };
  }

  commandsForGames(gameIds: readonly string[]) {
    if (!gameIds.length) return Promise.resolve([]);
    return this.database.query(
      sql<TimedCommand & { game_id: string }>`
        SELECT c.game_id, c.command_id, c.kind, c.target_command_id,
          c.request_json::jsonb ->> 'playerId' AS player_id,
          e.occurred_at
        FROM game_commands AS c
        JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
          AND e.kind = CASE c.kind
            WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
            WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
          END
        WHERE c.game_id = ANY(${sql.val(gameIds)}::uuid[])
          AND c.kind IN ('award_point', 'abandon', 'undo', 'redo')
        ORDER BY c.game_id, e.sequence
      `.compile(queries),
    );
  }

  pairHistory(viewerId: string, opponentId: string) {
    return this.readPair(viewerId, opponentId, sql`SELECT * FROM pair_games`);
  }

  olderFinishedGames(
    viewerId: string,
    opponentId: string,
    before: string,
    limit: number,
  ) {
    return this.readPair(
      viewerId,
      opponentId,
      sql`
      SELECT * FROM pair_games
      WHERE status = 'finished' AND (created_at, id) < (
        SELECT created_at, id FROM pair_games
        WHERE id = ${before} AND status = 'finished'
      )
      ORDER BY created_at DESC, id DESC
      LIMIT ${limit}
    `,
    );
  }

  private readPair(
    viewerId: string,
    opponentId: string,
    selection: RawBuilder<unknown>,
  ) {
    return this.database.query(
      sql<PairHistoryRow>`
      WITH pair_games AS (
        SELECT id, competition_id, target, status, winner_id, created_at
        FROM available_competition_games
        WHERE ${pairPredicate(viewerId, opponentId)}
      ), selected_games AS (${selection})
      SELECT g.id AS game_id, g.competition_id,
        g.target, g.status, g.winner_id, g.created_at,
        c.command_id, c.kind, c.target_command_id,
        c.request_json::jsonb ->> 'playerId' AS player_id, e.occurred_at
      FROM selected_games AS g
      LEFT JOIN game_commands AS c ON g.status = 'finished' AND c.game_id = g.id
        AND c.kind IN ('award_point', 'abandon', 'undo', 'redo')
      LEFT JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
        AND e.kind = CASE c.kind
          WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
          WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
        END
      ORDER BY g.created_at DESC, g.id DESC, e.sequence
    `.compile(queries),
    );
  }
}
