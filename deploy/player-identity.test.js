import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { apiError, apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { Database } from "../apps/backend/dist/infrastructure/database/database.js";
import { FirebaseIdentityService } from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";
import { PlayerIdentityDao } from "../apps/backend/dist/players/persistence/player-identity.dao.js";
import { PlayerApprovalService } from "../apps/backend/dist/players/player-approval.service.js";
import { PlayersService } from "../apps/backend/dist/players/players.service.js";
import { issueAccessToken } from "../apps/backend/dist/sessions/access-token.js";
import { ApplicationSessionsService } from "../apps/backend/dist/sessions/application-sessions.service.js";
import { SessionsDao } from "../apps/backend/dist/sessions/persistence/sessions.dao.js";
import { SessionBootstrapService } from "../apps/backend/dist/sessions/session-bootstrap.service.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("Firebase identity linking preserves approved legacy players and prevents competing links", async (t) => {
  const fixture = await postgresTestDatabase(t);
  const database = new Database();
  fixture.onCleanup(() => database.onApplicationShutdown());
  const dao = new PlayerIdentityDao(database);
  const legacy = randomUUID();
  const pending = randomUUID();
  const createdAt = new Date().toISOString();
  for (const [id, email] of [
    [legacy, "legacy@example.test"],
    [pending, "deleted@example.test"],
  ]) {
    await fixture
      .prepare(
        "INSERT INTO players(id,email,display_name,created_at) VALUES(?,?,?,?)",
      )
      .bind(id, email, "Existing Player", createdAt)
      .run();
  }
  await fixture
    .prepare(
      "INSERT INTO account_deletions(player_id,handoffs,available_at) VALUES(?,'[]',0)",
    )
    .bind(pending)
    .run();
  const identity = (uid, email) => ({ uid, email, authenticatedAt: 1 });
  assert.equal(
    await dao.resolve(identity("apple-relay", "relay@example.test")),
    undefined,
  );
  const attempts = await Promise.allSettled([
    dao.resolve(identity("google-legacy", "legacy@example.test")),
    dao.resolve(identity("competing", "legacy@example.test")),
  ]);
  const success = attempts.find(({ status }) => status === "fulfilled");
  assert.equal(
    attempts.filter(({ status }) => status === "fulfilled").length,
    1,
  );
  assert.equal(success.value.id, legacy);
  assert.equal(success.value.approval_status, "approved");
  assert.equal(
    attempts.find(({ status }) => status === "rejected").reason.status,
    409,
  );
  const linkedUid = success.value.firebase_uid;
  assert.equal(
    (await dao.resolve(identity(linkedUid, "new-provider@example.test"))).id,
    legacy,
  );
  assert.equal((await dao.find(linkedUid)).email, "legacy@example.test");
  await assert.rejects(
    dao.resolve(identity("new-uid", "legacy@example.test")),
    (error) => error.status === 409,
  );
  await assert.rejects(
    dao.resolve(identity("pending-deletion", "deleted@example.test")),
    (error) => error.status === 403,
  );
  assert.equal(
    await fixture
      .prepare("SELECT firebase_uid FROM players WHERE id=?")
      .bind(pending)
      .first("firebase_uid"),
    null,
  );
});

test("new registrations start approved and the owner can still moderate accounts", async (t) => {
  const fixture = await postgresTestDatabase(t);
  const ownerId = randomUUID();
  const recoveredId = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const identity = (uid, email) => ({ uid, email, authenticatedAt: now });
  const owner = identity("owner-uid", "owner@example.test");
  const applicant = identity("applicant-uid", "applicant@example.test");
  const relay = identity("apple-relay", "relay@example.test");
  const playerId = randomUUID();
  await fixture
    .prepare(
      "INSERT INTO players(id,email,display_name,created_at,firebase_uid,approval_status) VALUES(?,?,?,?,?,'pending')",
    )
    .bind(
      playerId,
      applicant.email,
      "Applicant",
      new Date().toISOString(),
      applicant.uid,
    )
    .run();
  for (const [id, email] of [
    [ownerId, owner.email],
    [recoveredId, "legacy@example.test"],
  ]) {
    await fixture
      .prepare(
        "INSERT INTO players(id,email,display_name,created_at) VALUES(?,?,?,?)",
      )
      .bind(id, email, "Migrated Player", new Date().toISOString())
      .run();
  }
  const env = {
    UCHIVA_OWNER_FIREBASE_UID: owner.uid,
    APPLICATION_SESSION_KEY_ID: "approval-test",
    APPLICATION_SESSION_KEYS: JSON.stringify({
      "approval-test": randomBytes(32).toString("base64url"),
    }),
    APPLICATION_SESSION_RECOVERY_KEY: randomBytes(32).toString("base64url"),
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, env);
  fixture.onCleanup(() => {
    for (const name of Object.keys(env)) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  });
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  fixture.onCleanup(() => app.close());
  const bootstrap = app.get(SessionBootstrapService);
  const auth = app.get(ApplicationSessionsService);
  const sessions = app.get(SessionsDao);
  const approvals = app.get(PlayerApprovalService);
  const players = app.get(PlayersService);
  const bearer = ({ session, player, expiresAt }) =>
    issueAccessToken(
      { id: session, playerId: player.id, expiresAt },
      Math.floor(Date.now() / 1000),
    ).token;
  const ownerSession = await bootstrap.bootstrapFirebase(owner);
  assert.equal(ownerSession.player.id, ownerId);
  const principal = await auth.authorize(bearer(ownerSession));
  const request = await bootstrap.bootstrapFirebase(applicant);
  assert.equal(request.kind, "approval");
  const pending = await bootstrap.firebaseRegistration(
    request.registrationToken,
    "Applicant",
  );
  assert.equal(pending.approvalStatus, "pending");
  assert.equal(pending.player.id, playerId);
  assert.deepEqual(Object.keys(pending.player).sort(), [
    "displayName",
    "email",
    "id",
  ]);
  assert.equal(pending.player.email, applicant.email);
  const otherClient = await bootstrap.bootstrapFirebase(applicant);
  assert.equal(otherClient.kind, "approval");
  assert.equal(otherClient.player.id, playerId);
  assert.equal(
    (
      await bootstrap.firebaseRegistration(
        otherClient.registrationToken,
        "Duplicate",
      )
    ).player.id,
    playerId,
  );
  await assert.rejects(
    players.require(applicant.email),
    (error) => error.status === 403,
  );
  assert.deepEqual(await players.search(principal.player, "Applicant"), {
    players: [],
  });
  await assert.rejects(
    approvals.list(undefined),
    (error) => error.status === 403,
  );
  assert.equal(
    (await approvals.list(principal)).players[0].email,
    applicant.email,
  );
  await approvals.decide(principal, playerId, "rejected");
  assert.equal(
    (await bootstrap.bootstrapFirebase(applicant)).approvalStatus,
    "rejected",
  );
  await approvals.decide(principal, playerId, "approved");
  const established = await bootstrap.bootstrapFirebase(applicant);
  const applicantPrincipal = await auth.authorize(bearer(established));
  await assert.rejects(
    approvals.list(applicantPrincipal),
    (error) => error.status === 403,
  );
  await assert.rejects(
    approvals.decide(applicantPrincipal, ownerId, "suspended"),
    (error) => error.status === 403,
  );
  const next = await bootstrap.bootstrapFirebase(applicant);
  assert.equal(next.player.id, playerId);
  const competitionId = randomUUID();
  const gameId = randomUUID();
  await fixture
    .prepare(
      "INSERT INTO competitions(id,organizer_id,created_at,name) VALUES(?,?,?,'Approval history')",
    )
    .bind(competitionId, ownerId, new Date().toISOString())
    .run();
  await fixture
    .prepare("INSERT INTO competition_roster VALUES(?,?),(?,?)")
    .bind(competitionId, ownerId, competitionId, playerId)
    .run();
  await fixture
    .prepare(
      "INSERT INTO competition_games(id,competition_id,creator_id,first_player_id,second_player_id,target,created_at) VALUES(?,?,?,?,?,11,?)",
    )
    .bind(
      gameId,
      competitionId,
      ownerId,
      ownerId,
      playerId,
      new Date().toISOString(),
    )
    .run();
  await fixture
    .prepare("INSERT INTO watch_readiness(session_id,expires_at) VALUES(?,?)")
    .bind(established.session, now + 300)
    .run();
  await approvals.decide(principal, playerId, "suspended");
  assert.equal(
    await fixture
      .prepare("SELECT id FROM competition_games WHERE id=?")
      .bind(gameId)
      .first("id"),
    gameId,
  );
  await assert.rejects(
    auth.authorize(bearer(established)),
    (error) => error.status === 401,
  );
  assert.equal(
    await sessions.findActive(next.session, Math.floor(Date.now() / 1000)),
    undefined,
  );
  assert.equal(
    await fixture
      .prepare("SELECT session_id FROM watch_readiness WHERE session_id=?")
      .bind(established.session)
      .first(),
    null,
  );
  const suspended = await bootstrap.bootstrapFirebase(applicant);
  assert.equal(suspended.approvalStatus, "suspended");
  await approvals.decide(principal, playerId, "approved");
  assert.equal(
    (await bootstrap.firebaseRegistration(suspended.registrationToken)).kind,
    "session",
  );
  assert.equal(
    await fixture
      .prepare(
        "SELECT count(*) AS total FROM player_approval_decisions WHERE player_id=?",
      )
      .bind(playerId)
      .first("total"),
    4,
  );
  t.mock.method(app.get(FirebaseIdentityService), "lookup", async () => ({
    localId: relay.uid,
    email: relay.email,
    emailVerified: true,
  }));
  await assert.rejects(
    approvals.recover(principal, recoveredId, relay.uid, false),
    (error) => error.status === 400,
  );
  await approvals.recover(principal, recoveredId, relay.uid, true);
  assert.equal(
    (await bootstrap.bootstrapFirebase(relay)).player.id,
    recoveredId,
  );
  await assert.rejects(
    approvals.recover(principal, recoveredId, "other-uid", true),
    (error) => error.status === 409,
  );

  const newApplicant = identity("new-http-uid", "http@example.test");
  const webApplicant = identity("web-http-uid", "web@example.test");
  t.mock.method(app.get(FirebaseIdentityService), "verify", async (proof) => {
    if (proof === "owner-proof") return owner;
    if (proof === "applicant-proof") return applicant;
    if (proof === "new-proof") return newApplicant;
    if (proof === "web-proof") return webApplicant;
    throw apiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
  });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const http = (path, options) => fetch(`${url}/api/${path}`, options);
  const post = (path, token, body = {}, headers = {}) =>
    http(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const spoofed = {
    "X-Ping-Pong-Verified-Email": owner.email,
    "X-Ping-Pong-Require-App-Session": "0",
    "X-Ping-Pong-Session-Route": "bootstrap",
    "X-Ping-Pong-Account-Deletion-Job": "1",
    "Cf-Access-Jwt-Assertion": "legacy",
  };
  assert.equal((await http("health")).status, 200);
  for (const path of [
    "me",
    "players",
    "competitions",
    "stats/opponents",
    "admin/players",
  ]) {
    assert.equal((await http(path, { headers: spoofed })).status, 401);
  }
  assert.equal(
    (await post("internal/account-deletion", "invalid", {}, spoofed)).status,
    404,
  );
  assert.equal(
    (await post("session/bootstrap", "invalid", {}, spoofed)).status,
    401,
  );
  assert.equal((await post("session/access", "owner-proof")).status, 404);
  const native = await post("session/bootstrap", "owner-proof");
  assert.equal(native.status, 200);
  const nativeSession = await native.json();
  assert.equal(nativeSession.player.id, ownerId);
  assert.deepEqual(Object.keys(nativeSession.player).sort(), [
    "displayName",
    "email",
    "id",
  ]);
  assert.equal(nativeSession.player.email, owner.email);
  const legacySessionId = randomUUID();
  await fixture
    .prepare(
      "INSERT INTO application_sessions(id,player_id,refresh_digest,issued_at,expires_at) VALUES(?,?,?,?,?)",
    )
    .bind(legacySessionId, ownerId, "legacy-digest", now, now + 3600)
    .run();
  const legacy = issueAccessToken(
    { id: legacySessionId, playerId: ownerId, expiresAt: now + 3600 },
    now,
  );
  assert.equal(
    (await http("me", { headers: { Authorization: `Bearer ${legacy.token}` } }))
      .status,
    401,
  );
  assert.equal(
    (
      await http("admin/players", {
        headers: { Authorization: `Bearer ${nativeSession.access.token}` },
      })
    ).status,
    200,
  );
  const approvedApplicant = await (
    await post("session/bootstrap", "applicant-proof")
  ).json();
  assert.equal(
    (
      await http("admin/players", {
        headers: { Authorization: `Bearer ${approvedApplicant.access.token}` },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await post(
        `admin/players/${ownerId}/approval`,
        approvedApplicant.access.token,
        { status: "suspended" },
        spoofed,
      )
    ).status,
    403,
  );
  const registration = await (
    await post("session/bootstrap", "new-proof")
  ).json();
  assert.equal(registration.kind, "registration");
  assert.equal(registration.email, newApplicant.email);
  assert.equal(
    (
      await http("players", {
        headers: { Authorization: `Bearer ${registration.registrationToken}` },
      })
    ).status,
    401,
  );
  const signup = await post(
    "session/registration",
    registration.registrationToken,
    {
      displayName: "Native Player",
    },
  );
  assert.equal(signup.status, 200);
  const newSession = await signup.json();
  assert.equal(newSession.kind, "session");
  const newPlayerHeaders = {
    Authorization: `Bearer ${newSession.access.token}`,
  };
  assert.equal(
    (
      await post("players/search", newSession.access.token, {
        query: "Applicant",
      })
    ).status,
    200,
  );
  const legacyPlayers = await http("players", { headers: newPlayerHeaders });
  assert.equal(legacyPlayers.status, 200);
  assert.deepEqual(await legacyPlayers.json(), {
    players: [
      { id: newSession.player.id, displayName: newSession.player.displayName },
    ],
  });
  assert.equal(
    (await post("session/registration", registration.registrationToken)).status,
    401,
  );
  const reentered = await (await post("session/bootstrap", "new-proof")).json();
  assert.equal(reentered.kind, "session");
  assert.equal(reentered.player.id, newSession.player.id);
  assert.equal(
    (
      await post(
        `admin/players/${newSession.player.id}/approval`,
        nativeSession.access.token,
        { status: "suspended" },
      )
    ).status,
    200,
  );
  assert.equal(
    (await http("players", { headers: newPlayerHeaders })).status,
    401,
  );
  assert.equal(
    (
      await post("session/refresh", newSession.refresh, {
        operationId: randomUUID(),
      })
    ).status,
    401,
  );
  const blocked = await (await post("session/bootstrap", "new-proof")).json();
  assert.equal(blocked.kind, "approval");
  assert.equal(blocked.approvalStatus, "suspended");
  const retry = await (
    await post("session/registration", blocked.registrationToken, {
      displayName: "Duplicate",
    })
  ).json();
  assert.equal(retry.approvalStatus, "suspended");
  assert.equal(retry.player.id, newSession.player.id);

  const origin = "https://uchiva.vhonta.dev";
  const webBootstrap = await post(
    "session/bootstrap",
    "web-proof",
    {},
    { Origin: origin },
  );
  assert.equal(webBootstrap.status, 200);
  const webGrant = await webBootstrap.json();
  assert.equal(webGrant.kind, "registration");
  assert.ok(!("registrationToken" in webGrant));
  const registrationCookie = webBootstrap.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const web = await http("session/registration", {
    method: "POST",
    headers: {
      Cookie: registrationCookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ displayName: "Web Player" }),
  });
  assert.equal(web.status, 200);
  const webBody = await web.json();
  assert.equal(webBody.kind, "session");
  assert.ok(!("access" in webBody) && !("refresh" in webBody));
  assert.deepEqual(Object.keys(webBody.player).sort(), [
    "displayName",
    "email",
    "id",
  ]);
  assert.equal(webBody.player.email, webApplicant.email);
  const cookies = web.headers.getSetCookie();
  assert.ok(
    cookies.every((cookie) => /HttpOnly; Secure; SameSite=Lax/.test(cookie)),
  );
  const cookie = cookies.map((value) => value.split(";")[0]).join("; ");
  assert.equal((await http("me", { headers: { Cookie: cookie } })).status, 200);
  for (const headers of [
    { Cookie: cookie },
    { Cookie: cookie, Origin: "https://other.example.test" },
  ]) {
    const response = await http("me/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ displayName: "Ignored" }),
    });
    assert.equal(response.status, 403);
  }
  const renewed = await http("session/refresh", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ operationId: randomUUID() }),
  });
  assert.equal(renewed.status, 200);
  assert.ok(!("refresh" in (await renewed.json())));
  const updatedCookie = renewed.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const logout = await http("session/logout", {
    method: "POST",
    headers: { Cookie: updatedCookie, Origin: origin },
  });
  assert.equal(logout.status, 204);
  assert.equal((await http("me", { headers: { Cookie: cookie } })).status, 401);
});

test("admin player list sorts by approval status and registration date descending", async (t) => {
  const fixture = await postgresTestDatabase(t);
  const database = new Database();
  fixture.onCleanup(() => database.onApplicationShutdown());
  const dao = new PlayerIdentityDao(database);

  const accounts = [
    [
      "rejected-old@example.test",
      "Rejected Old",
      "2026-01-01T00:00:00.000Z",
      "rejected",
    ],
    [
      "approved-old@example.test",
      "Approved Old",
      "2026-01-02T00:00:00.000Z",
      "approved",
    ],
    [
      "suspended-old@example.test",
      "Suspended Old",
      "2026-01-03T00:00:00.000Z",
      "suspended",
    ],
    [
      "rejected-new@example.test",
      "Rejected New",
      "2026-01-05T00:00:00.000Z",
      "rejected",
    ],
    [
      "approved-new@example.test",
      "Approved New",
      "2026-01-06T00:00:00.000Z",
      "approved",
    ],
    [
      "suspended-new@example.test",
      "Suspended New",
      "2026-01-07T00:00:00.000Z",
      "suspended",
    ],
    [
      "pending-only@example.test",
      "Pending Only",
      "2026-01-04T00:00:00.000Z",
      "pending",
    ],
  ];
  for (const [email, displayName, createdAt, status] of accounts) {
    await fixture
      .prepare(
        "INSERT INTO players(id,email,display_name,created_at,approval_status) VALUES(?,?,?,?,?)",
      )
      .bind(randomUUID(), email, displayName, createdAt, status)
      .run();
  }

  const ordered = await dao.listApprovals();
  assert.deepEqual(
    ordered.map(({ email, approval_status, created_at }) => [
      email,
      approval_status,
      created_at,
    ]),
    [
      ["pending-only@example.test", "pending", "2026-01-04T00:00:00.000Z"],
      ["approved-new@example.test", "approved", "2026-01-06T00:00:00.000Z"],
      ["approved-old@example.test", "approved", "2026-01-02T00:00:00.000Z"],
      ["rejected-new@example.test", "rejected", "2026-01-05T00:00:00.000Z"],
      ["rejected-old@example.test", "rejected", "2026-01-01T00:00:00.000Z"],
      ["suspended-new@example.test", "suspended", "2026-01-07T00:00:00.000Z"],
      ["suspended-old@example.test", "suspended", "2026-01-03T00:00:00.000Z"],
    ],
  );
});
