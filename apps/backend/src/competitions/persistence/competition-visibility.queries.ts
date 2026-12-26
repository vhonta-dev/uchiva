import { sql } from "kysely";

export type CompetitionViewer = { playerId: string; isOwner: boolean };

export function visibleGame(
  { playerId, isOwner }: CompetitionViewer,
  alias: string,
) {
  if (isOwner) return sql`true`;
  const first = sql.ref(`${alias}.first_player_id`);
  const second = sql.ref(`${alias}.second_player_id`);
  const competition = sql.ref(`${alias}.competition_id`);
  const organizer = sql.ref(`${alias}.creator_id`);
  return sql`(
    ${playerId}::uuid IN (${first}, ${second}, ${organizer})
    OR EXISTS (
      SELECT 1
      FROM competition_roster AS competitor
      WHERE competitor.competition_id = ${competition}
        AND competitor.member_id IN (${first}, ${second})
        AND competitor.player_id IS NOT NULL
      HAVING count(*) > 0 AND bool_and(EXISTS (
        SELECT 1 FROM player_friendships AS friendship
        WHERE friendship.first_player_id = least(${playerId}::uuid, competitor.player_id)
          AND friendship.second_player_id = greatest(${playerId}::uuid, competitor.player_id)
          AND friendship.accepted_at IS NOT NULL
      ))
    )
  )`;
}

export function visibleCompetition(viewer: CompetitionViewer) {
  if (viewer.isOwner) return sql`true`;
  return sql`(
    s.organizer_id = ${viewer.playerId}
    OR EXISTS (
      SELECT 1 FROM competition_roster AS member
      WHERE member.competition_id = s.id AND member.player_id = ${viewer.playerId}
    )
    OR EXISTS (
      SELECT 1 FROM available_competition_games AS visible_game
      WHERE visible_game.competition_id = s.id AND ${visibleGame(viewer, "visible_game")}
    )
  )`;
}
