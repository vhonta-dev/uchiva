import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type FriendshipRow,
  queries,
} from "../../infrastructure/database/schema.ts";

type Pair = Pick<FriendshipRow, "first_player_id" | "second_player_id">;
type NamedRelationship = FriendshipRow & {
  player_id: string;
  display_name: string;
};

const eligiblePair = ({ first_player_id, second_player_id }: Pair) => sql`
  (SELECT count(*) FROM active_players
    WHERE id IN (${first_player_id}, ${second_player_id})
      AND approval_status = 'approved') = 2
`;

const namedRelationships = (callerId: string) => sql`
  SELECT f.*, p.id AS player_id, p.display_name
  FROM player_friendships AS f
  JOIN active_players AS p ON p.id = CASE WHEN f.first_player_id = ${callerId}::uuid
    THEN f.second_player_id ELSE f.first_player_id END
  WHERE (f.first_player_id = ${callerId} OR f.second_player_id = ${callerId})
    AND p.approval_status = 'approved'
`;

function findRelationship(pair: Pair, callerId: string) {
  return sql<NamedRelationship>`
    ${namedRelationships(callerId)}
    AND f.first_player_id = ${pair.first_player_id} AND f.second_player_id = ${pair.second_player_id}
  `.compile(queries);
}

@Injectable()
export class FriendshipsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  list(callerId: string) {
    return this.database.query(
      sql<NamedRelationship>`
        ${namedRelationships(callerId)}
        ORDER BY f.first_player_id, f.second_player_id
      `.compile(queries),
    );
  }

  acceptedFriends(callerId: string) {
    return this.database.query(
      sql<{ id: string; display_name: string }>`
        SELECT player_id AS id, display_name
        FROM (${namedRelationships(callerId)}) AS relationship
        WHERE accepted_at IS NOT NULL
        ORDER BY display_name, player_id
      `.compile(queries),
    );
  }

  async send(pair: Pair, callerId: string) {
    const [, [saved]] = await this.database.transactionBatch([
      sql`
        INSERT INTO player_friendships (first_player_id, second_player_id, requester_id)
        SELECT ${pair.first_player_id}::uuid, ${pair.second_player_id}::uuid, ${callerId}::uuid
        WHERE ${eligiblePair(pair)}
        ON CONFLICT (first_player_id, second_player_id) DO NOTHING
      `.compile(queries),
      findRelationship(pair, callerId),
    ]);
    return saved;
  }

  async accept(pair: Pair, callerId: string, otherId: string) {
    const [, [saved]] = await this.database.transactionBatch([
      queries
        .updateTable("player_friendships")
        .set({ accepted_at: new Date().toISOString() })
        .where("first_player_id", "=", pair.first_player_id)
        .where("second_player_id", "=", pair.second_player_id)
        .where("requester_id", "=", otherId)
        .where("accepted_at", "is", null)
        .where(eligiblePair(pair).$castTo<boolean>())
        .compile(),
      findRelationship(pair, callerId),
    ]);
    return saved;
  }
}
