import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { verifiedEmail } from "../identity.ts";
import type { ProfileUpdate } from "./http/profile-update.dto.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { privatePlayer, publicPlayer } from "./player.view.ts";

export const accountPendingDeletion = () =>
  apiError(
    403,
    "ACCOUNT_DELETION_PENDING",
    "This account is pending deletion.",
  );

@Injectable()
export class PlayersService {
  constructor(@Inject(PlayersDao) private readonly dao: PlayersDao) {}

  async require(identity: string | undefined) {
    const player = await this.dao.find(verifiedEmail(identity));
    if (player?.deletion_pending) throw accountPendingDeletion();
    if (!player) {
      throw apiError(
        403,
        "REGISTRATION_REQUIRED",
        "Register a player profile to continue.",
      );
    }
    if (player.approval_status !== "approved")
      throw apiError(
        403,
        "APPROVAL_REQUIRED",
        "Your account is awaiting approval.",
      );
    return player;
  }

  async me(identity: string | undefined) {
    const email = verifiedEmail(identity);
    const player = await this.dao.find(email);
    if (player?.deletion_pending) throw accountPendingDeletion();
    return player ? { player: privatePlayer(player) } : { player: null, email };
  }

  async updateProfile(
    identity: string | undefined,
    { displayName }: ProfileUpdate,
  ) {
    const player = await this.require(identity);
    const saved = await this.dao.updateProfile(player.id, displayName);
    if (!saved) {
      throw apiError(
        503,
        "DATABASE_UNAVAILABLE",
        "Unable to save the player profile.",
      );
    }
    return { player: privatePlayer(saved) };
  }

  async list(identity: string | undefined) {
    await this.require(identity);
    return { players: (await this.dao.list()).map(publicPlayer) };
  }
}
