import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { isUUID } from "class-validator";
import { sql } from "kysely";
import { apiError } from "../api-errors.ts";
import { AvatarStorage } from "../infrastructure/avatars/avatar-storage.client.ts";
import { Database } from "../infrastructure/database/database.ts";
import type { PlayerRow } from "../infrastructure/database/schema.ts";
import { normalizeAvatar } from "./normalize-avatar.ts";
import { PlayersDao } from "./persistence/players.dao.ts";
import { privatePlayer } from "./player.view.ts";
import { accountPendingDeletion, PlayersService } from "./players.service.ts";

const maxAvatarCacheBytes = 24 * 1024 * 1024;

class AvatarLruCache {
  private readonly entries = new Map<string, Uint8Array>();
  private totalBytes = 0;

  constructor(private readonly maxBytes = maxAvatarCacheBytes) {}

  get(key: string): Uint8Array | undefined {
    const bytes = this.entries.get(key);
    if (!bytes) return undefined;
    this.entries.delete(key);
    this.entries.set(key, bytes);
    return bytes;
  }

  set(key: string, bytes: Uint8Array) {
    if (bytes.byteLength > this.maxBytes) return;
    const existing = this.entries.get(key);
    if (existing) {
      this.totalBytes -= existing.byteLength;
      this.entries.delete(key);
    }
    this.entries.set(key, bytes);
    this.totalBytes += bytes.byteLength;
    while (this.totalBytes > this.maxBytes) {
      const oldest = this.entries.entries().next().value as
        | [string, Uint8Array]
        | undefined;
      if (!oldest) break;
      this.entries.delete(oldest[0]);
      this.totalBytes -= oldest[1].byteLength;
    }
  }

  delete(key: string) {
    const existing = this.entries.get(key);
    if (!existing) return;
    this.entries.delete(key);
    this.totalBytes -= existing.byteLength;
  }
}

function matchesIfNoneMatch(header: string | undefined, etag: string) {
  if (!header) return false;
  return header.split(",").some((raw) => {
    const candidate = raw.trim();
    if (candidate === "*") return true;
    const normalized = candidate.startsWith("W/")
      ? candidate.slice(2).trim()
      : candidate;
    return normalized === etag;
  });
}

@Injectable()
export class AvatarsService {
  private readonly cache = new AvatarLruCache();

  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(PlayersDao) private readonly dao: PlayersDao,
    @Inject(Database) private readonly database: Database,
    @Inject(AvatarStorage) private readonly storage: AvatarStorage,
  ) {}

  async uploadAvatar(identity: string | PlayerRow | undefined, body: unknown) {
    const player = await this.players.resolvePlayer(identity);
    const bytes = await normalizeAvatar(body);
    const key = `${player.id}/${randomUUID()}.webp`;
    const queued = await this.dao.queueAvatar(
      player.id,
      key,
      new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    );
    if (!queued) throw accountPendingDeletion();
    // Upload to GCS outside any open DB transaction so pool connections are
    // never held across external HTTP latency.
    await this.storage.put(key, bytes);
    const previous = player.avatar_key ?? null;
    const outcome = await this.database.playerStorage(
      player.id,
      async (transaction) => {
        const {
          rows: [active],
        } =
          await sql`SELECT id FROM active_players WHERE id=${player.id} AND approval_status='approved'`.execute(
            transaction,
          );
        if (!active) return { status: "pending_deletion" as const };
        const {
          rows: [saved],
        } = await sql<PlayerRow>`
          UPDATE players SET avatar_key = ${key}
          WHERE id = ${player.id} AND avatar_key IS NOT DISTINCT FROM ${previous}
          RETURNING *
        `.execute(transaction);
        if (!saved) return { status: "changed" as const };
        await sql`DELETE FROM avatar_cleanup WHERE object_key = ${key}`.execute(
          transaction,
        );
        return { status: "saved" as const, player: saved };
      },
    );
    if (outcome.status === "pending_deletion") {
      await this.discardAvatar(key);
      throw accountPendingDeletion();
    }
    if (outcome.status === "changed") {
      await this.discardAvatar(key);
      throw apiError(
        409,
        "AVATAR_CHANGED",
        "Your photo changed. Refresh and try again.",
      );
    }
    if (previous) this.cache.delete(previous);
    this.cache.set(
      key,
      new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    );
    return { player: privatePlayer(outcome.player) };
  }

  async removeAvatar(identity: string | PlayerRow | undefined) {
    const player = await this.players.resolvePlayer(identity);
    const previous = player.avatar_key ?? null;
    const saved = await this.dao.swapAvatar(player.id, previous, null);
    if (!saved) {
      throw apiError(
        409,
        "AVATAR_CHANGED",
        "Your photo changed. Refresh and try again.",
      );
    }
    if (previous) this.cache.delete(previous);
    return { player: privatePlayer(saved) };
  }

  async cleanRetiredAvatars(now = new Date().toISOString()) {
    const retired = await this.dao.retiredAvatars(now);
    let cleaned = 0;
    for (const { object_key } of retired) {
      try {
        await this.storage.delete(object_key);
        await this.dao.removeAvatarFromQueue(object_key);
        this.cache.delete(object_key);
        cleaned++;
      } catch {
        console.error("Could not remove retired avatar");
      }
    }
    return cleaned;
  }

  private async discardAvatar(key: string) {
    await this.storage
      .delete(key)
      .then(() => this.dao.removeAvatarFromQueue(key))
      .catch(() => {
        console.error("Could not remove retired avatar");
      });
  }

  async readAvatar(
    identity: string | PlayerRow | undefined,
    id: string,
    version: string,
    ifNoneMatch?: string,
  ) {
    await this.players.resolvePlayer(identity);
    const missing = () =>
      apiError(404, "AVATAR_NOT_FOUND", "This photo is unavailable.");
    if (!isUUID(id, "4")) throw missing();
    const key = await this.dao.avatarFor(id);
    if (!key || key !== `${id}/${version}`) throw missing();
    const etag = `"${version}"`;
    if (matchesIfNoneMatch(ifNoneMatch, etag)) {
      return { etag, notModified: true as const };
    }
    const cached = this.cache.get(key);
    if (cached) {
      return { etag, notModified: false as const, bytes: cached };
    }
    const bytes = await this.storage.read(key);
    if (!bytes) throw missing();
    this.cache.set(key, bytes);
    return { etag, notModified: false as const, bytes };
  }
}
