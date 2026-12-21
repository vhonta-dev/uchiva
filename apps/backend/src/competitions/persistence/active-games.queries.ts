import { type RawBuilder, sql } from "kysely";

export function activeGameConflict(
  firstId: string | RawBuilder<unknown>,
  secondId: string | RawBuilder<unknown>,
  excludedGameId: string | RawBuilder<unknown> | null = null,
) {
  return sql`EXISTS (
    SELECT 1 FROM available_competition_games AS active
    JOIN competitions AS competition ON competition.id = active.competition_id
    WHERE active.status = 'in_progress' AND competition.ended_at IS NULL
      AND active.id IS DISTINCT FROM ${excludedGameId}
      AND (active.first_player_id IN (${firstId}, ${secondId})
        OR active.second_player_id IN (${firstId}, ${secondId}))
  )`;
}

export const activeGameQueries = {
  forPlayer: (playerId: string) => sql<{
    gameId: string;
    competitionId: string;
    competitionName: string;
    opponentName: string;
    ownScore: number;
    opponentScore: number;
  }>`
    SELECT g.id AS "gameId", g.competition_id AS "competitionId", c.name AS "competitionName",
      p.display_name AS "opponentName",
      CASE WHEN g.first_player_id = ${playerId} THEN g.first_score ELSE g.second_score END AS "ownScore",
      CASE WHEN g.first_player_id = ${playerId} THEN g.second_score ELSE g.first_score END AS "opponentScore"
    FROM available_competition_games AS g
    JOIN competitions AS c ON c.id = g.competition_id
    JOIN active_players AS p ON p.id = CASE WHEN g.first_player_id = ${playerId}
      THEN g.second_player_id ELSE g.first_player_id END
    WHERE g.status = 'in_progress' AND c.ended_at IS NULL
      AND (g.first_player_id = ${playerId} OR g.second_player_id = ${playerId})
    ORDER BY g.created_at DESC, g.id DESC`,
};
