import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";

type GameInvitation = {
  id: string;
  competitionId: string;
  competitionName: string;
  gameId: string;
};

@Injectable()
export class GameInvitationsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  listPending(recipientId: string) {
    return this.database.query(
      sql<GameInvitation>`
      SELECT i.id, g.competition_id AS "competitionId", c.name AS "competitionName",
             g.id AS "gameId"
      FROM game_invitations AS i
      JOIN available_competition_games AS g ON g.id = i.game_id
      JOIN competitions AS c ON c.id = g.competition_id
      WHERE i.recipient_id = ${recipientId} AND i.acknowledged_at IS NULL
        AND g.status = 'in_progress' AND c.ended_at IS NULL
        AND i.invitation_sequence = (SELECT max(newer.invitation_sequence) FROM game_invitations AS newer
          WHERE newer.recipient_id = i.recipient_id)
    `.compile(queries),
    );
  }

  async acknowledge(recipientId: string, id: string) {
    const [invitation] = await this.database.mutate(
      sql<{ id: string }>`
      UPDATE game_invitations
      SET acknowledged_at = COALESCE(acknowledged_at, ${new Date().toISOString()})
      WHERE id = ${id} AND recipient_id = ${recipientId}
        AND game_id IN (SELECT id FROM available_competition_games WHERE id = game_invitations.game_id)
      RETURNING id
    `.compile(queries),
    );
    return invitation;
  }
}
