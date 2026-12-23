import { type Kysely, sql } from "kysely";
import {
  computeGameMetricsRow,
  insertGameMetricsRow,
} from "../../../stats/game-metrics-persistence.ts";
import type { TimedCommand } from "../../../stats/persistence/stats.dao.ts";

type BackfillGameRow = {
  id: string;
  competition_id: string;
  first_player_id: string;
  second_player_id: string;
  target: 11 | 21;
  winner_id: string | null;
  created_at: string;
};

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM competition_point_actions LIMIT 1) THEN
    RAISE EXCEPTION 'competition_point_actions is not empty; aborting drop';
  END IF;
END $$;

CREATE OR REPLACE VIEW available_competition_games AS
SELECT g.* FROM competition_games g
WHERE NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.player_id IN (g.first_player_id,g.second_player_id,g.creator_id))
  AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE game_id=g.id)
  AND NOT EXISTS (SELECT 1 FROM game_commands c JOIN account_deletions d ON d.player_id=c.actor_id WHERE c.game_id=g.id);

CREATE OR REPLACE FUNCTION delete_game_dependencies() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM game_events WHERE game_id=OLD.id;
  DELETE FROM game_commands WHERE game_id=OLD.id;
  RETURN OLD;
END;
$$;

DROP INDEX IF EXISTS competition_point_actions_by_player;
DROP TABLE competition_point_actions;

ALTER TABLE competition_games SET (fillfactor = 85);

-- Foreign-key and deletion-path indexes
CREATE INDEX competition_games_by_first_server
  ON competition_games(first_server_id)
  WHERE first_server_id IS NOT NULL;
CREATE INDEX game_scoring_mode_actions_by_actor
  ON game_scoring_mode_actions(actor_id);
CREATE INDEX player_approval_decisions_by_actor
  ON player_approval_decisions(actor_id)
  WHERE actor_id IS NOT NULL;
CREATE INDEX player_identity_recoveries_by_player
  ON player_identity_recoveries(player_id);
CREATE INDEX player_identity_recoveries_by_actor
  ON player_identity_recoveries(actor_id)
  WHERE actor_id IS NOT NULL;
CREATE INDEX application_sessions_by_firebase_uid
  ON application_sessions(firebase_uid)
  WHERE firebase_uid IS NOT NULL;

-- Query-driven and partial hot-path indexes
CREATE INDEX competition_games_by_pair_created
  ON competition_games(
    (least(first_player_id, second_player_id)),
    (greatest(first_player_id, second_player_id)),
    created_at DESC,
    id DESC
  );
CREATE INDEX competitions_by_created
  ON competitions(created_at DESC, id ASC);
CREATE INDEX avatar_cleanup_by_eligible_at
  ON avatar_cleanup(eligible_at);
CREATE INDEX avatar_cleanup_by_prefix
  ON avatar_cleanup(object_key text_pattern_ops);
CREATE INDEX players_by_avatar_key
  ON players(avatar_key)
  WHERE avatar_key IS NOT NULL;
CREATE INDEX players_approved_directory
  ON players(display_name, id)
  INCLUDE (avatar_key)
  WHERE approval_status = 'approved';
CREATE INDEX firebase_deletion_tombstones_by_expiry
  ON firebase_deletion_tombstones(expires_at);
CREATE INDEX competition_games_in_progress_by_competition
  ON competition_games(competition_id)
  WHERE status = 'in_progress';
CREATE INDEX game_events_rematch_started
  ON game_events(game_id, sequence)
  WHERE kind = 'rematch_started';
CREATE INDEX game_events_recent_points
  ON game_events(game_id, sequence DESC)
  INCLUDE (command_id)
  WHERE kind = 'point_awarded';
CREATE INDEX application_sessions_active_by_player
  ON application_sessions(player_id, expires_at)
  WHERE revoked_at IS NULL;

-- Replace stale or suboptimal indexes
DROP INDEX account_deletions_available;
CREATE INDEX account_deletions_available
  ON account_deletions(available_at, job_id);

DROP INDEX game_invitations_pending_by_recipient;
CREATE INDEX game_invitations_pending_by_recipient
  ON game_invitations(recipient_id, invitation_sequence DESC)
  WHERE acknowledged_at IS NULL;

DROP INDEX competition_games_by_rematch_source;
CREATE INDEX competition_games_by_rematch_source
  ON competition_games(rematch_of_id, competition_id, created_revision, id)
  WHERE rematch_of_id IS NOT NULL;

DROP INDEX game_commands_by_target;
CREATE INDEX game_commands_by_target
  ON game_commands(game_id, target_command_id)
  WHERE target_command_id IS NOT NULL;

DROP INDEX game_commands_by_actor;
CREATE INDEX game_commands_by_actor
  ON game_commands(actor_id, game_id)
  WHERE actor_id IS NOT NULL;

DROP INDEX account_deletions_game;
CREATE INDEX account_deletions_game
  ON account_deletions(game_id)
  WHERE game_id IS NOT NULL;

DROP INDEX competitions_by_organizer;
CREATE INDEX competitions_by_organizer
  ON competitions(organizer_id, id)
  WHERE organizer_id IS NOT NULL;

DROP INDEX application_registration_grants_by_uid;
CREATE INDEX application_registration_grants_by_uid
  ON application_registration_grants(firebase_uid)
  WHERE firebase_uid IS NOT NULL;

DROP INDEX game_events_by_command;
CREATE INDEX game_events_by_command
  ON game_events(game_id, command_id, kind, sequence)
  INCLUDE (occurred_at);

DROP INDEX push_subscriptions_player;
CREATE INDEX push_subscriptions_player
  ON push_subscriptions(player_id, last_success_at DESC NULLS LAST, created_at DESC);

DROP INDEX competition_games_by_first_player;
CREATE INDEX competition_games_by_first_player
  ON competition_games(first_player_id, id)
  INCLUDE (status, second_player_id);

DROP INDEX competition_games_by_second_player;
CREATE INDEX competition_games_by_second_player
  ON competition_games(second_player_id, id)
  INCLUDE (status, first_player_id);

-- Precomputed per-finished-game analytics summary
CREATE TABLE game_metrics (
  game_id text PRIMARY KEY REFERENCES competition_games(id) ON DELETE CASCADE,
  first_points integer NOT NULL CHECK (first_points >= 0),
  second_points integer NOT NULL CHECK (second_points >= 0),
  lead_changes integer NOT NULL CHECK (lead_changes >= 0),
  first_biggest_lead integer NOT NULL CHECK (first_biggest_lead >= 0),
  second_biggest_lead integer NOT NULL CHECK (second_biggest_lead >= 0),
  turning_point integer,
  first_longest_run integer NOT NULL CHECK (first_longest_run >= 0),
  second_longest_run integer NOT NULL CHECK (second_longest_run >= 0),
  winner_deficit integer NOT NULL CHECK (winner_deficit >= 0),
  deuce boolean NOT NULL,
  first_gp_opportunities integer NOT NULL CHECK (first_gp_opportunities >= 0),
  first_gp_converted integer NOT NULL CHECK (first_gp_converted >= 0),
  first_gp_saved integer NOT NULL CHECK (first_gp_saved >= 0),
  second_gp_opportunities integer NOT NULL CHECK (second_gp_opportunities >= 0),
  second_gp_converted integer NOT NULL CHECK (second_gp_converted >= 0),
  second_gp_saved integer NOT NULL CHECK (second_gp_saved >= 0),
  start_ms bigint,
  end_ms bigint,
  duration_ms bigint,
  intervals_json text NOT NULL CHECK (intervals_json IS JSON),
  median_interval_ms double precision,
  mean_interval_ms double precision
);

CREATE FUNCTION invalidate_game_metrics() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM game_metrics WHERE game_id = NEW.game_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER game_events_invalidate_metrics AFTER UPDATE OF occurred_at ON game_events
FOR EACH ROW WHEN (OLD.occurred_at IS DISTINCT FROM NEW.occurred_at)
EXECUTE FUNCTION invalidate_game_metrics();
`)
    .execute(db);

  // Backfill game_metrics for any already-finished games.
  const { rows: finishedGames } = await sql<BackfillGameRow>`
    SELECT id, competition_id, first_player_id, second_player_id, target, winner_id, created_at
    FROM competition_games
    WHERE status = 'finished' AND winner_id IS NOT NULL
    ORDER BY created_at, id
  `.execute(db);
  if (!finishedGames.length) return;

  const { rows: allCommands } = await sql<TimedCommand & { game_id: string }>`
    SELECT c.game_id, c.command_id, c.kind, c.target_command_id,
      c.request_json::jsonb ->> 'playerId' AS player_id,
      e.occurred_at
    FROM competition_games AS g
    JOIN game_commands AS c ON c.game_id = g.id
      AND c.kind IN ('award_point', 'abandon', 'undo', 'redo')
    JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
      AND e.kind = CASE c.kind
        WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
        WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
      END
    WHERE g.status = 'finished' AND g.winner_id IS NOT NULL
    ORDER BY c.game_id, e.sequence
  `.execute(db);

  const byGame = Map.groupBy(allCommands, (row) => row.game_id);
  for (const game of finishedGames) {
    const row = computeGameMetricsRow(game, byGame.get(game.id) ?? []);
    await insertGameMetricsRow(db, row);
  }
}
