import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { apiError } from "../api-errors.ts";
import { AvatarStorage } from "../infrastructure/avatars/avatar-storage.client.ts";
import { Database } from "../infrastructure/database/database.ts";
import { normalizeAvatar } from "./normalize-avatar.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { privatePlayer } from "./player.view.ts";
import { accountPendingDeletion, PlayersService } from "./players.service.ts";

@Injectable()
export class AvatarsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(PlayersDao) private readonly dao: PlayersDao,
    @Inject(Database) private readonly database: Database,
    @Inject(AvatarStorage) private readonly storage: AvatarStorage,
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
    await this.database.playerStorage(player.id, async (transaction) => {
      const {
        rows: [active],
      } =
        await sql`SELECT id FROM active_players WHERE id=${player.id} AND approval_status='approved'`.execute(
          transaction,
        );
      if (!active) throw accountPendingDeletion();
      await this.storage.put(key, bytes);
    });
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
    await this.storage
      .delete(key)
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
    const bytes = await this.storage.read(key);
    if (!bytes) throw missing();
    return bytes;
  }
}
