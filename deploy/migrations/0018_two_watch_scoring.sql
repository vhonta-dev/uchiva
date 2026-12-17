ALTER TABLE competition_games ADD COLUMN scoring_mode TEXT NOT NULL DEFAULT 'single'
  CHECK (scoring_mode IN ('single', 'two-watch'));

ALTER TABLE competition_games ADD COLUMN scoring_mode_version INTEGER NOT NULL DEFAULT 0
  CHECK (scoring_mode_version >= 0);

CREATE TABLE watch_readiness (
  session_id TEXT NOT NULL PRIMARY KEY REFERENCES application_sessions(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX watch_readiness_expiry ON watch_readiness(expires_at);

CREATE TABLE game_scoring_mode_actions (
  game_id TEXT NOT NULL REFERENCES competition_games(id) ON DELETE CASCADE,
  action_id TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expected_version INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('single', 'two-watch')),
  PRIMARY KEY (game_id, action_id)
) STRICT;
