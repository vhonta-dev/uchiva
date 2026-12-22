import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { transferAssets } from "./migration-assets.mjs";

test("asset migration preserves referenced keys, verifies bytes and resumes interrupted copies", async () => {
  const deleting = randomUUID();
  const required = `${randomUUID()}/${randomUUID()}.webp`;
  const pending = `${deleting}/${randomUUID()}.webp`;
  const alreadyPurged = `${deleting}/${randomUUID()}.webp`;
  const orphan = `${randomUUID()}/${randomUUID()}.webp`;
  const objects = new Map(
    [required, pending, orphan].map((key) => [
      key,
      { bytes: Buffer.from(key), contentType: "image/webp" },
    ]),
  );
  const saved = new Map();
  let fail = true;
  const source = {
    list: async () =>
      [...objects].map(([key, { bytes }]) => ({ key, size: bytes.length })),
    read: async (key) => objects.get(key),
  };
  const destination = {
    read: async (key) => saved.get(key),
    create: async (key, object) => {
      if (saved.size && fail) throw new Error("interrupted");
      assert.ok(!saved.has(key));
      saved.set(key, object);
    },
  };
  const references = {
    required: [required],
    optional: [alreadyPurged],
    deleting: [deleting],
  };
  await assert.rejects(
    transferAssets(references, source, destination),
    /interrupted/,
  );
  assert.equal(saved.size, 1);
  fail = false;
  const result = await transferAssets(references, source, destination);
  assert.equal(result.inventory.length, 3);
  assert.deepEqual(
    result.copied.map(({ key }) => key).sort(),
    [required, pending].sort(),
  );
  assert.deepEqual(result.absent, [alreadyPurged]);
  assert.ok(!saved.has(orphan));
  saved.set(required, {
    bytes: Buffer.from("wrong"),
    contentType: "image/webp",
  });
  await assert.rejects(
    transferAssets(references, source, destination),
    /verification failed/,
  );
});
