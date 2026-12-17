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
  registerPlayer: ({
    id,
    email,
    displayName,
    createdAt,
  }: {
    id: string;
    email: string;
    displayName: string;
    createdAt: string;
  }) =>
    queries
      .insertInto("players")
      .values({ id, email, display_name: displayName, created_at: createdAt })
      .onConflict((conflict) => conflict.column("email").doNothing())
      .returningAll(),
  updateProfile: (id: string, displayName: string) =>
    queries
      .updateTable("players")
      .set({ display_name: displayName })
      .where("id", "=", id)
      .returningAll(),
  avatarFor: (id: string) =>
    queries
      .selectFrom("active_players")
      .select("avatar_key")
      .where("id", "=", id),
  swapAvatar: (id: string, previous: string | null, next: string | null) =>
    queries
      .updateTable("players")
      .set({ avatar_key: next })
      .where("id", "=", id)
      .where("avatar_key", "is", previous)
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
  listPlayers: () =>
    queries
      .selectFrom("active_players")
      .select(["id", "display_name", "avatar_key"])
      .orderBy("display_name")
      .orderBy("id"),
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

  async register(input: Parameters<typeof playerQueries.registerPlayer>[0]) {
    const [row] = await this.database.query(
      playerQueries.registerPlayer(input).compile(),
    );
    return row;
  }

  async registerWithGrant(
    input: Parameters<typeof playerQueries.registerPlayer>[0],
    digest: string,
    now: number,
  ) {
    await this.database.query(
      sql`
      INSERT INTO players (id, email, display_name, created_at)
      SELECT ${input.id}, email, ${input.displayName}, ${input.createdAt}
      FROM application_registration_grants
      WHERE digest = ${digest} AND email = ${input.email} AND expires_at > ${now}
      ON CONFLICT (email) DO NOTHING
    `.compile(queries),
    );
  }

  async updateProfile(id: string, displayName: string) {
    const [row] = await this.database.query(
      playerQueries.updateProfile(id, displayName).compile(),
    );
    return row;
  }

  async avatarFor(id: string) {
    const [row] = await this.database.query(
      playerQueries.avatarFor(id).compile(),
    );
    return row?.avatar_key;
  }

  async swapAvatar(id: string, previous: string | null, next: string | null) {
    const [row] = await this.database.query(
      playerQueries.swapAvatar(id, previous, next).compile(),
    );
    return row;
  }

  async queueAvatar(id: string, key: string, eligibleAt: string) {
    const [queued] = await this.database.query(
      playerQueries.queueAvatar(id, key, eligibleAt).compile(queries),
    );
    return queued;
  }

  removeAvatarFromQueue(key: string) {
    return this.database.query(
      playerQueries.removeAvatarFromQueue(key).compile(),
    );
  }

  retiredAvatars(now: string) {
    return this.database.query(playerQueries.retiredAvatars(now).compile());
  }

  list() {
    return this.database.query(playerQueries.listPlayers().compile());
  }
}
