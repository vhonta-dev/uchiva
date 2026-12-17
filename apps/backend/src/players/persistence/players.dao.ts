import { Inject, Injectable } from "@nestjs/common";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";

const playerQueries = {
  findPlayer: ({ email }: { email: string }) =>
    queries.selectFrom("players").selectAll().where("email", "=", email),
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
    queries.selectFrom("players").select("avatar_key").where("id", "=", id),
  swapAvatar: (id: string, previous: string | null, next: string | null) =>
    queries
      .updateTable("players")
      .set({ avatar_key: next })
      .where("id", "=", id)
      .where("avatar_key", "is", previous)
      .returningAll(),
  queueAvatar: (key: string, eligibleAt: string) =>
    queries
      .insertInto("avatar_cleanup")
      .values({ object_key: key, eligible_at: eligibleAt }),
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
      .selectFrom("players")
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

  queueAvatar(key: string, eligibleAt: string) {
    return this.database.query(
      playerQueries.queueAvatar(key, eligibleAt).compile(),
    );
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
