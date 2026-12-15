ALTER TABLE competitions ADD COLUMN first_serve_strategy TEXT NOT NULL DEFAULT 'alternate'
  CHECK (first_serve_strategy IN ('alternate', 'previous-winner', 'random-each-game'));

ALTER TABLE competition_games ADD COLUMN first_server_id TEXT REFERENCES players(id)
  CHECK (first_server_id IN (first_player_id, second_player_id));

ALTER TABLE competition_games ADD COLUMN serve_revision INTEGER
  CHECK ((first_server_id IS NULL AND serve_revision IS NULL)
    OR (first_server_id IS NOT NULL AND serve_revision IS NOT NULL AND serve_revision > 0));

CREATE INDEX competition_games_by_pair_serve_revision ON competition_games (
  competition_id, min(first_player_id, second_player_id), max(first_player_id, second_player_id), serve_revision DESC
) WHERE first_server_id IS NOT NULL;

CREATE INDEX competition_games_by_pair_result ON competition_games (
  competition_id, min(first_player_id, second_player_id), max(first_player_id, second_player_id), ended_at DESC, id DESC
) WHERE status = 'finished' AND winner_id IS NOT NULL;
