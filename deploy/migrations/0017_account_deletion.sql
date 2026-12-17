CREATE TABLE account_deletions (
  player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  handoffs TEXT NOT NULL CHECK (json_valid(handoffs)),
  available_at INTEGER NOT NULL,
  lease_id TEXT,
  lease_until INTEGER,
  game_id TEXT,
  failures INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE INDEX account_deletions_available ON account_deletions (available_at, player_id);

CREATE INDEX account_deletions_game ON account_deletions (game_id);

CREATE INDEX application_sessions_by_player ON application_sessions (player_id);

CREATE INDEX application_registration_grants_by_email ON application_registration_grants (email);

CREATE INDEX competition_roster_by_player ON competition_roster (player_id, competition_id);

CREATE INDEX competition_games_by_first_player ON competition_games (first_player_id, id);

CREATE INDEX competition_games_by_second_player ON competition_games (second_player_id, id);

CREATE INDEX competition_games_by_scorer ON competition_games (creator_id, id);

CREATE INDEX competition_games_by_rematch_source ON competition_games (rematch_of_id);

CREATE INDEX competition_point_actions_by_player ON competition_point_actions (player_id, game_id);

CREATE INDEX game_invitations_by_recipient ON game_invitations (recipient_id);

-- Replace required references without rebuilding the parent tables that games
-- and events reference. Existing rows retain their organizer and command actor.
ALTER TABLE competitions RENAME COLUMN organizer_id TO legacy_organizer_id;

ALTER TABLE competitions ADD COLUMN organizer_id TEXT REFERENCES players(id);

UPDATE competitions SET organizer_id = legacy_organizer_id;

ALTER TABLE competitions DROP COLUMN legacy_organizer_id;

CREATE INDEX competitions_by_organizer ON competitions (organizer_id, id);

ALTER TABLE game_commands RENAME COLUMN actor_id TO legacy_actor_id;

ALTER TABLE game_commands ADD COLUMN actor_id TEXT REFERENCES players(id);

UPDATE game_commands SET actor_id = legacy_actor_id;

ALTER TABLE game_commands DROP COLUMN legacy_actor_id;

CREATE INDEX game_commands_by_actor ON game_commands (actor_id, game_id);

CREATE INDEX game_commands_by_target ON game_commands (game_id, target_command_id);

CREATE TRIGGER competitions_require_open_organizer_on_insert
BEFORE INSERT ON competitions
WHEN NEW.ended_at IS NULL AND (NEW.organizer_id IS NULL OR EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id = NEW.organizer_id
))
BEGIN
  SELECT RAISE(ABORT, 'An open competition needs an active organizer');
END;

CREATE TRIGGER competitions_require_open_organizer_on_change
BEFORE UPDATE OF organizer_id, ended_at ON competitions
WHEN NEW.ended_at IS NULL AND (NEW.organizer_id IS NULL OR EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id = NEW.organizer_id
))
BEGIN
  SELECT RAISE(ABORT, 'An open competition needs an active organizer');
END;

CREATE VIEW active_players AS
SELECT p.* FROM players AS p
WHERE NOT EXISTS (SELECT 1 FROM account_deletions WHERE player_id = p.id);

CREATE VIEW available_competition_games AS
SELECT g.* FROM competition_games AS g
WHERE NOT EXISTS (
  SELECT 1 FROM account_deletions AS d
  WHERE d.player_id IN (g.first_player_id, g.second_player_id, g.creator_id)
) AND NOT EXISTS (
  SELECT 1 FROM account_deletions WHERE game_id = g.id
) AND NOT EXISTS (
  SELECT 1 FROM game_commands AS c JOIN account_deletions AS d ON d.player_id = c.actor_id
  WHERE c.game_id = g.id
) AND NOT EXISTS (
  SELECT 1 FROM competition_point_actions AS a JOIN account_deletions AS d ON d.player_id = a.player_id
  WHERE a.game_id = g.id
);

CREATE TRIGGER game_commands_require_available_game
BEFORE INSERT ON game_commands
WHEN (NEW.actor_id IS NULL AND NEW.kind <> 'end_competition') OR EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id = NEW.actor_id
) OR NOT EXISTS (
  SELECT 1 FROM available_competition_games WHERE id = NEW.game_id
)
BEGIN
  SELECT RAISE(ABORT, 'This game action is unavailable');
END;

CREATE TRIGGER prevent_pending_game_creation
BEFORE INSERT ON competition_games
WHEN EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id IN (NEW.first_player_id, NEW.second_player_id, NEW.creator_id)
)
BEGIN
  SELECT RAISE(ABORT, 'A game participant is unavailable');
END;

CREATE TRIGGER prevent_pending_game_mutation
BEFORE UPDATE OF creator_id, first_score, second_score, status, dismissal_revision ON competition_games
WHEN NOT EXISTS (SELECT 1 FROM available_competition_games WHERE id = OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'This game is unavailable');
END;

CREATE TRIGGER prevent_pending_roster_addition
BEFORE INSERT ON competition_roster
WHEN EXISTS (SELECT 1 FROM account_deletions WHERE player_id = NEW.player_id)
BEGIN
  SELECT RAISE(ABORT, 'A roster member is unavailable');
END;

CREATE TRIGGER prevent_pending_friendship
BEFORE INSERT ON player_friendships
WHEN EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id IN (NEW.first_player_id, NEW.second_player_id)
)
BEGIN
  SELECT RAISE(ABORT, 'A friendship participant is unavailable');
END;

CREATE TRIGGER prevent_pending_friendship_acceptance
BEFORE UPDATE OF accepted_at ON player_friendships
WHEN EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id IN (NEW.first_player_id, NEW.second_player_id)
)
BEGIN
  SELECT RAISE(ABORT, 'A friendship participant is unavailable');
END;

CREATE TRIGGER prevent_pending_invitation_change
BEFORE UPDATE OF acknowledged_at ON game_invitations
WHEN EXISTS (SELECT 1 FROM account_deletions WHERE player_id = NEW.recipient_id)
  OR NOT EXISTS (SELECT 1 FROM available_competition_games WHERE id = NEW.game_id)
BEGIN
  SELECT RAISE(ABORT, 'This invitation is unavailable');
END;

CREATE TRIGGER prevent_pending_profile_change
BEFORE UPDATE OF display_name, avatar_key ON players
WHEN EXISTS (SELECT 1 FROM account_deletions WHERE player_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'This account is pending deletion');
END;

CREATE TRIGGER prevent_pending_push_subscription
BEFORE INSERT ON push_subscriptions
WHEN EXISTS (SELECT 1 FROM account_deletions WHERE player_id = NEW.player_id)
BEGIN
  SELECT RAISE(ABORT, 'This account is pending deletion');
END;

CREATE TRIGGER delete_game_dependencies
BEFORE DELETE ON competition_games
BEGIN
  DELETE FROM game_events WHERE game_id = OLD.id;
  DELETE FROM game_commands WHERE game_id = OLD.id;
  DELETE FROM competition_point_actions WHERE game_id = OLD.id;
END;
