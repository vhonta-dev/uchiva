import assert from "node:assert/strict";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AccountDeletionService } from "../apps/backend/dist/account-deletion/account-deletion.service.js";
import { AccountDeletionDao } from "../apps/backend/dist/account-deletion/persistence/account-deletion.dao.js";
import { apiError, apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { AvatarStorage } from "../apps/backend/dist/infrastructure/avatars/avatar-storage.client.js";
import { FirebaseIdentityService } from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";
import { SessionBootstrapService } from "../apps/backend/dist/sessions/session-bootstrap.service.js";
import {
  fixtureSessions,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("Firebase deletion fences profile-less and pending applicants, retries receipts and removes only the recorded UID", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  const registered = testIdentity("approved@example.test");
  const unlinked = { ...registered, uid: "other-firebase-uid" };
  const applicant = testIdentity("applicant@example.test");
  const owner = testIdentity("owner@example.test");
  const proofs = {
    registered,
    unlinked,
    applicant,
    owner,
    stale: { ...applicant, authenticatedAt: 1 },
  };
  const deleted = new Set();
  const attempts = [];
  let loseDeleteResponse = true;
  t.mock.method(app.get(FirebaseIdentityService), "verify", async (token) => {
    if (!proofs[token])
      throw apiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    return proofs[token];
  });
  t.mock.method(app.get(FirebaseIdentityService), "deleteUser", async (uid) => {
    attempts.push(uid);
    if (deleted.has(uid)) return;
    deleted.add(uid);
    if (loseDeleteResponse) {
      loseDeleteResponse = false;
      throw new Error("Synthetic lost successful provider response");
    }
  });
  const previousOwner = process.env.UCHIVA_OWNER_FIREBASE_UID;
  process.env.UCHIVA_OWNER_FIREBASE_UID = owner.uid;
  t.after(() => {
    if (previousOwner === undefined)
      delete process.env.UCHIVA_OWNER_FIREBASE_UID;
    else process.env.UCHIVA_OWNER_FIREBASE_UID = previousOwner;
  });
  const storage = app.get(AvatarStorage);
  let receiptUnavailable = true;
  const receipts = new Map();
  t.mock.method(storage, "recordDeletion", async (receipt) => {
    if (receiptUnavailable)
      throw apiError(503, "AVATAR_STORAGE_UNAVAILABLE", "Unavailable");
    const saved = receipts.get(receipt.jobId);
    const record = {
      jobId: receipt.jobId,
      playerId: receipt.playerId,
      firebaseUid: receipt.firebaseUid,
      acceptedAt: receipt.acceptedAt,
      handoffs: receipt.handoffs,
    };
    if (saved) assert.deepEqual(saved, record);
    else receipts.set(receipt.jobId, record);
  });
  t.mock.method(storage, "purgePlayer", async () => true);
  await app.listen(0, "127.0.0.1");
  const fixture = fixtureSessions(app, database);
  const registeredProfile = await fixture.registerApproved(
    registered.email,
    "Approved Player",
  );
  await fixture.registerApproved(owner.email, "Owner");
  const service = app.get(AccountDeletionService);
  const bootstrap = app.get(SessionBootstrapService);
  const request = await bootstrap.bootstrapFirebase(applicant);
  const pending = await bootstrap.firebaseRegistration(
    request.registrationToken,
    "Applicant",
  );
  const send = async (path, token, body, status) => {
    const response = await fetch(`${await app.getUrl()}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  };
  const confirm = (playerId) => ({ playerId, confirmed: true, handoffs: [] });
  assert.equal(
    (await send("me/deletion", "unlinked", undefined, 200)).player,
    null,
  );
  await send(
    "me/deletion",
    "unlinked",
    confirm(registeredProfile.player.id),
    409,
  );
  await send("me/deletion", "stale", confirm(pending.player.id), 401);
  await send("me/deletion", "unlinked", confirm(null), 503);
  assert.equal(receipts.size, 0);
  assert.equal(
    (await send("me/deletion", "unlinked", undefined, 200)).status,
    "queued",
  );
  await assert.rejects(
    bootstrap.bootstrapFirebase(unlinked),
    (error) => error.status === 403,
  );
  await service.runScheduled();
  assert.equal(deleted.size, 0);
  receiptUnavailable = false;
  await send("me/deletion", "unlinked", confirm(null), 202);
  assert.equal(receipts.size, 1);
  await database.prepare("UPDATE account_deletions SET available_at=0").run();
  // Cross-worker claims remain exclusive even with a second scheduler.
  const dao = app.get(AccountDeletionDao);
  const claims = await Promise.all([
    dao.claim(Date.now()),
    dao.claim(Date.now()),
  ]);
  assert.equal(claims.filter(Boolean).length, 1);
  await dao.release(claims.find(Boolean), Date.now(), false);
  await service.runScheduled();
  assert.ok(deleted.has(unlinked.uid));
  assert.equal(
    await database
      .prepare("SELECT count(*) AS total FROM account_deletions")
      .first("total"),
    1,
  );
  await database.prepare("UPDATE account_deletions SET available_at=0").run();
  await service.runScheduled();
  assert.deepEqual(attempts, [unlinked.uid, unlinked.uid]);
  assert.equal(
    await database
      .prepare("SELECT count(*) AS total FROM account_deletions")
      .first("total"),
    0,
  );
  await assert.rejects(
    bootstrap.bootstrapFirebase(unlinked),
    (error) => error.status === 403,
  );
  assert.equal(
    (await bootstrap.bootstrapFirebase(registered)).player.id,
    registeredProfile.player.id,
  );
  await send(
    "admin/deletion",
    "registered",
    { ...confirm(pending.player.id), verifiedOwnership: true },
    403,
  );
  await send(
    "admin/deletion",
    "owner",
    { ...confirm(pending.player.id), verifiedOwnership: false },
    400,
  );
  await send(
    "admin/deletion",
    "owner",
    { ...confirm(pending.player.id), verifiedOwnership: true },
    202,
  );
  await assert.rejects(
    bootstrap.firebaseRegistrationProfile(pending.registrationToken),
    (error) => error.status === 401,
  );
  await service.runScheduled();
  assert.ok(deleted.has(applicant.uid));
  assert.equal(
    await database
      .prepare("SELECT id FROM players WHERE id=?")
      .bind(pending.player.id)
      .first(),
    null,
  );
  assert.equal(
    (await bootstrap.bootstrapFirebase(registered)).player.id,
    registeredProfile.player.id,
  );
});
