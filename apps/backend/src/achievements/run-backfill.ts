import "reflect-metadata";
import { Database } from "../infrastructure/database/database.ts";
import { AchievementRecalculationWorker } from "./achievement-recalculation.worker.ts";
import { AchievementsDao } from "./persistence/achievements.dao.ts";
import type { AchievementSport } from "./rules/types.ts";

export type BackfillDeps = {
  dao: AchievementsDao;
  worker: AchievementRecalculationWorker;
};

export type BackfillOptions = {
  sport?: AchievementSport;
  budgetMs?: number;
  shouldStop?: () => boolean;
};

export type BackfillSummary = {
  sport: AchievementSport;
  enqueued: number;
  drained: number;
};

const defaultBudgetMs = 480_000;

export async function runAchievementsBackfill(
  deps: BackfillDeps,
  options: BackfillOptions = {},
): Promise<BackfillSummary> {
  const sport = options.sport ?? "table_tennis";
  const deadline = Date.now() + (options.budgetMs ?? defaultBudgetMs);
  const keepGoing = () =>
    Date.now() < deadline && !(options.shouldStop?.() ?? false);

  const enqueued = await deps.dao.enqueueBackfillForActivePlayers(sport);
  let drained = 0;

  while (keepGoing()) {
    const processed = await deps.worker.processOne();
    if (!processed) break;
    drained++;
  }

  return { sport, enqueued, drained };
}

if (import.meta.main) {
  if (!process.env.PGPOOL_MAX) {
    process.env.PGPOOL_MAX = "1";
  }
  let stopping = false;
  const database = new Database("runtime");
  const dao = new AchievementsDao(database);
  const worker = new AchievementRecalculationWorker(dao, { disabled: true });

  const onSignal = () => {
    stopping = true;
  };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", onSignal);

  try {
    const summary = await runAchievementsBackfill(
      { dao, worker },
      { shouldStop: () => stopping },
    );
    console.log(
      `Achievements backfill completed: sport=${summary.sport} enqueued=${summary.enqueued} drained=${summary.drained}`,
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(`Achievements backfill failed (${name}).`);
    process.exitCode = 1;
  } finally {
    await worker.onModuleDestroy();
    await database.onApplicationShutdown();
  }
}
