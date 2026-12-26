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
    role: "player" | "operator";
    firstPlayerName: string;
    secondPlayerName: string;
    firstScore: number;
    secondScore: number;
    opponentName: string;
    ownScore: number;
    opponentScore: number;
  }>`
    SELECT g.id AS "gameId",
      g.competition_id AS "competitionId",
      c.name AS "competitionName",
      CASE WHEN ${playerId} IN (g.first_player_id, g.second_player_id)
        THEN 'player' ELSE 'operator' END AS "role",
      coalesce(p1.display_name, r1.guest_name, '') AS "firstPlayerName",
      coalesce(p2.display_name, r2.guest_name, '') AS "secondPlayerName",
      g.first_score AS "firstScore",
      g.second_score AS "secondScore",
      CASE
        WHEN g.first_player_id = ${playerId} THEN coalesce(p2.display_name, r2.guest_name, '')
        WHEN g.second_player_id = ${playerId} THEN coalesce(p1.display_name, r1.guest_name, '')
        ELSE coalesce(p1.display_name, r1.guest_name, '') || ' vs ' || coalesce(p2.display_name, r2.guest_name, '')
      END AS "opponentName",
      CASE
        WHEN g.first_player_id = ${playerId} THEN g.first_score
        WHEN g.second_player_id = ${playerId} THEN g.second_score
        ELSE g.first_score
      END AS "ownScore",
      CASE
        WHEN g.first_player_id = ${playerId} THEN g.second_score
        WHEN g.second_player_id = ${playerId} THEN g.first_score
        ELSE g.second_score
      END AS "opponentScore"
    FROM available_competition_games AS g
    JOIN competitions AS c ON c.id = g.competition_id
    JOIN competition_roster AS r1 ON r1.competition_id = g.competition_id AND r1.member_id = g.first_player_id
    LEFT JOIN active_players AS p1 ON p1.id = r1.player_id
    JOIN competition_roster AS r2 ON r2.competition_id = g.competition_id AND r2.member_id = g.second_player_id
    LEFT JOIN active_players AS p2 ON p2.id = r2.player_id
    WHERE g.status = 'in_progress' AND c.ended_at IS NULL
      AND g.scoring_mode <> 'courtside'
      AND (r1.role = 'guest' OR p1.id IS NOT NULL)
      AND (r2.role = 'guest' OR p2.id IS NOT NULL)
      AND (g.first_player_id = ${playerId} OR g.second_player_id = ${playerId} OR g.creator_id = ${playerId})
    ORDER BY g.created_at DESC, g.id DESC`,
};
