import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";

export type Handoff = { competitionId: string; playerId: string };
export type Revision = { id: string; revision: number };
export type Job = { playerId: string; leaseId: string; failures: number };

const owned = (playerId: string) => sql`organizer_id = ${playerId}`;
const lease = ({ leaseId, playerId }: Job) => sql`EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id = ${playerId} AND lease_id = ${leaseId}
)`;
const advance = (competitionId: string, job: Job) => sql<Revision>`
  UPDATE competitions SET revision = revision + 1
  WHERE id = ${competitionId} AND ${lease(job)}
  RETURNING id, revision`;

@Injectable()
export class AccountDeletionDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async options(email: string) {
    const [[player], choices] = await this.database.batch([
      sql<{ id: string; displayName: string; pending: number }>`
        SELECT p.id, p.display_name AS displayName,
          EXISTS (SELECT 1 FROM account_deletions WHERE player_id = p.id) AS pending
        FROM players AS p WHERE p.email = ${email}
      `.compile(queries),
      sql<{
        id: string;
        name: string;
        playerId: string | null;
        displayName: string | null;
      }>`
        SELECT c.id, c.name, successor.id AS playerId, successor.display_name AS displayName
        FROM competitions AS c
        JOIN active_players AS owner ON owner.id = c.organizer_id
        LEFT JOIN (
          SELECT r.competition_id, p.id, p.display_name
          FROM competition_roster AS r JOIN active_players AS p ON p.id = r.player_id
        ) AS successor ON successor.competition_id = c.id AND successor.id <> owner.id
        WHERE owner.email = ${email} AND c.ended_at IS NULL
        ORDER BY c.name, c.id, successor.display_name, successor.id
      `.compile(queries),
    ]);
    return { player, choices };
  }

  async accept(
    email: string,
    playerId: string,
    handoffs: readonly Handoff[],
    now: number,
  ) {
    const [, , , [accepted]] = await this.database.batch([
      sql`
        INSERT INTO account_deletions (player_id, handoffs, available_at)
        SELECT p.id, ${JSON.stringify(handoffs)}, ${now} FROM players AS p
        WHERE p.id = ${playerId} AND p.email = ${email}
        ON CONFLICT (player_id) DO NOTHING
      `.compile(queries),
      sql`
        UPDATE application_sessions SET revoked_at = max(issued_at, ${Math.floor(now / 1000)})
        WHERE player_id = ${playerId} AND revoked_at IS NULL AND EXISTS (
          SELECT 1 FROM players WHERE id = ${playerId} AND email = ${email}
        )
      `.compile(queries),
      sql`
        DELETE FROM application_registration_grants WHERE email = ${email} AND EXISTS (
          SELECT 1 FROM players WHERE id = ${playerId} AND email = ${email}
        )
      `.compile(queries),
      sql<{ player_id: string }>`
        SELECT d.player_id FROM account_deletions AS d JOIN players AS p ON p.id = d.player_id
        WHERE p.id = ${playerId} AND p.email = ${email}
      `.compile(queries),
    ]);
    return Boolean(accepted);
  }

  async claim(now: number) {
    const [job] = await this.database.query(
      sql<Job>`
      UPDATE account_deletions SET lease_id = ${randomUUID()}, lease_until = ${now + 45_000}
      WHERE player_id = (
        SELECT player_id FROM account_deletions
        WHERE available_at <= ${now} AND (lease_until IS NULL OR lease_until <= ${now})
        ORDER BY available_at, player_id LIMIT 1
      )
      RETURNING player_id AS playerId, lease_id AS leaseId, failures
    `.compile(queries),
    );
    return job;
  }

  async release(job: Job, now: number, failed: boolean) {
    const delay = failed
      ? Math.min(60_000 * 2 ** Math.min(job.failures, 6), 3_600_000)
      : 0;
    await this.database.query(
      sql`
      UPDATE account_deletions SET lease_id = NULL, lease_until = NULL,
        available_at = ${now + delay}, failures = ${failed ? job.failures + 1 : 0}
      WHERE player_id = ${job.playerId} AND lease_id = ${job.leaseId}
    `.compile(queries),
    );
  }

  async resolveOneCompetition(job: Job, endedAt: string) {
    const [competition] = await this.database.query(
      sql<{ id: string }>`
      SELECT id FROM competitions WHERE ${owned(job.playerId)} AND ${lease(job)}
      ORDER BY id LIMIT 1
    `.compile(queries),
    );
    if (!competition) return;
    const id = competition.id;
    const actionId = randomUUID();
    const [[revision]] = await this.database.batch([
      sql<Revision>`
        WITH handoff AS (
          SELECT p.id FROM account_deletions AS d, json_each(d.handoffs) AS h
          JOIN active_players AS p ON p.id = json_extract(h.value, '$.playerId')
          JOIN competition_roster AS r ON r.player_id = p.id AND r.competition_id = ${id}
          WHERE d.player_id = ${job.playerId} AND json_extract(h.value, '$.competitionId') = ${id}
          LIMIT 1
        )
        UPDATE competitions SET
          organizer_id = CASE WHEN ended_at IS NULL THEN (SELECT id FROM handoff) END,
          ended_at = CASE WHEN EXISTS (SELECT 1 FROM handoff) THEN ended_at ELSE coalesce(ended_at, ${endedAt}) END,
          name = 'Competition ' || substr(created_at, 1, 10),
          revision = revision + 1
        WHERE id = ${id} AND ${owned(job.playerId)} AND ${lease(job)}
        RETURNING id, revision
      `.compile(queries),
      sql`
        INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
        SELECT g.id, ${actionId}, 'end_competition', NULL, json_object('competitionId', ${id})
        FROM available_competition_games AS g JOIN competitions AS c ON c.id = g.competition_id
        WHERE c.id = ${id} AND c.organizer_id IS NULL AND g.status = 'in_progress' AND changes() = 1
      `.compile(queries),
      sql`
        UPDATE competition_games SET status = 'abandoned', ended_at = ${endedAt}
        WHERE competition_id = ${id} AND EXISTS (
          SELECT 1 FROM game_commands WHERE game_id = competition_games.id AND command_id = ${actionId}
        )
      `.compile(queries),
      sql`
        INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
        SELECT g.id, (
          SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
        ), lower(hex(randomblob(16))), ${actionId}, ${endedAt}, 'abandoned',
          json_object('status', g.status, 'winnerId', NULL, 'endedAt', g.ended_at,
            'reason', 'competition_ended', 'firstScore', g.first_score, 'secondScore', g.second_score,
            'competitionId', g.competition_id)
        FROM competition_games AS g
        WHERE EXISTS (
          SELECT 1 FROM game_commands WHERE game_id = g.id AND command_id = ${actionId}
        )
      `.compile(queries),
    ]);
    return revision;
  }

  async removeOneGame(job: Job) {
    const { playerId } = job;
    const [game] = await this.database.query(
      sql<{ id: string; competition_id: string; rematch_of_id: string | null }>`
      SELECT id, competition_id, rematch_of_id FROM competition_games
      WHERE ${lease(job)} AND id = coalesce((
        SELECT game_id FROM account_deletions WHERE player_id = ${playerId}
          AND EXISTS (SELECT 1 FROM competition_games WHERE id = account_deletions.game_id)
      ), (
        SELECT id FROM (
          SELECT id FROM competition_games WHERE first_player_id = ${playerId}
          UNION ALL SELECT id FROM competition_games WHERE second_player_id = ${playerId}
          UNION ALL SELECT id FROM competition_games WHERE creator_id = ${playerId}
          UNION ALL SELECT game_id FROM game_commands WHERE actor_id = ${playerId}
          UNION ALL SELECT game_id FROM competition_point_actions WHERE player_id = ${playerId}
        ) LIMIT 1
      ))
    `.compile(queries),
    );
    if (!game) return;

    const { id } = game;
    const [, events, commands] = await this.database.batch([
      sql`UPDATE account_deletions SET game_id = ${id}
        WHERE player_id = ${playerId} AND lease_id = ${job.leaseId}`.compile(
        queries,
      ),
      sql`
        DELETE FROM game_events WHERE game_id = ${id} AND sequence IN (
          SELECT sequence FROM game_events WHERE game_id = ${id} LIMIT 128
        ) AND ${lease(job)} RETURNING 1
      `.compile(queries),
      sql`
        DELETE FROM game_commands WHERE game_id = ${id} AND command_id IN (
          SELECT c.command_id FROM game_commands AS c WHERE c.game_id = ${id}
            AND NOT EXISTS (SELECT 1 FROM game_commands WHERE game_id = c.game_id AND target_command_id = c.command_id)
            AND NOT EXISTS (SELECT 1 FROM game_events WHERE game_id = c.game_id AND command_id = c.command_id)
          LIMIT 128
        ) AND ${lease(job)} RETURNING 1
      `.compile(queries),
    ]);
    if (events.length || commands.length) return "continue" as const;

    const [, , , , , , , [revision]] = await this.database.batch([
      sql`
        UPDATE game_commands SET request_json = json_remove(request_json, '$.rematchId')
        WHERE game_id = ${game.rematch_of_id} AND json_extract(request_json, '$.rematchId') = ${id}
          AND ${lease(job)}
      `.compile(queries),
      sql`
        UPDATE game_events SET payload_json = json_remove(payload_json, '$.rematchId')
        WHERE game_id = ${game.rematch_of_id} AND json_extract(payload_json, '$.rematchId') = ${id}
          AND ${lease(job)}
      `.compile(queries),
      sql`
        UPDATE game_commands SET request_json = json_remove(request_json, '$.rematchOfId')
        WHERE game_id IN (SELECT id FROM competition_games WHERE rematch_of_id = ${id})
          AND json_extract(request_json, '$.rematchOfId') = ${id} AND ${lease(job)}
      `.compile(queries),
      sql`
        UPDATE game_events SET payload_json = json_remove(payload_json, '$.rematchOfId')
        WHERE game_id IN (SELECT id FROM competition_games WHERE rematch_of_id = ${id})
          AND json_extract(payload_json, '$.rematchOfId') = ${id} AND ${lease(job)}
      `.compile(queries),
      sql`
        UPDATE competition_games SET rematch_of_id = NULL, created_revision = NULL
        WHERE rematch_of_id = ${id} AND ${lease(job)}
      `.compile(queries),
      // One D1 statement deletes the commands and legacy point actions in
      // dependency order using the game deletion trigger.
      sql`DELETE FROM competition_games WHERE id = ${id} AND ${lease(job)}`.compile(
        queries,
      ),
      sql`UPDATE account_deletions SET game_id = NULL WHERE player_id = ${playerId}
        AND lease_id = ${job.leaseId}`.compile(queries),
      advance(game.competition_id, job).compile(queries),
    ]);
    return revision;
  }

  async removeOneRosterEntry(job: Job) {
    const [row] = await this.database.query(
      sql<{ competition_id: string }>`
      SELECT competition_id FROM competition_roster
      WHERE player_id = ${job.playerId} AND ${lease(job)}
      ORDER BY competition_id LIMIT 1
    `.compile(queries),
    );
    if (!row) return;
    const [, [revision]] = await this.database.batch([
      sql`
        DELETE FROM competition_roster
        WHERE player_id = ${job.playerId} AND competition_id = ${row.competition_id} AND ${lease(job)}
      `.compile(queries),
      sql<Revision>`
        UPDATE competitions SET revision = revision + 1,
          name = CASE WHEN EXISTS (
            SELECT 1 FROM players WHERE id = ${job.playerId} AND (
              instr(lower(competitions.name), email) > 0 OR instr(lower(competitions.name), lower(display_name)) > 0
            )
          ) THEN 'Competition ' || substr(created_at, 1, 10) ELSE name END
        WHERE id = ${row.competition_id} AND ${lease(job)} RETURNING id, revision
      `.compile(queries),
    ]);
    return revision;
  }

  async removeRelationships(job: Job) {
    const { playerId } = job;
    const groups = await this.database.batch([
      sql`DELETE FROM player_friendships WHERE rowid IN (
        SELECT rowid FROM player_friendships WHERE first_player_id = ${playerId} OR second_player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM application_sessions WHERE rowid IN (
        SELECT rowid FROM application_sessions WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM game_invitations WHERE rowid IN (
        SELECT rowid FROM game_invitations WHERE recipient_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM push_subscriptions WHERE rowid IN (
        SELECT rowid FROM push_subscriptions WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
    ]);
    return groups.some((rows) => rows.length > 0);
  }

  async complete(job: Job) {
    const [, , [deleted]] = await this.database.batch([
      sql`DELETE FROM avatar_cleanup
        WHERE object_key >= ${`${job.playerId}/`} AND object_key < ${`${job.playerId}0`}
          AND ${lease(job)}`.compile(queries),
      sql`DELETE FROM application_registration_grants
        WHERE email = (SELECT email FROM players WHERE id = ${job.playerId}) AND ${lease(job)}`.compile(
        queries,
      ),
      sql<{ id: string }>`DELETE FROM players
        WHERE id = ${job.playerId} AND ${lease(job)} RETURNING id`.compile(
        queries,
      ),
    ]);
    return Boolean(deleted);
  }
}
