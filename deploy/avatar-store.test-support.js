import { apiError } from "../apps/backend/dist/api-errors.js";
import { AvatarStorage } from "../apps/backend/dist/infrastructure/avatars/avatar-storage.client.js";

// In-memory object-store fixture for backend integration tests.
export function memoryObjectStore() {
  const objects = new Map();
  const toBuffer = (value) => {
    if (typeof value === "string") return Buffer.from(value, "utf8");
    if (Buffer.isBuffer(value)) return Buffer.from(value);
    if (ArrayBuffer.isView(value)) {
      return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    }
    return Buffer.from(value);
  };
  return {
    async get(key) {
      const bytes = objects.get(key);
      if (!bytes) return null;
      return {
        async arrayBuffer() {
          return bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          );
        },
        async text() {
          return bytes.toString("utf8");
        },
      };
    },
    async head(key) {
      return objects.has(key) ? { key } : null;
    },
    async put(key, value) {
      objects.set(key, toBuffer(value));
    },
    async delete(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        objects.delete(key);
      }
    },
    async list({ prefix = "", limit } = {}) {
      const matched = [...objects.keys()]
        .filter((key) => key.startsWith(prefix))
        .sort();
      const truncated = limit !== undefined && matched.length > limit;
      const slice = truncated ? matched.slice(0, limit) : matched;
      return {
        objects: slice.map((key) => ({ key })),
        truncated,
      };
    },
  };
}

// Local object-store fixture. The app still exercises its PostgreSQL upload
// and purge serialization through the real service entry points.
export function fixtureAvatarStore(t, app, bucket, options = {}) {
  const storage = app.get(AvatarStorage);
  t.mock.method(storage, "read", async (key) => {
    const object = await bucket.get(key);
    return object ? new Uint8Array(await object.arrayBuffer()) : undefined;
  });
  t.mock.method(storage, "put", async (key, bytes) => {
    await options.beforePut?.(key);
    await bucket.put(key, bytes);
  });
  t.mock.method(storage, "delete", async (key) => {
    await bucket.delete(key);
  });
  t.mock.method(storage, "recordDeletion", async (receipt) => {
    await options.beforeReceipt?.(receipt);
    const key = `deletion-receipts/${receipt.jobId}.json`;
    const bytes = JSON.stringify({
      jobId: receipt.jobId,
      playerId: receipt.receiptPlayerId ?? receipt.playerId,
      firebaseUid: receipt.firebaseUid,
      acceptedAt: receipt.acceptedAt,
      handoffs: JSON.parse(receipt.handoffs).map(
        ({ competitionId, playerId }) => ({ competitionId, playerId }),
      ),
    });
    const saved = await bucket.get(key);
    if (saved) {
      if ((await saved.text()) !== bytes) throw unavailablePhotoStore();
      return;
    }
    await bucket.put(key, bytes);
  });
  t.mock.method(storage, "purgePlayer", async (playerId) => {
    await options.beforePurge?.();
    const page = await bucket.list({ prefix: `${playerId}/`, limit: 32 });
    if (page.objects.length)
      await bucket.delete(page.objects.map(({ key }) => key));
    return !page.truncated;
  });
}

export function unavailablePhotoStore() {
  return apiError(
    503,
    "AVATAR_STORAGE_UNAVAILABLE",
    "Photo storage is unavailable. Try again.",
  );
}
