import { apiError } from "../apps/backend/dist/api-errors.js";
import { AvatarStorage } from "../apps/backend/dist/infrastructure/avatars/avatar-storage.client.js";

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
