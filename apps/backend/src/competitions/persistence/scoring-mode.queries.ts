import { sql } from "kysely";
import type { ScoringMode, ScoringModeAction } from "../scoring-mode.ts";

export const scoringModeQueries = {
  clearExpiredReadiness: (now: number) =>
    sql`DELETE FROM watch_readiness WHERE expires_at <= ${now}`,
  reportReadiness: (sessionId: string, now: number, expiresAt: number) => sql`
    INSERT INTO watch_readiness(session_id, expires_at)
    SELECT id, least(expires_at, ${expiresAt}) FROM application_sessions
    WHERE id = ${sessionId} AND revoked_at IS NULL AND expires_at > ${now}
    ON CONFLICT(session_id) DO UPDATE SET expires_at = excluded.expires_at`,
  clearReadiness: (sessionId: string) =>
    sql`DELETE FROM watch_readiness WHERE session_id = ${sessionId}`,
  readyPlayers: (first: string, second: string, now: number) =>
    sql<{ count: number }>`
      SELECT count(DISTINCT p.id) AS count FROM active_players AS p
      JOIN application_sessions AS s ON s.player_id = p.id
      JOIN watch_readiness AS r ON r.session_id = s.id
      WHERE p.id IN (${first}, ${second}) AND s.revoked_at IS NULL
        AND s.expires_at > ${now} AND r.expires_at > ${now}`,
  recordChange: (input: ScoringModeAction) => sql`
    INSERT INTO game_scoring_mode_actions(game_id, action_id, actor_id, expected_version, mode)
    SELECT g.id, ${input.actionId}, ${input.actorId}, ${input.modeVersion}, ${input.mode}
    FROM available_competition_games AS g
    JOIN competitions AS c ON c.id = g.competition_id
    WHERE g.id = ${input.gameId} AND c.id = ${input.competitionId}
      AND g.creator_id = ${input.actorId} AND g.status = 'in_progress' AND c.ended_at IS NULL
      AND g.scoring_mode_version = ${input.modeVersion} AND g.scoring_mode <> ${input.mode}
      AND (
        ${input.mode} <> 'two-watch'
        OR (
          g.creator_id IN (g.first_player_id, g.second_player_id)
          AND EXISTS (
            SELECT 1 FROM competition_roster AS r1
            WHERE r1.competition_id = g.competition_id AND r1.member_id = g.first_player_id AND r1.role IN ('player', 'operator')
          )
          AND EXISTS (
            SELECT 1 FROM competition_roster AS r2
            WHERE r2.competition_id = g.competition_id AND r2.member_id = g.second_player_id AND r2.role IN ('player', 'operator')
          )
        )
      )
    ON CONFLICT(game_id, action_id) DO NOTHING RETURNING action_id`,
  applyChange: (input: ScoringModeAction) => sql<{ id: string }>`
    UPDATE competition_games SET scoring_mode = ${input.mode},
      scoring_mode_version = scoring_mode_version + 1
    WHERE id = ${input.gameId}
    RETURNING id`,
  action: (input: ScoringModeAction) =>
    sql<{ actor_id: string; expected_version: number; mode: ScoringMode }>`
      SELECT actor_id, expected_version, mode FROM game_scoring_mode_actions
      WHERE game_id = ${input.gameId} AND action_id = ${input.actionId}`,
};
