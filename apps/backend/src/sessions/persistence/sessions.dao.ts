import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type ApprovalStatus,
  queries,
} from "../../infrastructure/database/schema.ts";

type Session = {
  id: string;
  playerId: string;
  issuedAt: number;
  expiresAt: number;
};

type NewSession = Session & { refreshDigest: string };
type RotationRecovery = {
  operationId: string;
  encryptedSuccessor: string;
  expiresAt: number;
};

const sessionFields = sql`
  id, player_id AS "playerId", issued_at AS "issuedAt", expires_at AS "expiresAt"`;

const activeSession = (id: string, now: number) => sql`
  id = ${id} AND issued_at <= ${now} AND expires_at > ${now} AND revoked_at IS NULL
  AND EXISTS (SELECT 1 FROM active_players WHERE id=application_sessions.player_id AND approval_status='approved'
    AND firebase_uid=application_sessions.firebase_uid)`;

@Injectable()
export class SessionsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async create(session: NewSession) {
    const [saved] = await this.database.mutate(
      sql<{ id: string }>`
        INSERT INTO application_sessions (id, player_id, refresh_digest, issued_at, expires_at, firebase_uid)
        SELECT ${session.id}, id, ${session.refreshDigest}, ${session.issuedAt}, ${session.expiresAt}, firebase_uid
        FROM active_players WHERE id = ${session.playerId} AND approval_status='approved' AND firebase_uid IS NOT NULL
        RETURNING id
      `.compile(queries),
    );
    return saved;
  }

  async createRegistrationGrant(
    digest: string,
    email: string,
    now: number,
    expiresAt: number,
    firebaseUid: string,
  ) {
    const [, [saved]] = await this.database.writeBatch([
      sql`DELETE FROM application_registration_grants WHERE expires_at <= ${now}`.compile(
        queries,
      ),
      sql<{ digest: string }>`
        INSERT INTO application_registration_grants (digest, email, expires_at, firebase_uid)
        SELECT ${digest}, ${email}, ${expiresAt}, ${firebaseUid}
        WHERE NOT EXISTS (
          SELECT 1 FROM players JOIN account_deletions ON player_id = players.id
          WHERE players.email = ${email} OR players.firebase_uid = ${firebaseUid}
        ) AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE firebase_uid=${firebaseUid})
          AND NOT EXISTS (SELECT 1 FROM firebase_deletion_tombstones WHERE firebase_uid=${firebaseUid} AND expires_at>${now * 1000})
        RETURNING digest
      `.compile(queries),
    ]);
    return saved;
  }

  async findRegistrationIdentity(digest: string, now: number) {
    const [grant] = await this.database.query(
      sql<{ uid: string; email: string; expiresAt: number }>`
        SELECT firebase_uid AS uid, email, expires_at AS "expiresAt"
        FROM application_registration_grants
        WHERE digest=${digest} AND expires_at>${now} AND firebase_uid IS NOT NULL
      `.compile(queries),
    );
    return grant;
  }

  async completeRegistration(digest: string, session: NewSession) {
    return this.database.write(async (transaction) => {
      const {
        rows: [created],
      } = await sql<{ id: string }>`
        INSERT INTO application_sessions (id, player_id, refresh_digest, issued_at, expires_at, firebase_uid)
        SELECT ${session.id}, player.id, ${session.refreshDigest}, ${session.issuedAt}, ${session.expiresAt}, player.firebase_uid
        FROM application_registration_grants AS registration
        JOIN active_players AS player ON player.firebase_uid=registration.firebase_uid
        WHERE registration.digest = ${digest} AND registration.expires_at > ${session.issuedAt}
          AND player.id = ${session.playerId} AND player.approval_status='approved'
        RETURNING id
      `.execute(transaction);
      if (created) {
        await sql`DELETE FROM application_registration_grants WHERE digest = ${digest}`.execute(
          transaction,
        );
      }
      return created;
    });
  }

  async findActive(id: string, now: number) {
    const [session] = await this.database.query(
      sql<Session>`
        SELECT ${sessionFields} FROM application_sessions WHERE ${activeSession(id, now)}
      `.compile(queries),
    );
    return session;
  }

  async findActiveIdentity(id: string, now: number) {
    const [session] = await this.database.query(
      sql<
        Session & {
          email: string;
          firebaseUid: string | null;
          displayName: string;
          createdAt: string;
          avatarKey: string | null;
          approvalStatus: ApprovalStatus;
        }
      >`
        SELECT s.id, s.player_id AS "playerId", s.issued_at AS "issuedAt", s.expires_at AS "expiresAt",
          p.email, p.firebase_uid AS "firebaseUid", p.display_name AS "displayName",
          p.created_at AS "createdAt", p.avatar_key AS "avatarKey", p.approval_status AS "approvalStatus"
        FROM application_sessions AS s
        JOIN active_players AS p
          ON p.id = s.player_id AND p.approval_status = 'approved' AND p.firebase_uid = s.firebase_uid
        WHERE s.id = ${id} AND s.issued_at <= ${now} AND s.expires_at > ${now} AND s.revoked_at IS NULL
      `.compile(queries),
    );
    return session;
  }

  async rotate(
    id: string,
    currentDigest: string,
    nextDigest: string,
    now: number,
    recovery?: RotationRecovery,
  ) {
    const update = sql<Session>`
        UPDATE application_sessions SET refresh_digest = ${nextDigest}
        WHERE ${activeSession(id, now)} AND refresh_digest = ${currentDigest}
          AND refresh_digest <> ${nextDigest}
          AND NOT EXISTS (
            SELECT 1 FROM application_session_consumed_tokens
            WHERE session_id = ${id} AND refresh_digest = ${nextDigest}
          )
        RETURNING ${sessionFields}
      `.compile(queries);
    if (!recovery) {
      const [session] = await this.database.mutate(update);
      return session;
    }
    return this.database.transaction(async (transaction) => {
      const {
        rows: [session],
      } = await transaction.executeQuery(update);
      if (session) {
        await sql`
        INSERT INTO application_session_recoveries (
          session_id, operation_id, previous_digest, successor_digest, encrypted_successor, expires_at
        )
        VALUES (${id}, ${recovery.operationId}, ${currentDigest}, ${nextDigest},
          ${recovery.encryptedSuccessor}, ${recovery.expiresAt})
        ON CONFLICT (session_id) DO UPDATE SET operation_id = excluded.operation_id,
          previous_digest = excluded.previous_digest, successor_digest = excluded.successor_digest,
          encrypted_successor = excluded.encrypted_successor, expires_at = excluded.expires_at
        `.execute(transaction);
      }
      await sql`DELETE FROM application_session_recoveries WHERE expires_at <= ${now}`.execute(
        transaction,
      );
      return session;
    });
  }

  async findRefreshState(id: string, digest: string, now: number) {
    const [session] = await this.database.query(
      sql<
        Session & {
          isCurrent: boolean;
          wasConsumed: boolean;
          operationId: string | null;
          isPrevious: boolean | null;
          encryptedSuccessor: string | null;
          recoveryExpiresAt: number | null;
        }
      >`
        SELECT ${sessionFields}, refresh_digest = ${digest} AS "isCurrent",
          EXISTS (SELECT 1 FROM application_session_consumed_tokens
            WHERE session_id = ${id} AND refresh_digest = ${digest}) AS "wasConsumed",
          operation_id AS "operationId", previous_digest = ${digest} AS "isPrevious",
          encrypted_successor AS "encryptedSuccessor", recovery_expires_at AS "recoveryExpiresAt"
        FROM application_sessions
        LEFT JOIN (
          SELECT session_id, successor_digest, operation_id, previous_digest, encrypted_successor,
            expires_at AS recovery_expires_at FROM application_session_recoveries
        ) AS recovery ON recovery.session_id = id AND successor_digest = refresh_digest
        WHERE ${activeSession(id, now)}
      `.compile(queries),
    );
    return session;
  }

  async revoke(id: string, now: number) {
    await this.database.mutate(
      sql`
        UPDATE application_sessions SET revoked_at = ${now}
        WHERE ${activeSession(id, now)}
      `.compile(queries),
    );
  }
}
