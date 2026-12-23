import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type PushSubscriptionRow,
  queries,
} from "../../infrastructure/database/schema.ts";

export type PushTarget = Pick<
  PushSubscriptionRow,
  "endpoint" | "p256dh" | "auth"
>;

@Injectable()
export class PushDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  // An endpoint belongs to one browser profile, so the latest signed-in
  // player who registers it owns it.
  async save(playerId: string, target: PushTarget) {
    await this.database.mutate(
      queries
        .insertInto("push_subscriptions")
        .values({
          id: randomUUID(),
          player_id: playerId,
          ...target,
          created_at: new Date().toISOString(),
          last_success_at: null,
        })
        .onConflict((conflict) =>
          conflict.column("endpoint").doUpdateSet({
            player_id: playerId,
            p256dh: target.p256dh,
            auth: target.auth,
          }),
        )
        .compile(),
    );
  }

  async remove(playerId: string, endpoint: string) {
    await this.database.mutate(
      queries
        .deleteFrom("push_subscriptions")
        .where("player_id", "=", playerId)
        .where("endpoint", "=", endpoint)
        .compile(),
    );
  }

  forPlayer(playerId: string) {
    return this.database.query(
      queries
        .selectFrom("push_subscriptions")
        .select(["endpoint", "p256dh", "auth"])
        .where("player_id", "=", playerId)
        .where(({ exists, selectFrom }) =>
          exists(
            selectFrom("active_players")
              .select("id")
              .where("id", "=", playerId)
              .where("approval_status", "=", "approved"),
          ),
        )
        .orderBy("last_success_at", (order) => order.desc().nullsLast())
        .orderBy("created_at", "desc")
        .limit(20)
        .compile(),
    );
  }

  async recordDelivery(delivered: string[], expired: string[]) {
    await this.database.transactionBatch([
      queries
        .updateTable("push_subscriptions")
        .set({ last_success_at: new Date().toISOString() })
        .where("endpoint", "in", delivered.length ? delivered : [""])
        .compile(),
      queries
        .deleteFrom("push_subscriptions")
        .where("endpoint", "in", expired.length ? expired : [""])
        .compile(),
    ]);
  }
}
