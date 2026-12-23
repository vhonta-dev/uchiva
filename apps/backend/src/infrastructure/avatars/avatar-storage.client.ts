import { Injectable } from "@nestjs/common";
import type { GoogleAuth } from "google-auth-library";
import { apiError } from "../../api-errors.ts";
import { workloadAuth } from "../workload-auth.ts";

const avatarKey = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/;
const maxBytes = 256 * 1024;

function storageUnavailable() {
  return apiError(
    503,
    "AVATAR_STORAGE_UNAVAILABLE",
    "Photo storage is unavailable. Try again.",
  );
}

@Injectable()
export class AvatarStorage {
  private auth: GoogleAuth | undefined;

  private async request(
    path: string,
    method: string,
    bytes?: Buffer,
    contentType = "image/webp",
  ) {
    try {
      this.auth ??= workloadAuth(
        process.env.GOOGLE_APPLICATION_CREDENTIALS,
        "https://www.googleapis.com/auth/devstorage.read_write",
      );
      const token = await this.auth.getAccessToken();
      if (!token) throw storageUnavailable();
      return await fetch(path, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          Authorization: `Bearer ${token}`,
          ...(bytes && { "Content-Type": contentType }),
        },
        ...(bytes && {
          body: new Uint8Array(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
          ),
        }),
      });
    } catch {
      throw storageUnavailable();
    }
  }

  private bucketName() {
    const bucket = process.env.ASSET_BUCKET;
    if (!bucket) throw storageUnavailable();
    return encodeURIComponent(bucket);
  }

  private objectUrl(key: string) {
    if (!avatarKey.test(key)) throw storageUnavailable();
    return `https://storage.googleapis.com/storage/v1/b/${this.bucketName()}/o/${encodeURIComponent(key)}`;
  }

  async read(key: string) {
    const response = await this.request(
      `${this.objectUrl(key)}?alt=media`,
      "GET",
    );
    if (response.status === 404) {
      await response.body?.cancel();
      return undefined;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw storageUnavailable();
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw storageUnavailable();
    return bytes;
  }

  async put(key: string, bytes: Buffer) {
    if (!avatarKey.test(key) || !bytes.length || bytes.length > maxBytes)
      throw storageUnavailable();
    const url = `https://storage.googleapis.com/upload/storage/v1/b/${this.bucketName()}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(key)}`;
    const response = await this.request(url, "POST", bytes);
    await response.body?.cancel();
    if (!response.ok) throw storageUnavailable();
  }

  async delete(key: string) {
    const response = await this.request(this.objectUrl(key), "DELETE");
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) throw storageUnavailable();
  }

  async recordDeletion(receipt: {
    jobId: string;
    playerId: string | null;
    firebaseUid: string | null;
    acceptedAt: number;
    handoffs: string;
    receiptPlayerId?: string | null;
  }) {
    if (!/^[a-f0-9-]{36}$/.test(receipt.jobId)) throw storageUnavailable();
    const key = `deletion-receipts/${receipt.jobId}.json`;
    // Immutable receipt contains only the identifiers and handoff choices needed
    // to reapply an accepted deletion after a database restore.
    const bytes = Buffer.from(
      JSON.stringify({
        jobId: receipt.jobId,
        playerId: receipt.receiptPlayerId ?? receipt.playerId,
        firebaseUid: receipt.firebaseUid,
        acceptedAt: receipt.acceptedAt,
        handoffs: (
          JSON.parse(receipt.handoffs) as {
            competitionId: string;
            playerId: string;
          }[]
        ).map(({ competitionId, playerId }) => ({ competitionId, playerId })),
      }),
    );
    const bucket = this.bucketName();
    const upload = `https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&ifGenerationMatch=0&name=${encodeURIComponent(key)}`;
    const response = await this.request(
      upload,
      "POST",
      bytes,
      "application/json",
    );
    await response.body?.cancel();
    if (response.ok) return;
    if (response.status !== 412) throw storageUnavailable();
    const saved = await this.request(
      `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(key)}?alt=media`,
      "GET",
    );
    if (!saved.ok) {
      await saved.body?.cancel();
      throw storageUnavailable();
    }
    if (!Buffer.from(await saved.arrayBuffer()).equals(bytes))
      throw storageUnavailable();
  }

  async purgePlayer(playerId: string) {
    if (!/^[a-f0-9-]{36}$/.test(playerId)) throw storageUnavailable();
    const prefix = `${playerId}/`;
    const url = `https://storage.googleapis.com/storage/v1/b/${this.bucketName()}/o?prefix=${encodeURIComponent(prefix)}&maxResults=32&fields=items(name),nextPageToken`;
    const response = await this.request(url, "GET");
    if (!response.ok) {
      await response.body?.cancel();
      throw storageUnavailable();
    }
    const result = (await response.json()) as {
      items?: { name: string }[];
      nextPageToken?: string;
    };
    const items = result.items ?? [];
    if (
      items.length > 32 ||
      items.some(
        ({ name }) => !name.startsWith(prefix) || !avatarKey.test(name),
      )
    ) {
      throw storageUnavailable();
    }
    await Promise.all(items.map(({ name }) => this.delete(name)));
    return !result.nextPageToken;
  }
}
