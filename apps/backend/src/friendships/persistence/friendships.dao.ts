import { Inject, Injectable } from "@nestjs/common";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type FriendshipRow,
  queries,
} from "../../infrastructure/database/schema.ts";

type Pair = Pick<FriendshipRow, "first_player_id" | "second_player_id">;

function findRelationship(pair: Pair) {
  return queries
    .selectFrom("player_friendships")
    .selectAll()
    .where("first_player_id", "=", pair.first_player_id)
    .where("second_player_id", "=", pair.second_player_id)
    .compile();
}

@Injectable()
export class FriendshipsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  list(callerId: string) {
    return this.database.query(
      queries
        .selectFrom("player_friendships")
        .selectAll()
        .where(({ eb, or }) =>
          or([
            eb("first_player_id", "=", callerId),
            eb("second_player_id", "=", callerId),
          ]),
        )
        .where(({ exists, selectFrom }) =>
          exists(
            selectFrom("active_players")
              .select("id")
              .whereRef("id", "=", "first_player_id"),
          ),
        )
        .where(({ exists, selectFrom }) =>
          exists(
            selectFrom("active_players")
              .select("id")
              .whereRef("id", "=", "second_player_id"),
          ),
        )
        .orderBy("first_player_id")
        .orderBy("second_player_id")
        .compile(),
    );
  }

  async hasPlayer(otherId: string) {
    const [target] = await this.database.query(
      queries
        .selectFrom("active_players")
        .select("id")
        .where("id", "=", otherId)
        .where("approval_status", "=", "approved")
        .compile(),
    );
    return Boolean(target);
  }

  async send(pair: Pair, callerId: string) {
    const [, [saved]] = await this.database.transactionBatch([
      queries
        .insertInto("player_friendships")
        .values({ ...pair, requester_id: callerId, accepted_at: null })
        .onConflict((conflict) =>
          conflict.columns(["first_player_id", "second_player_id"]).doNothing(),
        )
        .compile(),
      findRelationship(pair),
    ]);
    return saved;
  }

  async accept(pair: Pair, otherId: string) {
    const [, [saved]] = await this.database.transactionBatch([
      queries
        .updateTable("player_friendships")
        .set({ accepted_at: new Date().toISOString() })
        .where("first_player_id", "=", pair.first_player_id)
        .where("second_player_id", "=", pair.second_player_id)
        .where("requester_id", "=", otherId)
        .where("accepted_at", "is", null)
        .compile(),
      findRelationship(pair),
    ]);
    return saved;
  }
}
