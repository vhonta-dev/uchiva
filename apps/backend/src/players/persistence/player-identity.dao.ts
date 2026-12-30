import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { isUUID } from "class-validator";
import { sql, type Transaction } from "kysely";
import { apiError } from "../../api-errors.ts";
import { Database } from "../../infrastructure/database/database.ts";
import {
  type ApprovalStatus,
  type PlayerRow,
  queries,
} from "../../infrastructure/database/schema.ts";
import type { FirebaseIdentity } from "../../infrastructure/firebase/firebase-identity.ts";

export type IdentityPlayer = PlayerRow & {
  firebase_uid: string | null;
  approval_status: ApprovalStatus;
  deletion_pending: boolean;
};

export type ApprovalAccount = Pick<
  IdentityPlayer,
  | "id"
  | "email"
  | "display_name"
  | "approval_status"
  | "firebase_uid"
  | "created_at"
>;

const profile = sql`SELECT p.*, EXISTS (
  SELECT 1 FROM account_deletions WHERE player_id=p.id
) AS deletion_pending FROM players p`;

function requireAvailable(player: IdentityPlayer) {
  if (player.deletion_pending) {
    throw apiError(
      403,
      "ACCOUNT_DELETION_PENDING",
      "This account is pending deletion.",
    );
  }
  return player;
}

async function requireUidAvailable(
  transaction: Transaction<unknown>,
  uid: string,
) {
  const {
    rows: [pending],
  } =
    await sql`SELECT firebase_uid FROM account_deletions WHERE firebase_uid=${uid}
    UNION ALL SELECT firebase_uid FROM firebase_deletion_tombstones WHERE firebase_uid=${uid} AND expires_at>${Date.now()}`.execute(
      transaction,
    );
  if (pending)
    throw apiError(
      403,
      "ACCOUNT_DELETION_PENDING",
      "This account is pending deletion.",
    );
}

function conflictingIdentity() {
  return apiError(
    409,
    "IDENTITY_LINK_REQUIRED",
    "Sign in with the original account or contact Uchiva support to recover access.",
    { messageKey: "identity.conflict" },
  );
}

@Injectable()
export class PlayerIdentityDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async find(uid: string) {
    const [player] = await this.database.query(
      sql<IdentityPlayer>`${profile} WHERE firebase_uid=${uid}`.compile(
        queries,
      ),
    );
    return player;
  }

  resolve(identity: FirebaseIdentity) {
    return this.database.write(async (transaction) => {
      await requireUidAvailable(transaction, identity.uid);
      const {
        rows: [linked],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE firebase_uid=${identity.uid}
      `.execute(transaction);
      if (linked) return requireAvailable(linked);

      const {
        rows: [legacy],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE email=${identity.email}
      `.execute(transaction);
      if (!legacy) return undefined;
      requireAvailable(legacy);
      if (legacy.firebase_uid !== null) throw conflictingIdentity();
      await sql`UPDATE players SET firebase_uid=${identity.uid}
        WHERE id=${legacy.id} AND firebase_uid IS NULL`.execute(transaction);
      return { ...legacy, firebase_uid: identity.uid };
    });
  }

  // Deletion can proceed for an unapproved or profile-less Firebase account.
  // Only an already-linked UID or a verified, unclaimed active legacy email
  // identifies a saved profile; a conflicting or pending legacy profile is fenced.
  resolveDeletion(identity: FirebaseIdentity) {
    return this.database.write(async (transaction) => {
      const {
        rows: [linked],
      } =
        await sql<IdentityPlayer>`${profile} WHERE firebase_uid=${identity.uid}`.execute(
          transaction,
        );
      if (linked) return linked;
      const {
        rows: [pending],
      } =
        await sql`SELECT firebase_uid FROM account_deletions WHERE firebase_uid=${identity.uid}
        UNION ALL SELECT firebase_uid FROM firebase_deletion_tombstones WHERE firebase_uid=${identity.uid} AND expires_at>${Date.now()}`.execute(
          transaction,
        );
      if (pending) return undefined;
      const {
        rows: [legacy],
      } =
        await sql<IdentityPlayer>`${profile} WHERE email=${identity.email} AND firebase_uid IS NULL`.execute(
          transaction,
        );
      if (!legacy || legacy.deletion_pending) return undefined;
      await sql`UPDATE players SET firebase_uid=${identity.uid} WHERE id=${legacy.id}`.execute(
        transaction,
      );
      return { ...legacy, firebase_uid: identity.uid };
    });
  }

  requestProfile(
    identity: Pick<FirebaseIdentity, "uid" | "email">,
    displayName: string,
    digest: string,
    now: number,
  ) {
    return this.database.write(async (transaction) => {
      await requireUidAvailable(transaction, identity.uid);
      const {
        rows: [grant],
      } = await sql<{ digest: string }>`
        SELECT digest FROM application_registration_grants
        WHERE digest=${digest} AND firebase_uid=${identity.uid} AND email=${identity.email}
          AND expires_at>${now}
      `.execute(transaction);
      if (!grant) return undefined;
      const {
        rows: [existing],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE firebase_uid=${identity.uid}
      `.execute(transaction);
      if (existing) return requireAvailable(existing);
      const {
        rows: [conflict],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE email=${identity.email}
      `.execute(transaction);
      if (conflict) throw conflictingIdentity();
      const {
        rows: [player],
      } = await sql<IdentityPlayer>`
        INSERT INTO players(id,email,display_name,created_at,firebase_uid,approval_status)
        VALUES(${randomUUID()},${identity.email},${displayName},${new Date().toISOString()},${identity.uid},'approved')
        RETURNING *, false AS deletion_pending
      `.execute(transaction);
      return player;
    });
  }

  listApprovals() {
    return this.database.query(
      sql<ApprovalAccount>`
      SELECT id,email,display_name,approval_status,firebase_uid,created_at
      FROM active_players
      ORDER BY
        CASE approval_status
          WHEN 'pending' THEN 0
          WHEN 'approved' THEN 1
          WHEN 'rejected' THEN 2
          WHEN 'suspended' THEN 3
          ELSE 4
        END,
        created_at DESC,
        id
    `.compile(queries),
    );
  }

  decide(
    owner: { playerId: string; firebaseUid: string },
    playerId: string,
    status: Exclude<ApprovalStatus, "pending">,
  ) {
    return this.database.write(async (transaction) => {
      const {
        rows: [actor],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE id=${owner.playerId} AND firebase_uid=${owner.firebaseUid} AND approval_status='approved'
      `.execute(transaction);
      if (!actor || actor.deletion_pending)
        throw apiError(403, "ADMIN_REQUIRED", "Owner approval is required.");
      if (!isUUID(playerId, "4")) {
        throw apiError(404, "ACCOUNT_NOT_FOUND", "This account was not found.");
      }
      const {
        rows: [target],
      } = await sql<IdentityPlayer>`${profile} WHERE id=${playerId}`.execute(
        transaction,
      );
      if (!target)
        throw apiError(404, "ACCOUNT_NOT_FOUND", "This account was not found.");
      requireAvailable(target);
      if (target.approval_status === status) return target;
      if (
        (status === "rejected" && target.approval_status !== "pending") ||
        (status === "suspended" && target.approval_status !== "approved")
      ) {
        throw apiError(
          409,
          "APPROVAL_CHANGED",
          "Refresh the approval request and try again.",
        );
      }
      const {
        rows: [changed],
      } = await sql<IdentityPlayer>`
        UPDATE players SET approval_status=${status} WHERE id=${playerId}
        RETURNING *, false AS deletion_pending
      `.execute(transaction);
      if (!changed) throw new Error("Approval update was not saved");
      await sql`
        INSERT INTO player_approval_decisions(id,player_id,actor_id,previous_status,status,decided_at)
        VALUES(${randomUUID()},${playerId},${owner.playerId},${target.approval_status},${status},${new Date().toISOString()})
      `.execute(transaction);
      if (status !== "approved") {
        await sql`UPDATE application_sessions SET revoked_at=greatest(issued_at,${Math.floor(Date.now() / 1000)})
          WHERE player_id=${playerId} AND revoked_at IS NULL`.execute(
          transaction,
        );
        await sql`DELETE FROM watch_readiness WHERE session_id IN (SELECT id FROM application_sessions WHERE player_id=${playerId})`.execute(
          transaction,
        );
        await sql`DELETE FROM application_session_recoveries WHERE session_id IN (SELECT id FROM application_sessions WHERE player_id=${playerId})`.execute(
          transaction,
        );
        await sql`DELETE FROM application_registration_grants WHERE firebase_uid=${target.firebase_uid} OR email=${target.email}`.execute(
          transaction,
        );
      }
      return changed;
    });
  }

  // The owner verifies control of the legacy profile through the documented
  // support process before calling this operation with the verified new UID.
  linkRecoveredProfile(
    owner: { playerId: string; firebaseUid: string },
    playerId: string,
    uid: string,
  ) {
    return this.database.write(async (transaction) => {
      const {
        rows: [actor],
      } = await sql<IdentityPlayer>`
        ${profile} WHERE id=${owner.playerId} AND firebase_uid=${owner.firebaseUid} AND approval_status='approved'
      `.execute(transaction);
      if (!actor || actor.deletion_pending)
        throw apiError(403, "ADMIN_REQUIRED", "Owner approval is required.");
      if (!isUUID(playerId, "4")) {
        throw apiError(404, "ACCOUNT_NOT_FOUND", "This account was not found.");
      }
      const {
        rows: [target],
      } = await sql<IdentityPlayer>`${profile} WHERE id=${playerId}`.execute(
        transaction,
      );
      if (!target)
        throw apiError(404, "ACCOUNT_NOT_FOUND", "This account was not found.");
      requireAvailable(target);
      await requireUidAvailable(transaction, uid);
      if (target.firebase_uid === uid) return target;
      const {
        rows: [occupied],
      } =
        await sql<IdentityPlayer>`${profile} WHERE firebase_uid=${uid}`.execute(
          transaction,
        );
      if (target.firebase_uid !== null || occupied) throw conflictingIdentity();
      const {
        rows: [linked],
      } = await sql<IdentityPlayer>`
        UPDATE players SET firebase_uid=${uid} WHERE id=${playerId}
        RETURNING *, false AS deletion_pending
      `.execute(transaction);
      if (!linked) throw new Error("Recovery link was not saved");
      await sql`INSERT INTO player_identity_recoveries(id,player_id,actor_id,linked_at)
        VALUES(${randomUUID()},${playerId},${owner.playerId},${new Date().toISOString()})`.execute(
        transaction,
      );
      return linked;
    });
  }
}
