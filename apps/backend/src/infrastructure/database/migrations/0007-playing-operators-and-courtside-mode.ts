import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
-- Expand scoring_mode CHECK constraints to include 'courtside'.
DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT c.conname
    FROM pg_constraint AS c
    WHERE c.conrelid = 'competition_games'::regclass
      AND c.contype = 'c'
      AND (
        SELECT array_agg(a.attname::text ORDER BY a.attnum)
        FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute AS a
          ON a.attrelid = c.conrelid AND a.attnum = k.attnum
      ) = ARRAY['scoring_mode']
  LOOP
    EXECUTE format('ALTER TABLE competition_games DROP CONSTRAINT %I', constraint_name);
  END LOOP;

  FOR constraint_name IN
    SELECT c.conname
    FROM pg_constraint AS c
    WHERE c.conrelid = 'game_scoring_mode_actions'::regclass
      AND c.contype = 'c'
      AND (
        SELECT array_agg(a.attname::text ORDER BY a.attnum)
        FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute AS a
          ON a.attrelid = c.conrelid AND a.attnum = k.attnum
      ) = ARRAY['mode']
  LOOP
    EXECUTE format('ALTER TABLE game_scoring_mode_actions DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE competition_games
  ADD CONSTRAINT competition_games_scoring_mode_check
    CHECK (scoring_mode IN ('single', 'two-watch', 'courtside'));

ALTER TABLE game_scoring_mode_actions
  ADD CONSTRAINT game_scoring_mode_actions_mode_check
    CHECK (mode IN ('single', 'two-watch', 'courtside'));

-- Operators are also eligible competitors, and playing operators can use two-watch
-- scoring against other registered competitors (players or operators).
CREATE OR REPLACE FUNCTION prevent_pending_game_creation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  first_role text;
  second_role text;
  creator_role text;
BEGIN
  IF EXISTS(SELECT 1 FROM account_deletions WHERE player_id IN(NEW.first_player_id,NEW.second_player_id,NEW.creator_id)) THEN
    RAISE EXCEPTION 'A game participant is unavailable';
  END IF;

  SELECT role INTO first_role
  FROM competition_roster
  WHERE competition_id = NEW.competition_id AND member_id = NEW.first_player_id;

  SELECT role INTO second_role
  FROM competition_roster
  WHERE competition_id = NEW.competition_id AND member_id = NEW.second_player_id;

  IF first_role NOT IN ('player', 'operator', 'guest') OR second_role NOT IN ('player', 'operator', 'guest') THEN
    RAISE EXCEPTION 'Game competitors must be on the competition roster';
  END IF;

  SELECT role INTO creator_role
  FROM competition_roster
  WHERE competition_id = NEW.competition_id AND player_id = NEW.creator_id;

  IF NOT (
    (creator_role = 'player' AND NEW.creator_id IN (NEW.first_player_id, NEW.second_player_id))
    OR creator_role = 'operator'
  ) THEN
    RAISE EXCEPTION 'Game scorer must be a playing participant or competition operator';
  END IF;

  IF NEW.scoring_mode = 'two-watch'
    AND (
      first_role NOT IN ('player', 'operator')
      OR second_role NOT IN ('player', 'operator')
      OR NEW.creator_id NOT IN (NEW.first_player_id, NEW.second_player_id)
    ) THEN
    RAISE EXCEPTION 'Two-watch scoring requires two registered players';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION enforce_game_scoring_roles() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  first_role text;
  second_role text;
  creator_role text;
BEGIN
  SELECT role INTO first_role
  FROM competition_roster
  WHERE competition_id = NEW.competition_id AND member_id = NEW.first_player_id;

  SELECT role INTO second_role
  FROM competition_roster
  WHERE competition_id = NEW.competition_id AND member_id = NEW.second_player_id;

  IF NEW.creator_id IS DISTINCT FROM OLD.creator_id THEN
    SELECT role INTO creator_role
    FROM competition_roster
    WHERE competition_id = NEW.competition_id AND player_id = NEW.creator_id;

    IF NOT (
      (creator_role = 'player' AND NEW.creator_id IN (NEW.first_player_id, NEW.second_player_id))
      OR creator_role = 'operator'
    ) THEN
      RAISE EXCEPTION 'Game scorer must be a playing participant or competition operator';
    END IF;
  END IF;

  IF NEW.scoring_mode = 'two-watch'
    AND (
      first_role NOT IN ('player', 'operator')
      OR second_role NOT IN ('player', 'operator')
      OR NEW.creator_id NOT IN (NEW.first_player_id, NEW.second_player_id)
    ) THEN
    RAISE EXCEPTION 'Two-watch scoring requires two registered players';
  END IF;

  RETURN NEW;
END;
$$;
`)
    .execute(db);
}
