import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { NestFactory } from "@nestjs/core";
import sharp from "sharp";
import { AccountDeletionService } from "../apps/backend/dist/account-deletion/account-deletion.service.js";
import { AccountDeletionDao } from "../apps/backend/dist/account-deletion/persistence/account-deletion.dao.js";
import { runHousekeeping } from "../apps/backend/dist/account-deletion/run-housekeeping.js";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { CompetitionEventsService } from "../apps/backend/dist/competitions/competition-events.service.js";
import { AvatarStorage } from "../apps/backend/dist/infrastructure/avatars/avatar-storage.client.js";
import { Database } from "../apps/backend/dist/infrastructure/database/database.js";
import { FirebaseIdentityService } from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";
import { AvatarsService } from "../apps/backend/dist/players/avatars.service.js";
import {
  fixtureSessions,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import {
  fixtureAvatarStore,
  memoryObjectStore,
} from "./avatar-store.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("avatar endpoint serves immutable Cache-Control, ETag 304, and bounded LRU cache hits without GCS reads", async (t) => {
  const database = await postgresTestDatabase(t);
  const bucket = memoryObjectStore();
  testApplicationKeys(t);

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.useBodyParser("raw", { type: "application/octet-stream", limit: "5mb" });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);

  let gcsReads = 0;
  fixtureAvatarStore(t, app, bucket);
  const storage = app.get(AvatarStorage);
  const originalRead = storage.read.bind(storage);
  t.mock.method(storage, "read", async (key) => {
    gcsReads++;
    return originalRead(key);
  });

  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, database);

  const alice = await auth.registerApproved(
    "alice-cache@example.test",
    "Alice",
  );
  const bob = await auth.registerApproved("bob-cache@example.test", "Bob");

  const png = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: 22, g: 120, b: 200, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const upload = await fetch(`${url}/api/me/avatar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      Authorization: `Bearer ${await auth.bearer("alice-cache@example.test")}`,
    },
    body: png,
  });
  assert.equal(upload.status, 201);
  const avatarUrl = (await upload.json()).player.avatarUrl;

  const bobToken = await auth.bearer("bob-cache@example.test");
  // First read hits the cache populated on upload -> 0 GCS reads.
  const first = await fetch(`${url}${avatarUrl}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(first.status, 200);
  assert.equal(
    first.headers.get("cache-control"),
    "private, max-age=31536000, immutable",
  );
  const etag = first.headers.get("etag");
  assert.ok(etag?.startsWith('"') && etag.endsWith('"'));
  assert.equal(gcsReads, 0);

  // Evict LRU entry and verify cold miss fetches once from GCS, then warms cache.
  const avatars = app.get(AvatarsService);
  avatars.cache.delete(
    avatarUrl.replace("/api/players/", "").replace("/avatar/", "/"),
  );
  const cold = await fetch(`${url}${avatarUrl}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(cold.status, 200);
  assert.equal(gcsReads, 1);

  const warm = await fetch(`${url}${avatarUrl}`, {
    headers: { Authorization: `Bearer ${bobToken}` },
  });
  assert.equal(warm.status, 200);
  assert.equal(gcsReads, 1);

  // Conditional request returns 304 Not Modified without hitting GCS.
  const notModified = await fetch(`${url}${avatarUrl}`, {
    headers: {
      Authorization: `Bearer ${bobToken}`,
      "If-None-Match": etag,
    },
  });
  assert.equal(notModified.status, 304);
  assert.equal(
    notModified.headers.get("cache-control"),
    "private, max-age=31536000, immutable",
  );
  assert.equal(notModified.headers.get("etag"), etag);
  assert.equal(await notModified.text(), "");
  assert.equal(gcsReads, 1);

  // Removing the avatar immediately returns 404 even when If-None-Match matches.
  const removed = await fetch(`${url}/api/me/avatar/remove`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await auth.bearer("alice-cache@example.test")}`,
    },
    body: "{}",
  });
  assert.equal(removed.status, 201);
  assert.equal(alice.player.id.length, 36);
  assert.equal(bob.player.id.length, 36);
  const stale = await fetch(`${url}${avatarUrl}`, {
    headers: {
      Authorization: `Bearer ${bobToken}`,
      "If-None-Match": etag,
    },
  });
  assert.equal(stale.status, 404);
});

test("CompetitionEventsService handles TCP backpressure via drain instead of dropping the subscriber", async (t) => {
  const database = await postgresTestDatabase(t);
  const events = new CompetitionEventsService();
  database.onCleanup(() => events.onModuleDestroy());
  await events.onModuleInit();

  class BackpressureStream extends EventEmitter {
    frames = [];
    ended = false;
    destroyed = false;
    blockNext = false;
    setHeader() {}
    write(frame) {
      this.frames.push(frame);
      if (this.blockNext) {
        this.blockNext = false;
        return false;
      }
      return true;
    }
    end() {
      this.ended = true;
      this.emit("close");
    }
  }

  const stream = new BackpressureStream();
  stream.blockNext = true;
  let projection = { revision: 0, fingerprint: "initial" };
  events.subscribe("comp-bp", stream, Math.floor(Date.now() / 1000) + 3600, {
    sessionId: "fixture",
    projection,
    read: async () => projection,
  });
  // First write ("ready") returned false -> stream must stay open waiting for drain!
  assert.equal(stream.ended, false);
  assert.equal(stream.frames.length, 1);

  // Two notifications arrive while backpressured -> coalesced to latest revision.
  projection = { revision: 10, fingerprint: "first change" };
  await database
    .prepare(
      `SELECT pg_notify('uchiva_competition_revision', '{"id":"comp-bp","revision":10}')`,
    )
    .run();
  projection = { revision: 11, fingerprint: "second change" };
  await database
    .prepare(
      `SELECT pg_notify('uchiva_competition_revision', '{"id":"comp-bp","revision":11}')`,
    )
    .run();
  await delay(100);
  assert.equal(stream.ended, false);
  assert.equal(stream.frames.length, 1);

  stream.emit("drain");
  assert.equal(stream.ended, false);
  assert.equal(stream.frames.length, 2);
  assert.equal(
    stream.frames[1],
    'event: competition-changed\ndata: {"revision":11}\n\n',
  );
  stream.end();
});

test("runHousekeeping drains due deletions, expired tombstones, expired/revoked auth rows, and eligible retired avatars", async (t) => {
  const database = await postgresTestDatabase(t);
  const bucket = memoryObjectStore();
  testApplicationKeys(t);

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  fixtureAvatarStore(t, app, bucket);
  const deletedUids = new Set();
  t.mock.method(app.get(FirebaseIdentityService), "deleteUser", async (uid) => {
    deletedUids.add(uid);
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const nowMs = Date.now();
  const createdAt = "2026-01-01T00:00:00.000Z";
  const activePlayer = randomUUID();
  const departedPlayer = randomUUID();
  const departedUid = testIdentity("departed-hk@example.test").uid;
  const activeUid = testIdentity("active-hk@example.test").uid;

  for (const [id, email, uid] of [
    [activePlayer, "active-hk@example.test", activeUid],
    [departedPlayer, "departed-hk@example.test", departedUid],
  ]) {
    await database
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at, firebase_uid) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(id, email, email, createdAt, uid)
      .run();
  }

  // 1. Due account deletion + player avatar in GCS.
  const departedPhoto = `${departedPlayer}/${randomUUID()}.webp`;
  await bucket.put(departedPhoto, Buffer.from("webp"));
  await database
    .prepare(
      "INSERT INTO account_deletions (job_id, player_id, firebase_uid, handoffs, accepted_at, available_at) VALUES (?, ?, ?, '[]', ?, 0)",
    )
    .bind(randomUUID(), departedPlayer, departedUid, nowMs)
    .run();

  // 2. Expired + active Firebase deletion tombstones.
  await database
    .prepare(
      "INSERT INTO firebase_deletion_tombstones (firebase_uid, expires_at) VALUES (?, ?), (?, ?)",
    )
    .bind("expired-uid", nowMs - 1000, "fresh-uid", nowMs + 600_000)
    .run();

  // 3. Expired, revoked, and active sessions + watch_readiness + grants + recoveries.
  const activeSession = randomUUID();
  const expiredSession = randomUUID();
  const revokedSession = randomUUID();
  await database
    .prepare(
      `INSERT INTO application_sessions (id, player_id, refresh_digest, issued_at, expires_at, revoked_at, firebase_uid)
       VALUES (?, ?, 'd1', ?, ?, NULL, ?), (?, ?, 'd2', ?, ?, NULL, ?), (?, ?, 'd3', ?, ?, ?, ?)`,
    )
    .bind(
      activeSession,
      activePlayer,
      nowSec - 100,
      nowSec + 3600,
      activeUid,
      expiredSession,
      activePlayer,
      nowSec - 7200,
      nowSec - 10,
      activeUid,
      revokedSession,
      activePlayer,
      nowSec - 100,
      nowSec + 3600,
      nowSec - 5,
      activeUid,
    )
    .run();
  await database
    .prepare(
      "INSERT INTO watch_readiness (session_id, expires_at) VALUES (?, ?)",
    )
    .bind(activeSession, nowSec - 1)
    .run();
  await database
    .prepare(
      "INSERT INTO application_registration_grants (digest, email, expires_at, firebase_uid) VALUES ('g-exp', 'exp@example.test', ?, 'u1'), ('g-ok', 'ok@example.test', ?, 'u2')",
    )
    .bind(nowSec - 1, nowSec + 300)
    .run();
  await database
    .prepare(
      "INSERT INTO application_session_recoveries (session_id, operation_id, previous_digest, successor_digest, encrypted_successor, expires_at) VALUES (?, ?, 'p', 's', 'enc', ?)",
    )
    .bind(activeSession, randomUUID(), nowSec - 1)
    .run();

  // 4. Eligible retired avatar + future-eligible avatar in avatar_cleanup.
  const retiredEligible = `${activePlayer}/${randomUUID()}.webp`;
  const retiredFuture = `${activePlayer}/${randomUUID()}.webp`;
  await bucket.put(retiredEligible, Buffer.from("old"));
  await bucket.put(retiredFuture, Buffer.from("later"));
  await database
    .prepare(
      "INSERT INTO avatar_cleanup (object_key, eligible_at) VALUES (?, ?), (?, ?)",
    )
    .bind(
      retiredEligible,
      new Date(nowMs - 60_000).toISOString(),
      retiredFuture,
      new Date(nowMs + 3_600_000).toISOString(),
    )
    .run();

  const summary = await runHousekeeping({
    database: app.get(Database),
    deletionDao: app.get(AccountDeletionDao),
    deletionService: app.get(AccountDeletionService),
    avatarsService: app.get(AvatarsService),
  });

  assert.equal(summary.deletionPasses, 1);
  assert.ok(deletedUids.has(departedUid));
  assert.equal(
    await database
      .prepare("SELECT id FROM players WHERE id = ?")
      .bind(departedPlayer)
      .first(),
    null,
  );
  assert.equal(await bucket.head(departedPhoto), null);

  assert.equal(summary.tombstonesPruned, 1);
  assert.equal(
    await database
      .prepare(
        "SELECT firebase_uid FROM firebase_deletion_tombstones WHERE firebase_uid = 'fresh-uid'",
      )
      .first("firebase_uid"),
    "fresh-uid",
  );

  assert.equal(summary.expiredSessionsPruned, 2);
  assert.equal(summary.expiredWatchReadinessPruned, 1);
  assert.equal(summary.expiredGrantsPruned, 1);
  assert.equal(summary.expiredRecoveriesPruned, 1);
  assert.equal(
    await database
      .prepare("SELECT id FROM application_sessions WHERE id = ?")
      .bind(activeSession)
      .first("id"),
    activeSession,
  );

  assert.equal(summary.avatarsPurged, 1);
  assert.equal(await bucket.head(retiredEligible), null);
  assert.ok(await bucket.head(retiredFuture));
});
