import { Inject, Injectable, Logger } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { verifiedEmail } from "../identity.ts";
import { purgePlayerAvatars } from "../infrastructure/avatars/avatar-storage.client.ts";
import {
  AccountDeletionDao,
  type Handoff,
  type Job,
  type Revision,
} from "./persistence/account-deletion.dao.ts";

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    @Inject(AccountDeletionDao) private readonly dao: AccountDeletionDao,
  ) {}

  async options(identity: string | undefined) {
    const email = verifiedEmail(identity);
    const { player, choices } = await this.dao.options(email);
    if (!player)
      throw apiError(
        404,
        "ACCOUNT_NOT_FOUND",
        "An Uchiva account was not found.",
      );
    return {
      player: { id: player.id, displayName: player.displayName, email },
      status: player.pending ? "queued" : "ready",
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
    identity: string | undefined,
    playerId: string,
    handoffs: readonly Handoff[],
  ) {
    const email = verifiedEmail(identity);
    const { player, choices } = await this.dao.options(email);
    if (player?.id !== playerId) this.accountChanged();
    if (!player.pending) {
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
    if (!(await this.dao.accept(email, playerId, handoffs, Date.now())))
      this.accountChanged();
    return { status: "queued" };
  }

  async runScheduled() {
    const job = await this.dao.claim(Date.now());
    if (!job) return { revisions: [] };
    const revisions = new Map<string, Revision>();
    const deadline = Date.now() + 10_000;
    let failed = false;
    try {
      for (let step = 0; step < 12 && Date.now() < deadline; step++) {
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
    return { revisions: [...revisions.values()] };
  }

  private async process(job: Job) {
    const handoff = await this.dao.resolveOneCompetition(
      job,
      new Date().toISOString(),
    );
    if (handoff) return handoff;
    const game = await this.dao.removeOneGame(job);
    if (game) return game;
    const roster = await this.dao.removeOneRosterEntry(job);
    if (roster) return roster;
    if (await this.dao.removeRelationships(job)) return "continue";
    if (!(await purgePlayerAvatars(job.playerId))) return "yield";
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
