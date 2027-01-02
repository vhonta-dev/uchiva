import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql, type Transaction } from "kysely";
import { enqueueOpponentsForDeletedPlayer } from "../achievements/persistence/achievements.dao.ts";
import { createPostgresDatabase } from "../infrastructure/database/postgres.ts";
import type {
  DeletionReceipt,
  Handoff,
} from "./persistence/account-deletion.dao.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function parseDeletionReceipt(text: string): DeletionReceipt {
  let receipt: {
    jobId: string;
    playerId: string | null;
    firebaseUid: string | null;
    acceptedAt: number;
    handoffs: Handoff[];
  };
  try {
    receipt = JSON.parse(text);
  } catch {
    throw new Error("Invalid deletion receipt JSON");
  }
  if (
    !receipt ||
    typeof receipt !== "object" ||
    typeof receipt.jobId !== "string" ||
    !uuid.test(receipt.jobId) ||
    (receipt.playerId !== null &&
      (typeof receipt.playerId !== "string" || !uuid.test(receipt.playerId))) ||
    (receipt.firebaseUid !== null &&
      (typeof receipt.firebaseUid !== "string" ||
        !receipt.firebaseUid ||
        receipt.firebaseUid.length > 128)) ||
    (receipt.playerId === null && receipt.firebaseUid === null) ||
    !Number.isSafeInteger(receipt.acceptedAt) ||
    receipt.acceptedAt <= 0 ||
    !Array.isArray(receipt.handoffs)
  )
    throw new Error("Invalid deletion receipt");
  const handoffs: Handoff[] = receipt.handoffs.map(
    ({ competitionId, playerId }: Handoff) => {
      if (
        typeof competitionId !== "string" ||
        typeof playerId !== "string" ||
        !uuid.test(competitionId) ||
        !uuid.test(playerId)
      )
        throw new Error("Invalid receipt handoff");
      return { competitionId, playerId };
    },
  );
  if (
    new Set(handoffs.map(({ competitionId }) => competitionId)).size !==
    handoffs.length
  )
    throw new Error("Duplicate receipt handoff");
  return {
    jobId: receipt.jobId,
    playerId: receipt.playerId,
    firebaseUid: receipt.firebaseUid,
    acceptedAt: receipt.acceptedAt,
    handoffs: JSON.stringify(handoffs),
  };
}

// Run only on an isolated restore, before admitting any application traffic.
// A mismatch requires operator investigation. Never delete an unrelated profile.
export async function reconcileDeletionReceipt(
  transaction: Transaction<unknown>,
  receipt: DeletionReceipt,
) {
  await sql`SELECT pg_advisory_xact_lock(81724001)`.execute(transaction);
  const {
    rows: [player],
  } = await sql<{
    id: string;
    firebase_uid: string | null;
    email: string;
  }>`SELECT id,firebase_uid,email FROM players WHERE id=${receipt.playerId}`.execute(
    transaction,
  );
  const {
    rows: [linked],
  } = await sql<{
    id: string;
  }>`SELECT id FROM players WHERE firebase_uid=${receipt.firebaseUid}`.execute(
    transaction,
  );
  if (
    (linked && linked.id !== receipt.playerId) ||
    (player?.firebase_uid && player.firebase_uid !== receipt.firebaseUid)
  )
    throw new Error("Deletion receipt conflicts with restored identity");
  const playerId = player?.id ?? null;
  if (!playerId && !receipt.firebaseUid) return false;
  const {
    rows: [previous],
  } = await sql<{
    job_id: string;
    player_id: string | null;
    firebase_uid: string | null;
  }>`SELECT job_id,player_id,firebase_uid FROM account_deletions WHERE job_id=${receipt.jobId} OR player_id=${playerId} OR firebase_uid=${receipt.firebaseUid}`.execute(
    transaction,
  );
  if (
    previous &&
    (previous.job_id !== receipt.jobId ||
      previous.player_id !== playerId ||
      previous.firebase_uid !== receipt.firebaseUid)
  )
    throw new Error("Deletion receipt conflicts with restored job");
  if (playerId && receipt.firebaseUid)
    await sql`UPDATE players SET firebase_uid=${receipt.firebaseUid} WHERE id=${playerId}`.execute(
      transaction,
    );
  await sql`INSERT INTO account_deletions(job_id,player_id,firebase_uid,accepted_at,handoffs,available_at,receipt_player_id)
    VALUES(${receipt.jobId},${playerId},${receipt.firebaseUid},${receipt.acceptedAt},${receipt.handoffs},0,${receipt.playerId})
    ON CONFLICT(job_id) DO UPDATE SET available_at=0,lease_id=NULL,lease_until=NULL,failures=0`.execute(
    transaction,
  );
  await sql`UPDATE application_sessions SET revoked_at=greatest(issued_at,${Math.floor(Date.now() / 1000)}) WHERE player_id=${playerId} OR firebase_uid=${receipt.firebaseUid}`.execute(
    transaction,
  );
  await sql`DELETE FROM application_registration_grants WHERE firebase_uid=${receipt.firebaseUid} OR email=${player?.email ?? null}`.execute(
    transaction,
  );
  await sql`DELETE FROM watch_readiness WHERE session_id IN (SELECT id FROM application_sessions WHERE revoked_at IS NOT NULL)`.execute(
    transaction,
  );
  if (playerId) {
    await enqueueOpponentsForDeletedPlayer(transaction, playerId, {
      availableAt: Date.now(),
    });
  }
  return true;
}

async function main(directory: string) {
  if ((await stat(directory)).mode & 0o077)
    throw new Error("Receipt directory must be access-restricted (0700)");
  const db = createPostgresDatabase<unknown>("migration");
  try {
    const receipts: DeletionReceipt[] = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".json"))
        throw new Error("Receipt directory contains an unexpected entry");
      const path = join(directory, entry.name);
      if ((await stat(path)).mode & 0o077)
        throw new Error("Receipt files must be access-restricted (0600)");
      const receipt = parseDeletionReceipt(await readFile(path, "utf8"));
      if (entry.name !== `${receipt.jobId}.json`)
        throw new Error("Receipt filename does not match the saved job");
      receipts.push(receipt);
    }
    let queued = 0;
    await db.transaction().execute(async (transaction) => {
      for (const receipt of receipts)
        if (await reconcileDeletionReceipt(transaction, receipt)) queued++;
    });
    console.info(
      `Reconciled ${receipts.length} deletion receipts; queued ${queued} jobs.`,
    );
  } finally {
    await db.destroy();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2];
  if (!directory)
    throw new Error(
      "Provide a protected directory of deletion receipts from the isolated restore operation",
    );
  await main(directory).catch(() => {
    console.error(
      "Deletion receipt reconciliation failed. Keep the restored database isolated and inspect the protected input and configuration.",
    );
    process.exitCode = 1;
  });
}
