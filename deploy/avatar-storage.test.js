import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { GoogleAuth } from "google-auth-library";
import { AvatarStorage } from "../apps/backend/dist/infrastructure/avatars/avatar-storage.client.js";

test("private GCS avatar access uses scoped identity, immutable keys and bounded prefix deletion", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "uchiva-gcs-"));
  t.after(() => rm(directory, { force: true, recursive: true }));
  const credentialPath = join(directory, "gcs.json");
  await writeFile(
    credentialPath,
    JSON.stringify({
      type: "external_account",
      audience:
        "//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/test/providers/test",
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      token_url: "https://sts.googleapis.com/v1/token",
      credential_source: { file: "/var/run/workload/token" },
    }),
  );
  const previous = {
    GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS,
    ASSET_BUCKET: process.env.ASSET_BUCKET,
  };
  process.env.GOOGLE_APPLICATION_CREDENTIALS = credentialPath;
  process.env.ASSET_BUCKET = "synthetic-assets";
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(
    GoogleAuth.prototype,
    "getAccessToken",
    async () => "synthetic-gcs-token",
  );
  const storage = new AvatarStorage();
  const owner = randomUUID();
  const key = `${owner}/${randomUUID()}.webp`;
  const otherKey = `${randomUUID()}/${randomUUID()}.webp`;
  const objects = new Map();
  let nextPage = false;
  let wrongPrefix = false;
  t.mock.method(globalThis, "fetch", async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, "https://storage.googleapis.com");
    assert.equal(options.headers.Authorization, "Bearer synthetic-gcs-token");
    assert.equal(options.redirect, "error");
    if (options.method === "POST") {
      assert.equal(url.searchParams.get("ifGenerationMatch"), "0");
      const name = url.searchParams.get("name");
      assert.equal(
        options.headers["Content-Type"],
        name.startsWith("deletion-receipts/")
          ? "application/json"
          : "image/webp",
      );
      if (objects.has(name)) return new Response(null, { status: 412 });
      objects.set(name, options.body);
      return Response.json({});
    }
    if (url.searchParams.has("prefix")) {
      assert.equal(url.searchParams.get("maxResults"), "32");
      const names = wrongPrefix
        ? [otherKey]
        : [...objects.keys()].filter((name) =>
            name.startsWith(url.searchParams.get("prefix")),
          );
      return Response.json({
        items: names.map((name) => ({ name })),
        ...(nextPage ? { nextPageToken: "more" } : {}),
      });
    }
    const object = decodeURIComponent(url.pathname.split("/o/")[1]);
    if (options.method === "DELETE")
      return new Response(null, { status: objects.delete(object) ? 204 : 404 });
    return objects.has(object)
      ? new Response(objects.get(object))
      : new Response(null, { status: 404 });
  });
  const photo = Buffer.from("synthetic image");
  await storage.put(key, photo);
  assert.deepEqual(await storage.read(key), new Uint8Array(photo));
  assert.equal(await storage.read(otherKey), undefined);
  await storage.put(otherKey, photo);
  wrongPrefix = true;
  await assert.rejects(
    storage.purgePlayer(owner),
    (error) => error.status === 503,
  );
  assert.ok(objects.has(otherKey));
  wrongPrefix = false;
  nextPage = true;
  assert.equal(await storage.purgePlayer(owner), false);
  nextPage = false;
  assert.equal(await storage.purgePlayer(owner), true);
  assert.equal(objects.has(key), false);
  assert.equal(objects.has(otherKey), true);
  await storage.delete(key);
  const receipt = {
    jobId: randomUUID(),
    playerId: owner,
    firebaseUid: "fixture-uid",
    acceptedAt: Date.now(),
    handoffs: "[]",
  };
  await storage.recordDeletion(receipt);
  await storage.recordDeletion(receipt);
  await assert.rejects(
    storage.recordDeletion({ ...receipt, firebaseUid: "different-uid" }),
    (error) => error.status === 503,
  );
  await storage.purgePlayer(owner);
  assert.ok(objects.has(`deletion-receipts/${receipt.jobId}.json`));
  await assert.rejects(
    storage.put("unexpected", photo),
    (error) => error.status === 503,
  );
});
