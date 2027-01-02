import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { enqueueOpponentsForDeletedPlayer } from "../../achievements/persistence/achievements.dao.ts";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";
import { reconcileDeletionReceipt } from "../reconcile-receipts.ts";

export type Handoff = { competitionId: string; playerId: string };
export type Revision = { id: string; revision: number };
export type DeletionReceipt = {
  jobId: string;
  playerId: string | null;
  firebaseUid: string | null;
  acceptedAt: number;
  handoffs: string;
  receiptPlayerId?: string | null;
};
export type Job = DeletionReceipt & { leaseId: string; failures: number };
type ProfileJob = Job & { playerId: string };
const receiptFields = sql`job_id AS "jobId", player_id AS "playerId", firebase_uid AS "firebaseUid", accepted_at AS "acceptedAt", handoffs, receipt_player_id AS "receiptPlayerId"`;

const owned = (playerId: string) => sql`organizer_id = ${playerId}`;
const lease = ({ leaseId, playerId }: ProfileJob) => sql`EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id = ${playerId} AND lease_id = ${leaseId}
)`;
const advance = (competitionId: string, job: ProfileJob) => sql<Revision>`
  UPDATE competitions SET revision = revision + 1
  WHERE id = ${competitionId} AND ${lease(job)}
  RETURNING id, revision`;

@Injectable()
export class AccountDeletionDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async options(playerId: string | null, uid: string) {
    const [[player], choices, [pending]] = await this.database.batch([
      sql<{ id: string; displayName: string; pending: boolean }>`
        SELECT p.id, p.display_name AS "displayName",
          EXISTS (SELECT 1 FROM account_deletions WHERE player_id = p.id) AS pending
        FROM players AS p WHERE p.id = ${playerId}
      `.compile(queries),
      sql<{
        id: string;
        name: string;
        playerId: string | null;
        displayName: string | null;
      }>`
        SELECT c.id, c.name, successor.id AS "playerId", successor.display_name AS "displayName"
        FROM competitions AS c
        JOIN active_players AS owner ON owner.id = c.organizer_id
        LEFT JOIN (
          SELECT r.competition_id, p.id, p.display_name
          FROM competition_roster AS r JOIN active_players AS p ON p.id = r.player_id
        ) AS successor ON successor.competition_id = c.id AND successor.id <> owner.id
        WHERE owner.id = ${playerId} AND c.ended_at IS NULL
        ORDER BY c.name, c.id, successor.display_name, successor.id
      `.compile(queries),
      sql<{
        jobId: string;
      }>`SELECT job_id AS "jobId" FROM account_deletions WHERE firebase_uid=${uid}`.compile(
        queries,
      ),
    ]);
    return {
      player,
      choices,
      pending: Boolean(pending) || Boolean(player?.pending),
    };
  }

  accept(
    uid: string | null,
    playerId: string | null,
    handoffs: readonly Handoff[],
    now: number,
    owner?: { playerId: string; uid: string },
  ) {
    return this.database.write(async (transaction) => {
      if (uid) {
        const {
          rows: [completed],
        } =
          await sql`SELECT firebase_uid FROM firebase_deletion_tombstones WHERE firebase_uid=${uid} AND expires_at>${now}`.execute(
            transaction,
          );
        if (completed) return undefined;
      }
      if (owner) {
        const {
          rows: [actor],
        } =
          await sql`SELECT id FROM active_players WHERE id=${owner.playerId} AND firebase_uid=${owner.uid} AND approval_status='approved'`.execute(
            transaction,
          );
        if (!actor) return undefined;
      }
      if (playerId) {
        const {
          rows: [player],
        } = await sql<{
          firebase_uid: string | null;
          email: string;
        }>`SELECT firebase_uid,email FROM players WHERE id=${playerId}`.execute(
          transaction,
        );
        if (!player || (!owner && player.firebase_uid !== uid))
          return undefined;
        uid = player.firebase_uid;
        await sql`INSERT INTO account_deletions (player_id, firebase_uid, handoffs, available_at, accepted_at)
          VALUES(${playerId},${uid},${JSON.stringify(handoffs)},${now},${now}) ON CONFLICT(player_id) DO NOTHING`.execute(
          transaction,
        );
        await sql`UPDATE application_sessions SET revoked_at=greatest(issued_at,${Math.floor(now / 1000)}) WHERE player_id=${playerId} AND revoked_at IS NULL`.execute(
          transaction,
        );
        await sql`DELETE FROM application_registration_grants WHERE email=${player.email} OR firebase_uid=${uid}`.execute(
          transaction,
        );
        await sql`DELETE FROM watch_readiness WHERE session_id IN (SELECT id FROM application_sessions WHERE player_id=${playerId})`.execute(
          transaction,
        );
        await enqueueOpponentsForDeletedPlayer(transaction, playerId, {
          availableAt: now,
        });
      } else {
        if (!uid || owner) return undefined;
        const {
          rows: [linked],
        } = await sql`SELECT id FROM players WHERE firebase_uid=${uid}`.execute(
          transaction,
        );
        if (linked) return undefined;
        await sql`INSERT INTO account_deletions (firebase_uid, handoffs, available_at, accepted_at)
          VALUES(${uid},'[]',${now},${now}) ON CONFLICT(firebase_uid) DO NOTHING`.execute(
          transaction,
        );
        await sql`DELETE FROM application_registration_grants WHERE firebase_uid=${uid}`.execute(
          transaction,
        );
      }
      const {
        rows: [accepted],
      } =
        await sql<DeletionReceipt>`SELECT ${receiptFields} FROM account_deletions WHERE player_id=${playerId} OR firebase_uid=${uid}`.execute(
          transaction,
        );
      return accepted;
    });
  }

  reconcile(receipt: DeletionReceipt) {
    return this.database.write((transaction) =>
      reconcileDeletionReceipt(transaction, receipt),
    );
  }

  async pruneTombstones(now: number) {
    const rows = await this.database.mutate(
      sql<{
        firebase_uid: string;
      }>`DELETE FROM firebase_deletion_tombstones WHERE firebase_uid IN (
      SELECT firebase_uid FROM firebase_deletion_tombstones WHERE expires_at<=${now} LIMIT 128
    ) RETURNING firebase_uid`.compile(queries),
    );
    return rows.length;
  }

  async claim(now: number) {
    const [job] = await this.database.mutate(
      sql<Job>`
      UPDATE account_deletions SET lease_id = ${randomUUID()}, lease_until = ${now + 45_000}
      WHERE job_id = (
        SELECT job_id FROM account_deletions
        WHERE available_at <= ${now} AND (lease_until IS NULL OR lease_until <= ${now})
        ORDER BY available_at, job_id LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING ${receiptFields}, lease_id AS "leaseId", failures
    `.compile(queries),
    );
    return job;
  }

  async renewLease(job: Job, now: number) {
    const [renewed] = await this.database.mutate(
      sql<{ job_id: string }>`
      UPDATE account_deletions SET lease_until = ${now + 45_000}
      WHERE job_id = ${job.jobId} AND lease_id = ${job.leaseId}
      RETURNING job_id
    `.compile(queries),
    );
    return Boolean(renewed);
  }

  async release(job: Job, now: number, failed: boolean) {
    const delay = failed
      ? Math.min(60_000 * 2 ** Math.min(job.failures, 6), 3_600_000)
      : 0;
    await this.database.mutate(
      sql`
      UPDATE account_deletions SET lease_id = NULL, lease_until = NULL,
        available_at = ${now + delay}, failures = ${failed ? job.failures + 1 : 0}
      WHERE job_id = ${job.jobId} AND lease_id = ${job.leaseId}
    `.compile(queries),
    );
  }

  async resolveOneCompetition(job: ProfileJob, endedAt: string) {
    const [competition] = await this.database.query(
      sql<{ id: string }>`
      SELECT id FROM competitions WHERE ${owned(job.playerId)} AND ${lease(job)}
      ORDER BY id LIMIT 1
    `.compile(queries),
    );
    if (!competition) return;
    const id = competition.id;
    const actionId = randomUUID();
    return this.database.writeCompetition(id, async (transaction) => {
      const {
        rows: [revision],
      } = await sql<Revision>`
        WITH handoff AS (
          SELECT p.id FROM account_deletions AS d CROSS JOIN LATERAL jsonb_array_elements(d.handoffs::jsonb) AS h(value)
          JOIN active_players AS p ON p.id::text = h.value ->> 'playerId'
          JOIN competition_roster AS r ON r.player_id = p.id AND r.competition_id = ${id}
          WHERE d.player_id = ${job.playerId} AND h.value ->> 'competitionId' = ${id}::text
          LIMIT 1
        )
        UPDATE competitions SET
          organizer_id = CASE WHEN ended_at IS NULL THEN (SELECT id FROM handoff) END,
          ended_at = CASE WHEN EXISTS (SELECT 1 FROM handoff) THEN ended_at ELSE coalesce(ended_at, ${endedAt}) END,
          name = 'Competition ' || substr(created_at, 1, 10),
          revision = CASE WHEN ended_at IS NULL AND NOT EXISTS (SELECT 1 FROM handoff) THEN revision ELSE revision + 1 END
        WHERE id = ${id} AND ${owned(job.playerId)} AND ${lease(job)}
        RETURNING id, revision
      `.execute(transaction);
      if (!revision) return;
      await sql`
        INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
        SELECT g.id, ${actionId}, 'end_competition', NULL, json_build_object('competitionId', ${id}::text)::text
        FROM available_competition_games AS g JOIN competitions AS c ON c.id = g.competition_id
        WHERE c.id = ${id} AND c.organizer_id IS NULL AND g.status = 'in_progress'
      `.execute(transaction);
      await sql`
        UPDATE competition_games SET status = 'abandoned', ended_at = ${endedAt}
        WHERE competition_id = ${id} AND EXISTS (
          SELECT 1 FROM game_commands WHERE game_id = competition_games.id AND command_id = ${actionId}
        )
      `.execute(transaction);
      await sql`
        INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
        SELECT g.id, (
          SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
        ), replace(gen_random_uuid()::text, '-', ''), ${actionId}, ${endedAt}, 'abandoned',
          json_build_object('status', g.status, 'winnerId', NULL::text, 'endedAt', g.ended_at,
            'reason', 'competition_ended', 'firstScore', g.first_score, 'secondScore', g.second_score,
            'competitionId', g.competition_id)::text
        FROM competition_games AS g
        WHERE EXISTS (
          SELECT 1 FROM game_commands WHERE game_id = g.id AND command_id = ${actionId}
        )
      `.execute(transaction);
      const {
        rows: [saved],
      } =
        await sql<Revision>`SELECT id, revision FROM competitions WHERE id = ${id}`.execute(
          transaction,
        );
      return saved;
    });
  }

  async removeOneGame(job: ProfileJob) {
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
        ) LIMIT 1
      ))
    `.compile(queries),
    );
    if (!game) return;

    const { id } = game;
    const { events, commands } = await this.database.writeCompetition(
      game.competition_id,
      async (transaction) => {
        await sql`UPDATE account_deletions SET game_id = ${id}
          WHERE player_id = ${playerId} AND lease_id = ${job.leaseId}`.execute(
          transaction,
        );
        const { rows: deletedEvents } = await sql`
          DELETE FROM game_events WHERE game_id = ${id} AND sequence IN (
            SELECT sequence FROM game_events WHERE game_id = ${id} LIMIT 128
          ) AND ${lease(job)} RETURNING 1
        `.execute(transaction);
        const { rows: deletedCommands } = await sql`
          DELETE FROM game_commands WHERE game_id = ${id} AND command_id IN (
            SELECT c.command_id FROM game_commands AS c WHERE c.game_id = ${id}
              AND NOT EXISTS (SELECT 1 FROM game_commands WHERE game_id = c.game_id AND target_command_id = c.command_id)
              AND NOT EXISTS (SELECT 1 FROM game_events WHERE game_id = c.game_id AND command_id = c.command_id)
            LIMIT 128
          ) AND ${lease(job)} RETURNING 1
        `.execute(transaction);
        return { events: deletedEvents, commands: deletedCommands };
      },
    );
    if (events.length || commands.length) return "continue" as const;

    return this.database.writeCompetition(
      game.competition_id,
      async (transaction) => {
        await sql`
          UPDATE game_commands SET request_json = (request_json::jsonb - 'rematchId')::text
          WHERE game_id = ${game.rematch_of_id} AND request_json::jsonb ->> 'rematchId' = ${id}
            AND ${lease(job)}
        `.execute(transaction);
        await sql`
          UPDATE game_events SET payload_json = (payload_json::jsonb - 'rematchId')::text
          WHERE game_id = ${game.rematch_of_id} AND payload_json::jsonb ->> 'rematchId' = ${id}
            AND ${lease(job)}
        `.execute(transaction);
        await sql`
          UPDATE game_commands SET request_json = (request_json::jsonb - 'rematchOfId')::text
          WHERE game_id IN (SELECT id FROM competition_games WHERE rematch_of_id = ${id})
            AND request_json::jsonb ->> 'rematchOfId' = ${id} AND ${lease(job)}
        `.execute(transaction);
        await sql`
          UPDATE game_events SET payload_json = (payload_json::jsonb - 'rematchOfId')::text
          WHERE game_id IN (SELECT id FROM competition_games WHERE rematch_of_id = ${id})
            AND payload_json::jsonb ->> 'rematchOfId' = ${id} AND ${lease(job)}
        `.execute(transaction);
        await sql`
          UPDATE competition_games SET rematch_of_id = NULL, created_revision = NULL
          WHERE rematch_of_id = ${id} AND ${lease(job)}
        `.execute(transaction);
        await sql`DELETE FROM competition_games WHERE id = ${id} AND ${lease(job)}`.execute(
          transaction,
        );
        await sql`UPDATE account_deletions SET game_id = NULL WHERE player_id = ${playerId}
          AND lease_id = ${job.leaseId}`.execute(transaction);
        const {
          rows: [revision],
        } = await advance(game.competition_id, job).execute(transaction);
        return revision;
      },
    );
  }

  async removeOneRosterEntry(job: ProfileJob) {
    const [row] = await this.database.query(
      sql<{ competition_id: string }>`
      SELECT competition_id FROM competition_roster
      WHERE player_id = ${job.playerId} AND ${lease(job)}
      ORDER BY competition_id LIMIT 1
    `.compile(queries),
    );
    if (!row) return;
    return this.database.writeCompetition(
      row.competition_id,
      async (transaction) => {
        await sql`
          DELETE FROM competition_roster
          WHERE player_id = ${job.playerId} AND competition_id = ${row.competition_id} AND ${lease(job)}
        `.execute(transaction);
        const {
          rows: [revision],
        } = await sql<Revision>`
          UPDATE competitions SET revision = revision + 1,
            name = CASE WHEN EXISTS (
              SELECT 1 FROM players WHERE id = ${job.playerId} AND (
                strpos(lower(competitions.name), email) > 0 OR strpos(lower(competitions.name), lower(display_name)) > 0
              )
            ) THEN 'Competition ' || substr(created_at, 1, 10) ELSE name END
          WHERE id = ${row.competition_id} AND ${lease(job)} RETURNING id, revision
        `.execute(transaction);
        return revision;
      },
    );
  }

  async removeRelationships(job: ProfileJob) {
    const { playerId } = job;
    const groups = await this.database.transactionBatch([
      sql`DELETE FROM player_friendships WHERE (first_player_id, second_player_id) IN (
        SELECT first_player_id, second_player_id FROM player_friendships WHERE first_player_id = ${playerId} OR second_player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM application_sessions WHERE id IN (
        SELECT id FROM application_sessions WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM game_invitations WHERE id IN (
        SELECT id FROM game_invitations WHERE recipient_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM push_subscriptions WHERE id IN (
        SELECT id FROM push_subscriptions WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM player_achievement_unlocks WHERE id IN (
        SELECT id FROM player_achievement_unlocks WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM player_achievements WHERE (player_id, sport, achievement_key) IN (
        SELECT player_id, sport, achievement_key FROM player_achievements WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
      sql`DELETE FROM achievement_recalculation_jobs WHERE (player_id, sport) IN (
        SELECT player_id, sport FROM achievement_recalculation_jobs WHERE player_id = ${playerId} LIMIT 64
      ) AND ${lease(job)} RETURNING 1`.compile(queries),
    ]);
    return groups.some((rows) => rows.length > 0);
  }

  async complete(job: Job) {
    return this.database.write(async (transaction) => {
      const {
        rows: [claimed],
      } =
        await sql`SELECT job_id FROM account_deletions WHERE job_id=${job.jobId} AND lease_id=${job.leaseId}`.execute(
          transaction,
        );
      if (!claimed) return false;
      if (job.firebaseUid) {
        await sql`INSERT INTO firebase_deletion_tombstones(firebase_uid,expires_at) VALUES(${job.firebaseUid},${Date.now() + 2 * 60 * 60 * 1000}) ON CONFLICT(firebase_uid) DO UPDATE SET expires_at=excluded.expires_at`.execute(
          transaction,
        );
      }
      if (job.playerId) {
        await sql`DELETE FROM avatar_cleanup WHERE object_key LIKE ${`${job.playerId}/%`} ESCAPE '\\'`.execute(
          transaction,
        );
        await sql`DELETE FROM application_registration_grants WHERE email=(SELECT email FROM players WHERE id=${job.playerId}) OR firebase_uid=${job.firebaseUid}`.execute(
          transaction,
        );
        await sql`DELETE FROM players WHERE id=${job.playerId}`.execute(
          transaction,
        );
      }
      await sql`DELETE FROM account_deletions WHERE job_id=${job.jobId}`.execute(
        transaction,
      );
      return true;
    });
  }
}
