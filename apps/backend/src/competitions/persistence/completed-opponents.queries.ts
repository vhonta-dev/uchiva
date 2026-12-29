import { sql } from "kysely";

export const completedOpponents = (viewerId: string) => sql`
  SELECT g.second_player_id AS id, g.created_at
  FROM available_competition_games AS g
  WHERE g.first_player_id = ${viewerId} AND g.status = 'finished'
  UNION ALL
  SELECT g.first_player_id AS id, g.created_at
  FROM available_competition_games AS g
  WHERE g.second_player_id = ${viewerId} AND g.status = 'finished'
`;
