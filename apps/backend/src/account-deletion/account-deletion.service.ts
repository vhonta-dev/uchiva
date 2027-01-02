import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  Optional,
} from "@nestjs/common";
import { sql } from "kysely";
import { AchievementRecalculationWorker } from "../achievements/achievement-recalculation.worker.ts";
import { apiError } from "../api-errors.ts";
import { AvatarStorage } from "../infrastructure/avatars/avatar-storage.client.ts";
import { Database } from "../infrastructure/database/database.ts";
import {
  type FirebaseIdentity,
  FirebaseIdentityService,
} from "../infrastructure/firebase/firebase-identity.ts";
import { PlayerIdentityDao } from "../players/persistence/player-identity.dao.ts";
import {
  AccountDeletionDao,
  type Handoff,
  type Job,
  type Revision,
} from "./persistence/account-deletion.dao.ts";

@Injectable()
export class AccountDeletionService implements OnModuleDestroy {
  private readonly logger = new Logger(AccountDeletionService.name);
  private processing:
    | Promise<{
        revisions: Revision[];
        claimed: boolean;
        prunedTombstones: number;
      }>
    | undefined;
  private stopped = false;

  constructor(
    @Inject(AccountDeletionDao) private readonly dao: AccountDeletionDao,
    @Inject(Database) private readonly database: Database,
    @Inject(AvatarStorage) private readonly storage: AvatarStorage,
    @Inject(FirebaseIdentityService)
    private readonly firebase: FirebaseIdentityService,
    @Inject(PlayerIdentityDao) private readonly identities: PlayerIdentityDao,
    @Optional()
    @Inject(AchievementRecalculationWorker)
    private readonly achievementsWorker?: AchievementRecalculationWorker,
  ) {}

  async onModuleDestroy() {
    this.stopped = true;
    await this.processing?.catch(() => undefined);
  }

  async options(identity: FirebaseIdentity) {
    const linked = await this.identities.resolveDeletion(identity);
    const { player, choices, pending } = await this.dao.options(
      linked?.id ?? null,
      identity.uid,
    );
    return {
      player: player
        ? {
            id: player.id,
            displayName: player.displayName,
            email: linked?.email,
          }
        : null,
      email: identity.email,
      status: pending ? "queued" : "ready",
      competitions: [...Map.groupBy(choices, (choice) => choice.id)].map(
        ([id, entries]) => ({
          id,
          name: entries[0]?.name ?? "",
          successors: entries.flatMap(({ playerId, displayName }) =>
            playerId && displayName ? [{ id: playerId, displayName }] : [],
          ),
        }),
      ),
    };
  }

  async confirm(
    identity: FirebaseIdentity,
    playerId: string | null,
    handoffs: readonly Handoff[],
  ) {
    const linked = await this.identities.resolveDeletion(identity);
    if ((linked?.id ?? null) !== playerId) this.accountChanged();
    return this.accept(identity.uid, playerId, handoffs);
  }

  async ownerConfirm(
    identity: FirebaseIdentity,
    playerId: string,
    handoffs: readonly Handoff[],
    verifiedOwnership: boolean,
  ) {
    const owner = await this.identities.find(identity.uid);
    if (
      !verifiedOwnership ||
      identity.uid !== process.env.UCHIVA_OWNER_FIREBASE_UID ||
      !owner ||
      owner.approval_status !== "approved" ||
      owner.deletion_pending
    ) {
      throw apiError(
        403,
        "ADMIN_REQUIRED",
        "Owner approval and verified account ownership are required.",
        { messageKey: "admin.deletion_verification_required" },
      );
    }
    return this.accept(null, playerId, handoffs, {
      playerId: owner.id,
      uid: identity.uid,
    });
  }

  private async accept(
    uid: string | null,
    playerId: string | null,
    handoffs: readonly Handoff[],
    owner?: { playerId: string; uid: string },
  ) {
    const { player, choices, pending } = await this.dao.options(
      playerId,
      uid ?? "",
    );
    if (playerId && !player) this.accountChanged();
    if (!pending) {
      const byCompetition = Map.groupBy(choices, (choice) => choice.id);
      if (
        new Set(handoffs.map(({ competitionId }) => competitionId)).size !==
          handoffs.length ||
        handoffs.some(
          ({ competitionId, playerId }) =>
            !byCompetition
              .get(competitionId)
              ?.some((choice) => choice.playerId === playerId),
        )
      ) {
        throw apiError(
          409,
          "HANDOFF_CHANGED",
          "Refresh to see the available competition organizers.",
        );
      }
    }
    const receipt = await this.dao.accept(
      uid,
      playerId,
      handoffs,
      Date.now(),
      owner,
    );
    if (!receipt) this.accountChanged();
    if (playerId) {
      this.achievementsWorker?.wake();
    }
    // A successful acceptance always has a receipt independent of the database.
    // A failed receipt write leaves the durable job pending for retry.
    await this.storage.recordDeletion(receipt);
    return { status: "queued" };
  }

  runScheduled() {
    if (this.stopped || this.processing)
      return Promise.resolve({
        revisions: [],
        claimed: false,
        prunedTombstones: 0,
      });
    this.processing = this.runBatch().finally(() => {
      this.processing = undefined;
    });
    return this.processing;
  }

  private async runBatch() {
    const prunedTombstones = await this.dao.pruneTombstones(Date.now());
    const job = await this.dao.claim(Date.now());
    if (!job) return { revisions: [], claimed: false, prunedTombstones };
    const revisions = new Map<string, Revision>();
    const deadline = Date.now() + 10_000;
    let failed = false;
    try {
      await this.storage.recordDeletion(job);
      for (
        let step = 0;
        step < 12 && Date.now() < deadline && !this.stopped;
        step++
      ) {
        const outcome = await this.process(job);
        if (outcome === "completed" || outcome === "yield") break;
        if (outcome !== "continue") revisions.set(outcome.id, outcome);
      }
    } catch {
      failed = true;
      this.logger.warn("An account deletion step will be retried.");
    } finally {
      try {
        await this.dao.release(job, Date.now(), failed);
      } catch {
        this.logger.warn("An account deletion claim will expire before retry.");
      }
    }
    return {
      revisions: [...revisions.values()],
      claimed: true,
      prunedTombstones,
    };
  }

  private async process(job: Job) {
    if (job.playerId) {
      const profileJob = { ...job, playerId: job.playerId };
      const handoff = await this.dao.resolveOneCompetition(
        profileJob,
        new Date().toISOString(),
      );
      if (handoff) return handoff;
      const game = await this.dao.removeOneGame(profileJob);
      if (game) return game;
      const roster = await this.dao.removeOneRosterEntry(profileJob);
      if (roster) return roster;
      if (await this.dao.removeRelationships(profileJob)) return "continue";
      // Verify the deletion lease in a short DB-only transaction before running
      // GCS HTTP purge outside any open database transaction.
      const leaseActive = await this.database.playerStorage(
        job.playerId,
        async (transaction) => {
          const {
            rows: [pending],
          } =
            await sql`SELECT job_id FROM account_deletions WHERE job_id=${job.jobId} AND lease_id=${job.leaseId}`.execute(
              transaction,
            );
          return Boolean(pending);
        },
      );
      if (!leaseActive) return "yield";
      const purged = await this.storage.purgePlayer(profileJob.playerId);
      if (!purged) return "yield";
    }
    if (job.firebaseUid) await this.firebase.deleteUser(job.firebaseUid);
    await this.dao.complete(job);
    return "completed";
  }

  private accountChanged(): never {
    throw apiError(
      409,
      "ACCOUNT_CHANGED",
      "Sign in again and confirm the account you want to delete.",
    );
  }
}
