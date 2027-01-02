import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from "@nestjs/common";
import {
  AchievementsDao,
  type ClaimedAchievementJob,
} from "./persistence/achievements.dao.ts";
import {
  evaluateSportAchievements,
  isAchievementSport,
} from "./rules/registry.ts";

export const ACHIEVEMENTS_WORKER_OPTIONS = Symbol(
  "ACHIEVEMENTS_WORKER_OPTIONS",
);

export type AchievementsWorkerOptions = {
  pollIntervalMs?: number;
  leaseMs?: number;
  disabled?: boolean;
};

const DEFAULT_POLL_INTERVAL_MS = 15_000;
const DEFAULT_LEASE_MS = 30_000;

function isWorkerDisabledByEnv(): boolean {
  const raw = process.env.ACHIEVEMENTS_WORKER_DISABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1";
}

@Injectable()
export class AchievementRecalculationWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(AchievementRecalculationWorker.name);
  private readonly pollIntervalMs: number;
  private readonly leaseMs: number;
  private readonly disabledOverride: boolean | undefined;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;
  private wakePending = false;
  private stopped = false;

  constructor(
    @Inject(AchievementsDao) private readonly dao: AchievementsDao,
    @Optional()
    @Inject(ACHIEVEMENTS_WORKER_OPTIONS)
    options?: AchievementsWorkerOptions,
  ) {
    this.pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.leaseMs = options?.leaseMs ?? DEFAULT_LEASE_MS;
    this.disabledOverride = options?.disabled;
  }

  private get disabled(): boolean {
    return this.disabledOverride ?? isWorkerDisabledByEnv();
  }

  onModuleInit() {
    if (this.disabled) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      this.wake();
    }, this.pollIntervalMs);
    this.timer.unref();
    this.wake();
  }

  async onModuleDestroy() {
    this.stopped = true;
    this.wakePending = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    await this.running?.catch(() => undefined);
  }

  wake() {
    if (this.stopped || this.disabled) return;
    if (this.running) {
      this.wakePending = true;
      return;
    }
    this.running = this.drain().finally(() => {
      this.running = undefined;
      if (this.wakePending && !this.stopped && !this.disabled) {
        this.wakePending = false;
        this.wake();
      }
    });
  }

  async waitForIdle(): Promise<void> {
    while (this.running) {
      await this.running.catch(() => undefined);
    }
  }

  async processOne(now = Date.now()): Promise<boolean> {
    let job: ClaimedAchievementJob | undefined;
    try {
      job = await this.dao.claimNextJob(now, this.leaseMs);
    } catch (error) {
      const name = error instanceof Error ? error.name : "UnknownError";
      this.logger.error(`Failed to claim achievement job (${name}).`);
      return false;
    }
    if (!job) return false;

    try {
      if (!isAchievementSport(job.sport)) {
        throw new Error(`Unsupported achievement sport: ${job.sport}`);
      }
      const games = await this.dao.eligibleFinishedGames(job.playerId);
      const evaluated = evaluateSportAchievements(job.sport, games);
      await this.dao.applyEvaluationAndFinishJob(job, evaluated, Date.now());
      return true;
    } catch (error) {
      const name = error instanceof Error ? error.name : "UnknownError";
      this.logger.error(`Achievement recalculation failed (${name}).`);
      await this.dao.failJob(job, Date.now()).catch(() => undefined);
      return false;
    }
  }

  private async drain(): Promise<void> {
    while (!this.stopped) {
      this.wakePending = false;
      const processed = await this.processOne();
      if (!processed && !this.wakePending) break;
    }
  }
}
