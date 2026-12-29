import "reflect-metadata";
import { sql } from "kysely";
import { AvatarStorage } from "../infrastructure/avatars/avatar-storage.client.ts";
import { Database } from "../infrastructure/database/database.ts";
import { queries } from "../infrastructure/database/schema.ts";
import { FirebaseIdentityService } from "../infrastructure/firebase/firebase-identity.ts";
import { AvatarsService } from "../players/avatars.service.ts";
import { PlayerIdentityDao } from "../players/persistence/player-identity.dao.ts";
import { PlayersDao } from "../players/persistence/players.dao.ts";
import { PlayersService } from "../players/players.service.ts";
import { nowSeconds } from "../sessions/session-clock.ts";
import { AccountDeletionService } from "./account-deletion.service.ts";
import { AccountDeletionDao } from "./persistence/account-deletion.dao.ts";

export type HousekeepingDeps = {
  database: Database;
  deletionDao: AccountDeletionDao;
  deletionService: AccountDeletionService;
  avatarsService: AvatarsService;
};

export type HousekeepingOptions = {
  budgetMs?: number;
  shouldStop?: () => boolean;
};

export type HousekeepingSummary = {
  deletionPasses: number;
  tombstonesPruned: number;
  expiredWatchReadinessPruned: number;
  expiredGrantsPruned: number;
  expiredRecoveriesPruned: number;
  expiredSessionsPruned: number;
  searchQuotasPruned: number;
  avatarsPurged: number;
};

const defaultBudgetMs = 480_000;

export async function runHousekeeping(
  deps: HousekeepingDeps,
  options: HousekeepingOptions = {},
): Promise<HousekeepingSummary> {
  const deadline = Date.now() + (options.budgetMs ?? defaultBudgetMs);
  const keepGoing = () =>
    Date.now() < deadline && !(options.shouldStop?.() ?? false);

  const summary: HousekeepingSummary = {
    deletionPasses: 0,
    tombstonesPruned: 0,
    expiredWatchReadinessPruned: 0,
    expiredGrantsPruned: 0,
    expiredRecoveriesPruned: 0,
    expiredSessionsPruned: 0,
    searchQuotasPruned: 0,
    avatarsPurged: 0,
  };

  // 1. Drain due account deletion jobs until none are immediately eligible.
  while (keepGoing()) {
    const result = await deps.deletionService.runScheduled();
    summary.tombstonesPruned += result.prunedTombstones;
    if (!result.claimed) break;
    summary.deletionPasses++;
  }

  // 2. Prune any remaining expired Firebase deletion tombstones in bounded batches.
  while (keepGoing()) {
    const pruned = await deps.deletionDao.pruneTombstones(Date.now());
    summary.tombstonesPruned += pruned;
    if (pruned < 128) break;
  }

  // 3. Prune expired/revoked auth tables and stale watch readiness rows.
  if (keepGoing()) {
    const now = nowSeconds();
    const watchRows = await deps.database.mutate(
      sql<{ session_id: string }>`
        DELETE FROM watch_readiness
        WHERE expires_at <= ${now}
        RETURNING session_id
      `.compile(queries),
    );
    summary.expiredWatchReadinessPruned = watchRows.length;

    const grantRows = await deps.database.mutate(
      sql<{ digest: string }>`
        DELETE FROM application_registration_grants
        WHERE expires_at <= ${now}
        RETURNING digest
      `.compile(queries),
    );
    summary.expiredGrantsPruned = grantRows.length;

    const recoveryRows = await deps.database.mutate(
      sql<{ session_id: string }>`
        DELETE FROM application_session_recoveries
        WHERE expires_at <= ${now}
        RETURNING session_id
      `.compile(queries),
    );
    summary.expiredRecoveriesPruned = recoveryRows.length;

    while (keepGoing()) {
      const sessionRows = await deps.database.mutate(
        sql<{ id: string }>`
          DELETE FROM application_sessions
          WHERE id IN (
            SELECT id FROM application_sessions
            WHERE expires_at <= ${now} OR revoked_at IS NOT NULL
            LIMIT 256
          )
          RETURNING id
        `.compile(queries),
      );
      summary.expiredSessionsPruned += sessionRows.length;
      if (sessionRows.length < 256) break;
    }
  }

  while (keepGoing()) {
    const quotas = await deps.database.mutate(
      sql<{ player_id: string }>`
        DELETE FROM player_search_quotas
        WHERE player_id IN (
          SELECT player_id FROM player_search_quotas
          WHERE window_start < date_trunc('minute', statement_timestamp())
          LIMIT 256 FOR UPDATE SKIP LOCKED
        )
        RETURNING player_id
      `.compile(queries),
    );
    summary.searchQuotasPruned += quotas.length;
    if (quotas.length < 256) break;
  }

  // 4. Purge eligible retired avatar objects from GCS.
  while (keepGoing()) {
    const cleaned = await deps.avatarsService.cleanRetiredAvatars(
      new Date().toISOString(),
    );
    summary.avatarsPurged += cleaned;
    if (cleaned === 0) break;
  }

  return summary;
}

if (import.meta.main) {
  let stopping = false;
  const database = new Database("housekeeping");
  const deletionDao = new AccountDeletionDao(database);
  const storage = new AvatarStorage();
  const firebase = new FirebaseIdentityService();
  const identities = new PlayerIdentityDao(database);
  const playersDao = new PlayersDao(database);
  const playersService = new PlayersService(playersDao);
  const avatarsService = new AvatarsService(
    playersService,
    playersDao,
    database,
    storage,
  );
  const deletionService = new AccountDeletionService(
    deletionDao,
    database,
    storage,
    firebase,
    identities,
  );

  const onSignal = () => {
    stopping = true;
    void deletionService.onModuleDestroy();
  };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);

  try {
    const summary = await runHousekeeping(
      { database, deletionDao, deletionService, avatarsService },
      { shouldStop: () => stopping },
    );
    console.log(
      `Housekeeping completed: deletions=${summary.deletionPasses} tombstones=${summary.tombstonesPruned} sessions=${summary.expiredSessionsPruned} watch=${summary.expiredWatchReadinessPruned} grants=${summary.expiredGrantsPruned} recoveries=${summary.expiredRecoveriesPruned} searchQuotas=${summary.searchQuotasPruned} avatars=${summary.avatarsPurged}`,
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(`Housekeeping failed (${name}).`);
    process.exitCode = 1;
  } finally {
    await deletionService.onModuleDestroy();
    await database.onApplicationShutdown();
  }
}
