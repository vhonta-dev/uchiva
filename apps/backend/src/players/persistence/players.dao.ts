import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";

const playerQueries = {
  findPlayer: ({ email }: { email: string }) =>
    queries
      .selectFrom("players")
      .selectAll()
      .select((eb) =>
        eb
          .exists(
            eb
              .selectFrom("account_deletions")
              .select("player_id")
              .whereRef("player_id", "=", "players.id"),
          )
          .as("deletion_pending"),
      )
      .where("email", "=", email),
  updateProfile: (id: string, displayName: string) =>
    queries
      .updateTable("players")
      .set({ display_name: displayName })
      .where("id", "=", id)
      .returningAll(),
  avatarFor: (viewerId: string, id: string) => sql<{
    avatar_key: string | null;
  }>`
    SELECT target.avatar_key
    FROM active_players AS target
    JOIN active_players AS viewer ON viewer.id = ${viewerId} AND viewer.approval_status = 'approved'
    WHERE target.id = ${id} AND target.approval_status = 'approved'
      AND (target.id = viewer.id OR EXISTS (
        SELECT 1 FROM player_friendships AS f
        WHERE f.first_player_id = least(viewer.id, target.id)
          AND f.second_player_id = greatest(viewer.id, target.id)
          AND f.accepted_at IS NOT NULL
      ))
  `,
  swapAvatar: (id: string, previous: string | null, next: string | null) =>
    queries
      .updateTable("players")
      .set({ avatar_key: next })
      .where("id", "=", id)
      .where("avatar_key", "is not distinct from", previous)
      .returningAll(),
  queueAvatar: (id: string, key: string, eligibleAt: string) =>
    sql<{ object_key: string }>`
      INSERT INTO avatar_cleanup (object_key, eligible_at)
      SELECT ${key}, ${eligibleAt} FROM active_players WHERE id = ${id}
      RETURNING object_key`,
  removeAvatarFromQueue: (key: string) =>
    queries.deleteFrom("avatar_cleanup").where("object_key", "=", key),
  retiredAvatars: (now: string) =>
    queries
      .selectFrom("avatar_cleanup")
      .select("object_key")
      .where("eligible_at", "<=", now)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("players")
              .select("id")
              .whereRef("avatar_key", "=", "object_key"),
          ),
        ),
      )
      .orderBy("eligible_at")
      .limit(8),
  takeSearchQuota: (viewerId: string) => sql`
    INSERT INTO player_search_quotas AS q (player_id, window_start, searches)
    VALUES (${viewerId}, date_trunc('minute', statement_timestamp()), 1)
    ON CONFLICT (player_id) DO UPDATE
    SET window_start = EXCLUDED.window_start,
        searches = CASE WHEN q.window_start < EXCLUDED.window_start THEN 1 ELSE q.searches + 1 END
    WHERE q.window_start < EXCLUDED.window_start
       OR (q.window_start = EXCLUDED.window_start AND q.searches < 30)
    RETURNING player_id
  `,
  search: (viewerId: string, term: string) => sql<{
    id: string;
    display_name: string;
  }>`
    WITH input AS (
      SELECT normalize(lower(normalize(${term}::text) COLLATE uchiva_player_names)) AS term,
        char_length(${term}::text) > 1 AS allow_substring
    ), eligible AS (
      SELECT id, display_name, normalize(lower(normalize(display_name) COLLATE uchiva_player_names)) AS name
      FROM active_players
      WHERE approval_status = 'approved' AND id <> ${viewerId}
    )
    SELECT id, display_name FROM eligible CROSS JOIN input
    WHERE name = term OR (allow_substring AND strpos(name, term) > 0)
    ORDER BY CASE WHEN name = term THEN 0 WHEN starts_with(name, term) THEN 1 ELSE 2 END,
      name COLLATE uchiva_player_names, id
    LIMIT 20
  `,
};

@Injectable()
export class PlayersDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async find(email: string) {
    const [row] = await this.database.query(
      playerQueries.findPlayer({ email }).compile(),
    );
    return row;
  }

  async updateProfile(id: string, displayName: string) {
    const [row] = await this.database.mutate(
      playerQueries.updateProfile(id, displayName).compile(),
    );
    return row;
  }

  async avatarFor(viewerId: string, id: string) {
    const [row] = await this.database.query(
      playerQueries.avatarFor(viewerId, id).compile(queries),
    );
    return row?.avatar_key;
  }

  async swapAvatar(id: string, previous: string | null, next: string | null) {
    const [row] = await this.database.mutate(
      playerQueries.swapAvatar(id, previous, next).compile(),
    );
    return row;
  }

  async queueAvatar(id: string, key: string, eligibleAt: string) {
    const [queued] = await this.database.mutate(
      playerQueries.queueAvatar(id, key, eligibleAt).compile(queries),
    );
    return queued;
  }

  removeAvatarFromQueue(key: string) {
    return this.database.mutate(
      playerQueries.removeAvatarFromQueue(key).compile(),
    );
  }

  retiredAvatars(now: string) {
    return this.database.query(playerQueries.retiredAvatars(now).compile());
  }

  async takeSearchQuota(viewerId: string) {
    const [row] = await this.database.mutate(
      playerQueries.takeSearchQuota(viewerId).compile(queries),
    );
    return Boolean(row);
  }

  search(viewerId: string, term: string) {
    return this.database.transaction(async (transaction) => {
      await sql`SET LOCAL statement_timeout = '2s'`.execute(transaction);
      return (await playerQueries.search(viewerId, term).execute(transaction))
        .rows;
    });
  }
}
