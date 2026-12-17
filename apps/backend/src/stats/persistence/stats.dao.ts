import { Inject, Injectable } from "@nestjs/common";
import { type RawBuilder, sql } from "kysely";
import type { CompetitionGameRow } from "../../competitions/persistence/competitions.dao.ts";
import type { CorrectionCommandRow } from "../../competitions/persistence/game-history.queries.ts";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";

type OpponentRow = {
  id: string;
  display_name: string;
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

@Injectable()
export class StatsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  opponents(viewerId: string) {
    return this.database.query(
      sql<OpponentRow>`
      WITH opponents AS (
        SELECT g.second_player_id AS id
        FROM available_competition_games AS g
        WHERE g.first_player_id = ${viewerId} AND g.status = 'finished'
        UNION
        SELECT g.first_player_id AS id
        FROM available_competition_games AS g
        WHERE g.second_player_id = ${viewerId} AND g.status = 'finished'
      )
      SELECT p.id, p.display_name
      FROM opponents AS o JOIN active_players AS p ON p.id = o.id
      ORDER BY p.display_name COLLATE NOCASE, p.id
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
        WHERE (first_player_id = ${viewerId} AND second_player_id = ${opponentId})
          OR (second_player_id = ${viewerId} AND first_player_id = ${opponentId})
      ), selected_games AS (${selection})
      SELECT g.id AS game_id, g.competition_id,
        g.target, g.status, g.winner_id, g.created_at,
        c.command_id, c.kind, c.target_command_id,
        json_extract(c.request_json, '$.playerId') AS player_id, e.occurred_at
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
