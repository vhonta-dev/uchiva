import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { avatarStorage } from "../infrastructure/avatars/avatar-storage.client.ts";
import { normalizeAvatar } from "./normalize-avatar.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { privatePlayer } from "./player.view.ts";
import { accountPendingDeletion, PlayersService } from "./players.service.ts";

@Injectable()
export class AvatarsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(PlayersDao) private readonly dao: PlayersDao,
  ) {}

  async uploadAvatar(identity: string | undefined, body: unknown) {
    const player = await this.players.require(identity);
    const bytes = await normalizeAvatar(body);
    const key = `${player.id}/${randomUUID()}.webp`;
    const queued = await this.dao.queueAvatar(
      player.id,
      key,
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    );
    if (!queued) throw accountPendingDeletion();
    await avatarStorage(key, "PUT", bytes);
    return this.updateAvatar(player, key);
  }

  async removeAvatar(identity: string | undefined) {
    return this.updateAvatar(await this.players.require(identity), null);
  }

  private async updateAvatar(
    player: Awaited<ReturnType<PlayersService["require"]>>,
    key: string | null,
  ) {
    const previous = player.avatar_key ?? null;
    const saved = await this.dao.swapAvatar(player.id, previous, key);
    if (!saved) {
      if (key) await this.discardAvatar(key);
      throw apiError(
        409,
        "AVATAR_CHANGED",
        "Your photo changed. Refresh and try again.",
      );
    }
    if (key)
      await this.dao.removeAvatarFromQueue(key).catch(() => {
        console.error("Could not clear published photo from cleanup queue");
      });
    await this.cleanRetiredAvatars();
    return { player: privatePlayer(saved) };
  }

  private async discardAvatar(key: string) {
    await avatarStorage(key, "DELETE")
      .then(() => this.dao.removeAvatarFromQueue(key))
      .catch(() => {
        console.error("Could not remove retired avatar");
      });
  }

  private async cleanRetiredAvatars() {
    try {
      const queued = await this.dao.retiredAvatars(new Date().toISOString());
      await Promise.all(
        queued.map(({ object_key }) => this.discardAvatar(object_key)),
      );
    } catch {
      console.error("Could not reconcile retired photos");
    }
  }

  async readAvatar(identity: string | undefined, id: string, version: string) {
    await this.players.require(identity);
    const key = await this.dao.avatarFor(id);
    const missing = () =>
      apiError(404, "AVATAR_NOT_FOUND", "This photo is unavailable.");
    if (!key || key !== `${id}/${version}`) throw missing();
    const response = await avatarStorage(key, "GET");
    if (response.status === 404) throw missing();
    return new Uint8Array(await response.arrayBuffer());
  }
}
