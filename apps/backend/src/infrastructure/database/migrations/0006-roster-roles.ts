import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
-- Drop composite roster foreign keys and redundant first_server_id -> players FK
-- so competition_roster can support competition-scoped guests (player_id IS NULL).
DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT c.conname
    FROM pg_constraint AS c
    WHERE c.conrelid = 'competition_games'::regclass
      AND c.contype = 'f'
      AND (
        c.confrelid = 'competition_roster'::regclass
        OR (
          c.confrelid = 'players'::regclass
          AND (
            SELECT array_agg(a.attname::text ORDER BY a.attnum)
            FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
            JOIN pg_attribute AS a
              ON a.attrelid = c.conrelid AND a.attnum = k.attnum
          ) = ARRAY['first_server_id']
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE competition_games DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE competition_roster
  ADD COLUMN member_id text,
  ADD COLUMN role text NOT NULL DEFAULT 'player',
  ADD COLUMN guest_name text;

UPDATE competition_roster
SET member_id = player_id
WHERE member_id IS NULL;

ALTER TABLE competition_roster
  DROP CONSTRAINT competition_roster_pkey,
  ALTER COLUMN member_id SET NOT NULL,
  ALTER COLUMN player_id DROP NOT NULL,
  ADD CONSTRAINT competition_roster_pkey PRIMARY KEY (competition_id, member_id),
  ADD CONSTRAINT competition_roster_unique_player UNIQUE (competition_id, player_id),
  ADD CONSTRAINT competition_roster_member_id_uuid
    CHECK (member_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  ADD CONSTRAINT competition_roster_role_check
    CHECK (role IN ('player', 'operator', 'guest')),
  ADD CONSTRAINT competition_roster_role_columns_check
    CHECK (
      (role IN ('player', 'operator')
        AND player_id IS NOT NULL
        AND member_id = player_id
        AND guest_name IS NULL)
      OR (role = 'guest'
        AND player_id IS NULL
        AND guest_name IS NOT NULL
        AND btrim(guest_name) <> ''
        AND char_length(btrim(guest_name)) <= 160)
    );

CREATE UNIQUE INDEX competition_roster_unique_guest_name
  ON competition_roster (competition_id, lower(btrim(guest_name)))
  WHERE role = 'guest';

DROP INDEX IF EXISTS competition_roster_by_player;
CREATE INDEX competition_roster_by_player
  ON competition_roster (player_id, competition_id)
  WHERE player_id IS NOT NULL;

ALTER TABLE competition_games
  ADD CONSTRAINT competition_games_first_roster_fk
    FOREIGN KEY (competition_id, first_player_id)
    REFERENCES competition_roster(competition_id, member_id),
  ADD CONSTRAINT competition_games_second_roster_fk
    FOREIGN KEY (competition_id, second_player_id)
    REFERENCES competition_roster(competition_id, member_id);

CREATE OR REPLACE FUNCTION normalize_competition_roster() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.member_id IS NULL AND NEW.player_id IS NOT NULL THEN
    NEW.member_id := NEW.player_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS normalize_competition_roster ON competition_roster;
CREATE TRIGGER normalize_competition_roster
  BEFORE INSERT ON competition_roster
  FOR EACH ROW EXECUTE FUNCTION normalize_competition_roster();

CREATE OR REPLACE FUNCTION require_active_related_player() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.player_id IS NOT NULL AND EXISTS(SELECT 1 FROM account_deletions WHERE player_id=NEW.player_id) THEN
    RAISE EXCEPTION 'The player is unavailable';
  END IF;
  RETURN NEW;
END;
$$;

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

  IF first_role NOT IN ('player', 'guest') OR second_role NOT IN ('player', 'guest') THEN
    RAISE EXCEPTION 'Game competitors must be players or guests';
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
    AND (first_role <> 'player' OR second_role <> 'player' OR NEW.creator_id NOT IN (NEW.first_player_id, NEW.second_player_id)) THEN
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
    AND (first_role <> 'player' OR second_role <> 'player' OR NEW.creator_id NOT IN (NEW.first_player_id, NEW.second_player_id)) THEN
    RAISE EXCEPTION 'Two-watch scoring requires two registered players';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_game_scoring_roles ON competition_games;
CREATE TRIGGER enforce_game_scoring_roles
  BEFORE UPDATE OF creator_id, scoring_mode ON competition_games
  FOR EACH ROW EXECUTE FUNCTION enforce_game_scoring_roles();
`)
    .execute(db);
}
