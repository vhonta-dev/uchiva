import { Inject, Injectable } from "@nestjs/common";
import { sql, type Transaction } from "kysely";
import { apiError } from "../../api-errors.ts";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";
import { ownerRequired, type UchivaOwner } from "../../players/uchiva-owner.ts";

type CatalogRow = { key: string; name: string };
type AssignmentRow = {
  tierKey: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
};
type CatalogTable = "capabilities" | "entitlement_tiers";
type Audit = {
  action:
    | "save_capability"
    | "save_tier"
    | "add_capability"
    | "remove_capability"
    | "assign_tier"
    | "revoke_tier";
  tierKey?: string;
  capabilityKey?: string;
  subject?: string;
  expiry?: Date | null;
};

@Injectable()
export class EntitlementsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async grants(playerId: string, key: string) {
    const [row] = await this.database.query(
      sql<{ granted: boolean }>`
      SELECT EXISTS (
        SELECT 1 FROM tier_capabilities AS link
        JOIN capabilities AS capability ON capability.id = link.capability_id
        JOIN entitlement_tiers AS tier ON tier.id = link.tier_id
        WHERE capability.key = ${key}
          AND (tier.key = 'free' OR EXISTS (
            SELECT 1 FROM player_tier_assignments AS assignment
            WHERE assignment.player_id = ${playerId} AND assignment.tier_id = link.tier_id
              AND assignment.revoked_at IS NULL
              AND (assignment.expires_at IS NULL OR assignment.expires_at > statement_timestamp())
          ))
      ) AS granted
    `.compile(queries),
    );
    return row?.granted === true;
  }

  async catalog() {
    const [capabilities, tiers, links] = await this.database.batch([
      sql<CatalogRow>`SELECT key, name FROM capabilities ORDER BY key`.compile(
        queries,
      ),
      sql<CatalogRow>`SELECT key, name FROM entitlement_tiers ORDER BY key`.compile(
        queries,
      ),
      sql<{ tierKey: string; capabilityKey: string }>`
        SELECT tier.key AS "tierKey", capability.key AS "capabilityKey"
        FROM tier_capabilities AS link
        JOIN entitlement_tiers AS tier ON tier.id = link.tier_id
        JOIN capabilities AS capability ON capability.id = link.capability_id
        ORDER BY tier.key, capability.key
      `.compile(queries),
    ]);
    const byTier = Map.groupBy(links, (link) => link.tierKey);
    return {
      capabilities,
      tiers: tiers.map((tier) => ({
        ...tier,
        capabilityKeys:
          byTier.get(tier.key)?.map((link) => link.capabilityKey) ?? [],
      })),
    };
  }

  async assignments(playerId: string) {
    const [players, assignments] = await this.database.batch([
      sql`SELECT 1 FROM active_players WHERE id = ${playerId}`.compile(queries),
      sql<AssignmentRow>`
        SELECT tier.key AS "tierKey", assignment.expires_at AS "expiresAt", assignment.revoked_at AS "revokedAt"
        FROM player_tier_assignments AS assignment
        JOIN entitlement_tiers AS tier ON tier.id = assignment.tier_id
        WHERE assignment.player_id = ${playerId} ORDER BY tier.key
      `.compile(queries),
    ]);
    if (!players.length) throw this.accountNotFound();
    return { assignments };
  }

  saveCapability(owner: UchivaOwner, key: string, name: string) {
    return this.saveCatalog(owner, "capabilities", key, name, {
      action: "save_capability",
      capabilityKey: key,
    });
  }

  saveTier(owner: UchivaOwner, key: string, name: string) {
    return this.saveCatalog(owner, "entitlement_tiers", key, name, {
      action: "save_tier",
      tierKey: key,
    });
  }

  private saveCatalog(
    owner: UchivaOwner,
    table: CatalogTable,
    key: string,
    name: string,
    audit: Audit,
  ) {
    return this.change(owner, audit, (transaction) =>
      sql`
      INSERT INTO ${sql.table(table)} AS record(id, key, name)
      VALUES (COALESCE((SELECT id FROM ${sql.table(table)} WHERE key = ${key}), gen_random_uuid()), ${key}, ${name})
      ON CONFLICT (key) DO UPDATE SET name = excluded.name
      WHERE record.name IS DISTINCT FROM excluded.name
      RETURNING 1
    `.execute(transaction),
    );
  }

  changeLink(
    owner: UchivaOwner,
    tierKey: string,
    capabilityKey: string,
    add: boolean,
  ) {
    return this.change(
      owner,
      {
        action: add ? "add_capability" : "remove_capability",
        tierKey,
        capabilityKey,
      },
      async (transaction) => {
        const tierId = await this.requireRecord(
          transaction,
          "entitlement_tiers",
          tierKey,
        );
        const capabilityId = await this.requireRecord(
          transaction,
          "capabilities",
          capabilityKey,
        );
        if (
          !add &&
          tierKey === "free" &&
          capabilityKey === "analytics.head_to_head"
        ) {
          throw apiError(
            409,
            "FREE_CAPABILITY_REQUIRED",
            "This capability is required by the Free tier.",
          );
        }
        const statement = add
          ? sql`INSERT INTO tier_capabilities(tier_id, capability_id)
                VALUES (${tierId}, ${capabilityId}) ON CONFLICT DO NOTHING RETURNING 1`
          : sql`DELETE FROM tier_capabilities
                WHERE tier_id = ${tierId} AND capability_id = ${capabilityId} RETURNING 1`;
        return statement.execute(transaction);
      },
    );
  }

  assign(
    owner: UchivaOwner,
    subject: string,
    tierKey: string,
    expiry: Date | null,
  ) {
    return this.changeAssignment(
      owner,
      { action: "assign_tier", subject, tierKey, expiry },
      (transaction, tierId) =>
        sql`
      INSERT INTO player_tier_assignments AS assignment(player_id, tier_id, expires_at)
      VALUES (${subject}, ${tierId}, ${expiry})
      ON CONFLICT (player_id, tier_id) DO UPDATE SET expires_at = excluded.expires_at, revoked_at = NULL
      WHERE assignment.revoked_at IS NOT NULL OR assignment.expires_at IS DISTINCT FROM excluded.expires_at
      RETURNING 1
    `.execute(transaction),
    );
  }

  revoke(owner: UchivaOwner, subject: string, tierKey: string) {
    return this.changeAssignment(
      owner,
      { action: "revoke_tier", subject, tierKey },
      (transaction, tierId) =>
        sql`
      UPDATE player_tier_assignments SET revoked_at = statement_timestamp()
      WHERE player_id = ${subject} AND tier_id = ${tierId} AND revoked_at IS NULL RETURNING 1
    `.execute(transaction),
    );
  }

  private changeAssignment(
    owner: UchivaOwner,
    audit: Audit & { subject: string; tierKey: string },
    operation: (
      transaction: Transaction<unknown>,
      tierId: string,
    ) => Promise<{ rows: unknown[] }>,
  ) {
    return this.change(owner, audit, async (transaction) => {
      if (audit.tierKey === "free") {
        throw apiError(
          409,
          "FREE_TIER_IMPLICIT",
          "Free is assigned automatically.",
        );
      }
      const tierId = await this.requireRecord(
        transaction,
        "entitlement_tiers",
        audit.tierKey,
      );
      const { rows } =
        await sql`SELECT 1 FROM active_players WHERE id = ${audit.subject}`.execute(
          transaction,
        );
      if (!rows.length) throw this.accountNotFound();
      return operation(transaction, tierId);
    });
  }

  private async requireRecord(
    transaction: Transaction<unknown>,
    table: CatalogTable,
    key: string,
  ) {
    const {
      rows: [record],
    } = await sql<{
      id: string;
    }>`SELECT id FROM ${sql.table(table)} WHERE key = ${key}`.execute(
      transaction,
    );
    if (!record)
      throw apiError(
        404,
        "ENTITLEMENT_NOT_FOUND",
        "This capability or tier was not found.",
      );
    return record.id;
  }

  private accountNotFound() {
    return apiError(404, "ACCOUNT_NOT_FOUND", "This account was not found.");
  }

  private change(
    owner: UchivaOwner,
    audit: Audit,
    operation: (
      transaction: Transaction<unknown>,
    ) => Promise<{ rows: unknown[] }>,
  ) {
    // Share the identity write lock with approval changes and deletion acceptance.
    return this.database.write(async (transaction) => {
      const { rows: actors } = await sql`
        SELECT 1 FROM active_players
        WHERE id = ${owner.playerId} AND firebase_uid = ${owner.firebaseUid} AND approval_status = 'approved'
      `.execute(transaction);
      if (!actors.length) throw ownerRequired();

      const { rows } = await operation(transaction);
      if (!rows.length) return { changed: false };
      await sql`
        INSERT INTO entitlement_audit(actor_id, subject_player_id, tier_id, capability_id, action, expiry)
        VALUES (${owner.playerId}, ${audit.subject ?? null},
                (SELECT id FROM entitlement_tiers WHERE key = ${audit.tierKey ?? null}),
                (SELECT id FROM capabilities WHERE key = ${audit.capabilityKey ?? null}),
                ${audit.action}, ${audit.expiry ?? null})
      `.execute(transaction);
      return { changed: true };
    });
  }
}
