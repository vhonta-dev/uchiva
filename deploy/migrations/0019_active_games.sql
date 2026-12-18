CREATE INDEX competition_games_active_first ON competition_games (first_player_id, created_at)
WHERE status = 'in_progress';
CREATE INDEX competition_games_active_second ON competition_games (second_player_id, created_at)
WHERE status = 'in_progress';

-- Supersede previous notices, including those from before active-game enforcement.
UPDATE game_invitations AS old
SET acknowledged_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE old.acknowledged_at IS NULL
  AND old.game_id IN (SELECT id FROM available_competition_games)
  AND old.recipient_id IN (SELECT id FROM active_players)
  AND EXISTS (
    SELECT 1 FROM game_invitations AS newer
    WHERE newer.recipient_id = old.recipient_id AND newer.rowid > old.rowid
  );

CREATE TRIGGER supersede_game_invitations
AFTER INSERT ON game_invitations
BEGIN
  UPDATE game_invitations
  SET acknowledged_at = NEW.created_at
  WHERE recipient_id = NEW.recipient_id AND rowid < NEW.rowid
    AND acknowledged_at IS NULL
    AND game_id IN (SELECT id FROM available_competition_games);
END;
