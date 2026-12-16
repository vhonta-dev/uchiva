import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { verifiedEmail } from "../identity.ts";
import type { ProfileUpdate } from "./http/profile-update.dto.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { privatePlayer, publicPlayer } from "./player.view.ts";

@Injectable()
export class PlayersService {
  constructor(@Inject(PlayersDao) private readonly dao: PlayersDao) {}

  async require(identity: string | undefined) {
    const player = await this.dao.find(verifiedEmail(identity));
    if (!player) {
      throw apiError(
        403,
        "REGISTRATION_REQUIRED",
        "Register a player profile to continue.",
      );
    }
    return player;
  }

  async register(
    identity: string | undefined,
    registration: { email: string; displayName: string },
  ) {
    const email = verifiedEmail(identity);
    if (registration.email !== email) {
      throw apiError(
        403,
        "EMAIL_MISMATCH",
        "Use the email address you signed in with.",
      );
    }

    const created = await this.dao.register({
      id: randomUUID(),
      email,
      displayName: registration.displayName,
      createdAt: new Date().toISOString(),
    });
    const player = created ?? (await this.dao.find(email));
    if (!player) {
      throw apiError(
        503,
        "DATABASE_UNAVAILABLE",
        "Unable to load the player profile.",
      );
    }
    return { player: privatePlayer(player), created: Boolean(created) };
  }
  async me(identity: string | undefined) {
    const email = verifiedEmail(identity);
    const player = await this.dao.find(email);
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
