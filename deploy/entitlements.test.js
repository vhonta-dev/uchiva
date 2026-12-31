import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { sql } from "kysely";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { EntitlementsDao } from "../apps/backend/dist/entitlements/persistence/entitlements.dao.js";
import { migrationRunner } from "../apps/backend/dist/infrastructure/database/migrate.js";
import { createPostgresDatabase } from "../apps/backend/dist/infrastructure/database/postgres.js";
import {
  firebaseProof,
  fixtureSessions,
  syntheticFirebase,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import {
  postgresFixture,
  postgresTestDatabase,
} from "./postgres.test-support.js";

test("entitlement migration preserves existing accounts and competitions without a per-account Free assignment", async (t) => {
  const fixture = await postgresFixture(t);
  const migration = createPostgresDatabase("migration", fixture.migration);
  const runtime = createPostgresDatabase("runtime", fixture.runtime);
  fixture.onCleanup(() => migration.destroy());
  fixture.onCleanup(() => runtime.destroy());
  const previous = await migrationRunner(migration).migrateTo(
    "0008-native-uuid-keys",
  );
  assert.ifError(previous.error);
  const playerId = randomUUID();
  const competitionId = randomUUID();
  await sql`INSERT INTO players (id,email,display_name,created_at)
    VALUES (${playerId},'existing@example.test','Existing','2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );
  await sql`INSERT INTO competitions (id,organizer_id,name,created_at)
    VALUES (${competitionId},${playerId},'Existing competition','2026-01-01T00:00:00.000Z')`.execute(
    runtime,
  );

  const applied =
    await migrationRunner(migration).migrateTo("0009-entitlements");
  assert.ifError(applied.error);
  assert.deepEqual(
    (applied.results ?? []).map(({ migrationName }) => migrationName),
    ["0009-entitlements"],
  );
  assert.deepEqual(
    (await sql`SELECT id, approval_status FROM players`.execute(runtime)).rows,
    [{ id: playerId, approval_status: "approved" }],
  );
  assert.deepEqual(
    (await sql`SELECT id, organizer_id FROM competitions`.execute(runtime))
      .rows,
    [{ id: competitionId, organizer_id: playerId }],
  );
  assert.deepEqual(
    (
      await sql`SELECT pg_typeof(id)::text AS id_type FROM players WHERE id = ${playerId}`.execute(
        runtime,
      )
    ).rows,
    [{ id_type: "uuid" }],
  );
  assert.deepEqual(
    (await sql`SELECT * FROM player_tier_assignments`.execute(runtime)).rows,
    [],
  );
  assert.deepEqual(
    (
      await sql`
      SELECT tier.key AS tier_key, capability.key AS capability_key
      FROM tier_capabilities AS link
      JOIN entitlement_tiers AS tier ON tier.id = link.tier_id
      JOIN capabilities AS capability ON capability.id = link.capability_id
    `.execute(runtime)
    ).rows,
    [{ tier_key: "free", capability_key: "analytics.head_to_head" }],
  );
  const { rows } = await sql`
    SELECT table_name, column_name, udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('capabilities', 'entitlement_tiers', 'tier_capabilities', 'player_tier_assignments', 'entitlement_audit')
      AND (column_name = 'id' OR column_name LIKE '%_id' OR column_name = 'action')
  `.execute(runtime);
  assert.deepEqual(
    rows.filter(({ column_name }) => column_name === "action"),
    [
      {
        table_name: "entitlement_audit",
        column_name: "action",
        udt_name: "entitlement_audit_action",
      },
    ],
  );
  const ids = rows.filter(({ column_name }) => column_name !== "action");
  assert.equal(ids.length, 11);
  assert.ok(ids.every(({ udt_name }) => udt_name === "uuid"));
});

test("owner administration changes backend grants atomically and preserves approved Free access", async (t) => {
  const db = await postgresTestDatabase(t);
  testApplicationKeys(t);
  const ownerEmail = "owner-entitlements@example.test";
  const playerEmail = "player-entitlements@example.test";
  const pendingEmail = "pending-entitlements@example.test";
  const previousOwner = process.env.UCHIVA_OWNER_FIREBASE_UID;
  process.env.UCHIVA_OWNER_FIREBASE_UID = testIdentity(ownerEmail).uid;
  t.after(() => {
    if (previousOwner === undefined)
      delete process.env.UCHIVA_OWNER_FIREBASE_UID;
    else process.env.UCHIVA_OWNER_FIREBASE_UID = previousOwner;
  });
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  db.onCleanup(() => app.close());
  syntheticFirebase(t, app);
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, db);
  const { player: owner } = await auth.registerApproved(ownerEmail, "Owner");
  const { player } = await auth.registerApproved(playerEmail, "Player");
  const ownerToken = await auth.bearer(ownerEmail);
  const playerToken = await auth.bearer(playerEmail);
  const dao = app.get(EntitlementsDao);
  const admin = "admin/entitlements";

  async function request(
    path,
    { method = "GET", data, token = ownerToken, cookie, status = 200 } = {},
  ) {
    const response = await fetch(`${url}/api/${path}`, {
      method,
      headers: {
        ...(cookie
          ? { Cookie: `__Host-uchiva-access=${token}` }
          : { Authorization: `Bearer ${token}` }),
        ...(data !== undefined && { "Content-Type": "application/json" }),
        "X-Uchiva-Tier": "plus",
      },
      ...(data !== undefined && { body: JSON.stringify(data) }),
    });
    const body = await response.json();
    assert.equal(
      response.status,
      status,
      `${method} ${path}: ${JSON.stringify(body)}`,
    );
    return body;
  }
  const put = (path, data, status) =>
    request(`${admin}/${path}`, { method: "PUT", data, status });
  const remove = (path, status) =>
    request(`${admin}/${path}`, { method: "DELETE", status });

  assert.equal(await dao.grants(player.id, "analytics.head_to_head"), true);
  assert.equal(await dao.grants(player.id, "unknown"), false);
  assert.deepEqual(await request("stats/opponents", { token: playerToken }), {
    opponents: [],
  });
  assert.deepEqual(
    await request("stats/opponents", { token: playerToken, cookie: true }),
    { opponents: [] },
  );
  await request(admin, { token: playerToken, status: 403 });
  await request(`${admin}/tiers/plus`, {
    method: "PUT",
    data: { name: "Plus" },
    token: playerToken,
    status: 403,
  });
  assert.equal(
    (await remove("tiers/free/capabilities/analytics.head_to_head", 409)).code,
    "FREE_CAPABILITY_REQUIRED",
  );
  assert.equal(
    (await put("tiers/free/capabilities/analytics.unknown", undefined, 404))
      .code,
    "ENTITLEMENT_NOT_FOUND",
  );

  assert.deepEqual(
    await put("capabilities/analytics.advanced", {
      name: "Advanced analytics",
    }),
    { changed: true },
  );
  assert.deepEqual(
    await put("capabilities/analytics.advanced", {
      name: " Advanced analytics ",
    }),
    { changed: false },
  );
  await db.migration(
    "ALTER TABLE entitlement_audit ADD CONSTRAINT test_audit_failure CHECK (action <> 'save_capability') NOT VALID",
  );
  assert.equal(
    (await put("capabilities/test_rollback", { name: "Rollback" }, 503)).code,
    "DATABASE_UNAVAILABLE",
  );
  assert.equal(
    await db
      .prepare("SELECT key FROM capabilities WHERE key = 'test_rollback'")
      .first(),
    null,
  );
  await db.migration(
    "ALTER TABLE entitlement_audit DROP CONSTRAINT test_audit_failure",
  );

  for (const tier of ["plus", "preview"]) {
    await put(`tiers/${tier}`, { name: tier === "plus" ? "Plus" : "Preview" });
    await put(`tiers/${tier}/capabilities/analytics.advanced`);
    await put(`players/${player.id}/tiers/${tier}`, { expiresAt: null });
  }
  await put("capabilities/sport.tennis", { name: "Tennis" });
  await put("tiers/plus/capabilities/sport.tennis");
  assert.equal(await dao.grants(player.id, "sport.tennis"), true);
  await remove("tiers/plus/capabilities/sport.tennis");
  assert.equal(await dao.grants(player.id, "sport.tennis"), false);
  const catalog = await request(admin);
  assert.deepEqual(
    catalog.tiers.find(({ key }) => key === "plus").capabilityKeys,
    ["analytics.advanced"],
  );
  assert.deepEqual(await put(`players/${player.id}/tiers/plus`, {}), {
    changed: false,
  });
  assert.equal(await dao.grants(player.id, "analytics.advanced"), true);

  assert.deepEqual(await put("tiers/free", { name: "Community" }), {
    changed: true,
  });
  assert.equal(await dao.grants(player.id, "analytics.head_to_head"), true);

  const plusAssignment = `players/${player.id}/tiers/plus`;
  const previewAssignment = `players/${player.id}/tiers/preview`;
  assert.equal(
    (await put(plusAssignment, { expiresAt: "tomorrow" }, 400)).code,
    "INVALID_INPUT",
  );
  await put(plusAssignment, { expiresAt: "2000-01-01T00:00:00Z" });
  await remove(previewAssignment);
  assert.equal(await dao.grants(player.id, "analytics.advanced"), false);
  await put(plusAssignment, { expiresAt: "2099-01-01T00:00:00+01:00" });
  await put(previewAssignment, {});
  await remove(plusAssignment);
  assert.equal(await dao.grants(player.id, "analytics.advanced"), true);
  assert.deepEqual(await remove(plusAssignment), { changed: false });
  await remove(previewAssignment);
  assert.equal(await dao.grants(player.id, "analytics.advanced"), false);
  assert.deepEqual(
    (await request(`${admin}/players/${player.id}/tiers`)).assignments.map(
      ({ tierKey }) => tierKey,
    ),
    ["plus", "preview"],
  );
  assert.equal(
    await db
      .prepare(
        `SELECT count(*) AS total FROM entitlement_audit AS audit
         JOIN capabilities AS capability ON capability.id = audit.capability_id
         WHERE audit.action = 'save_capability' AND capability.key = 'analytics.advanced'`,
      )
      .first("total"),
    1,
  );

  await db
    .prepare(
      "INSERT INTO players(id,email,display_name,created_at,firebase_uid,approval_status) VALUES(?,?,?,?,?,'pending')",
    )
    .bind(
      randomUUID(),
      pendingEmail,
      "Pending",
      new Date().toISOString(),
      testIdentity(pendingEmail).uid,
    )
    .run();
  const pending = await request("session/bootstrap", {
    method: "POST",
    token: firebaseProof(pendingEmail),
  });
  assert.equal(pending.approvalStatus, "pending");
  await put(`players/${pending.player.id}/tiers/plus`, {});
  await request("stats/opponents", {
    token: pending.registrationToken,
    status: 401,
  });
  await request("stats/summary", {
    token: pending.registrationToken,
    status: 401,
  });
  assert.deepEqual(await request("stats/summary", { token: playerToken }), {
    wins: 0,
    losses: 0,
    totalGames: 0,
    winRate: null,
    currentStreak: null,
    recentForm: [],
  });
  await put(`players/${player.id}/tiers/plus`, {});
  const { player: opponent } = await auth.registerApproved(
    "opponent-entitlements@example.test",
    "Opponent",
  );
  const competition = await request("competitions", {
    method: "POST",
    data: { name: "Free competition", playerIds: [owner.id, opponent.id] },
    status: 201,
  });
  const game = await request(`competitions/${competition.id}/games`, {
    method: "POST",
    data: { firstPlayerId: owner.id, secondPlayerId: opponent.id, target: 11 },
    status: 201,
  });
  await request(`competitions/${competition.id}/games/${game.id}/points`, {
    method: "POST",
    data: { playerId: owner.id, actionId: randomUUID() },
    token: playerToken,
    status: 404,
  });
  await request(`admin/players/${player.id}/approval`, {
    method: "POST",
    data: { status: "suspended" },
  });
  for (const path of [
    "stats/summary",
    "stats/opponents",
    `stats/head-to-head?opponentId=${owner.id}`,
    `stats/head-to-head/games?opponentId=${owner.id}&before=${randomUUID()}`,
  ]) {
    await request(path, { token: playerToken, status: 401 });
  }
});
