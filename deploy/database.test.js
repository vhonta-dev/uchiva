import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  DummyDriver,
  Kysely,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  sql,
} from "kysely";
import { Miniflare } from "miniflare";
import {
  executeD1,
  executeD1Batch,
} from "../apps/backend/src/infrastructure/database/d1.client.ts";
import {
  firebaseProof,
  fixtureSessions,
  syntheticFirebase,
  testApplicationKeys,
  testIdentity,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

const queries = new Kysely({
  dialect: {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new SqliteIntrospector(db),
    createQueryCompiler: () => new SqliteQueryCompiler(),
  },
});

import { FirebaseIdentityService } from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";
import { PushClient } from "../apps/backend/dist/infrastructure/push.client.js";
import {
  fixtureAvatarStore,
  unavailablePhotoStore,
} from "./avatar-store.test-support.js";
import { subscribeCompetition } from "./competition-events.test-support.js";
import { d1Hostname, fetchD1 } from "./d1-gateway.js";
import {
  assertGameHistory,
  checkGameHistoryApi,
} from "./game-history.test-support.js";
import { fetchPrivateSite } from "./private-site.js";
import { createAnalyticsFixture } from "./stats.test-support.js";

function executeLocally(database, query) {
  return executeD1(query, async (url, options) => {
    assert.equal(url, `http://${d1Hostname}/query`);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, undefined);
    return fetchD1(new Request(url, options), database);
  });
}

function localBindings(t) {
  const local = new Miniflare({
    workers: [
      {
        config: {
          name: "uchiva-test",
          compatibilityDate: "2026-12-03",
          manifest: {
            mainModule: "test.mjs",
            modules: {
              "test.mjs": { type: "esm", contents: "export default {};" },
            },
          },
          env: {
            DB: { type: "d1", id: "uchiva-integration-test" },
            AVATARS: { type: "r2", name: "avatars-test" },
          },
          exports: {},
        },
      },
    ],
  });
  t.after(() => local.dispose());
  return local;
}

function openLocalDatabase(t) {
  return localBindings(t).getD1Database("DB");
}

test("backend sends compiled SQL to the private D1 query endpoint", async (t) => {
  const rows = await executeLocally(
    await openLocalDatabase(t),
    queries.selectNoFrom((eb) => eb.val(1).as("ready")).compile(),
  );
  assert.equal(rows[0].ready, 1);
});

test("D1 transport rejects wrong hosts, routes, methods, and payloads", async () => {
  const url = `http://${d1Hostname}/query`;
  assert.equal(
    (await fetchD1(new Request("https://uchiva.example.com/query"))).status,
    404,
  );
  assert.equal(
    (await fetchD1(new Request(`http://${d1Hostname}/health`))).status,
    404,
  );
  assert.equal((await fetchD1(new Request(url))).status, 405);
  const post = (body) =>
    new Request(url, { method: "POST", body: JSON.stringify(body) });
  assert.equal(
    (await fetchD1(post({ sql: "select ?", params: [{}] }))).status,
    400,
  );
  assert.equal(
    (await fetchD1(post({ sql: "select ?", params: [1] }))).status,
    503,
  );
  await assert.rejects(
    executeLocally(
      undefined,
      queries.selectNoFrom((eb) => eb.val(1).as("ready")).compile(),
    ),
    /request failed/,
  );
});

test("the migration enforces player identity and valid games", async (t) => {
  const database = await openLocalDatabase(t);
  await migrate(database);
  await checkMigrationAndOperations(database);
  const oldGames = await database.prepare("SELECT * FROM games").all();
  await migrate(database, "0002_competitions.sql");
  assert.deepEqual(
    (await database.prepare("SELECT * FROM games").all()).results,
    oldGames.results,
  );

  const first = oldGames.results[0].creator_player_id;
  const second = oldGames.results[0].opponent_player_id;
  await database
    .prepare(
      "INSERT INTO competitions (id, organizer_id, created_at) VALUES ('competition', ?, 'now')",
    )
    .bind(first)
    .run();
  await database
    .prepare("INSERT INTO competition_roster VALUES ('competition', ?)")
    .bind(first)
    .run();
  await assert.rejects(
    database.prepare("UPDATE competitions SET type = 'bracket'").run(),
    /CHECK/,
  );
  const insertGame = (opponent, target) =>
    database
      .prepare(
        "INSERT INTO competition_games (id, competition_id, creator_id, first_player_id, second_player_id, target, created_at) VALUES ('game', 'competition', ?, ?, ?, ?, 'now')",
      )
      .bind(first, first, opponent, target)
      .run();
  await assert.rejects(insertGame(second, 11), /FOREIGN KEY/);
  await assert.rejects(insertGame(first, 11), /CHECK/);
  await database
    .prepare("INSERT INTO competition_roster VALUES ('competition', ?)")
    .bind(second)
    .run();
  await assert.rejects(insertGame(second, 15), /CHECK/);
  await insertGame(second, 11);
  await assert.rejects(
    database.prepare("UPDATE competition_games SET first_score = 11").run(),
    /CHECK/,
  );
  await assert.rejects(
    database.prepare("UPDATE competition_games SET status = 'finished'").run(),
    /CHECK/,
  );
  await database.batch([
    database.prepare("UPDATE competition_games SET first_score = 1"),
    database
      .prepare(
        "INSERT INTO competition_point_actions VALUES ('game', 'point', ?)",
      )
      .bind(first),
    database
      .prepare(
        "INSERT INTO competitions (id, organizer_id, created_at, ended_at) VALUES ('ended', ?, 'now', 'later')",
      )
      .bind(first),
    database
      .prepare(
        "INSERT INTO competition_roster VALUES ('ended', ?), ('ended', ?)",
      )
      .bind(first, second),
    database
      .prepare(
        "INSERT INTO competition_games (id, competition_id, creator_id, first_player_id, second_player_id, target, created_at, first_score, status, winner_id) VALUES ('finished', 'ended', ?, ?, ?, 11, 'now', 11, 'finished', ?)",
      )
      .bind(first, first, second, first),
  ]);

  const snapshot = () =>
    database
      .batch([
        database.prepare("SELECT * FROM players ORDER BY id"),
        database.prepare(
          "SELECT id, type, organizer_id, created_at, ended_at FROM competitions ORDER BY id",
        ),
        database.prepare(
          "SELECT * FROM competition_roster ORDER BY competition_id, player_id",
        ),
        database.prepare("SELECT * FROM competition_games ORDER BY id"),
        database.prepare(
          "SELECT * FROM competition_point_actions ORDER BY game_id, action_id",
        ),
      ])
      .then((rows) => rows.map(({ results }) => results));
  const before = await snapshot();
  await migrate(database, "0003_require_competition_for_games.sql");
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(
    (
      await database
        .prepare("SELECT id, name FROM competitions ORDER BY id")
        .all()
    ).results,
    [
      { id: "competition", name: "Competition competition" },
      { id: "ended", name: "Competition ended" },
    ],
  );
  assert.deepEqual(
    (await database.prepare("PRAGMA foreign_key_check").all()).results,
    [],
  );
  await assert.rejects(
    database.prepare("SELECT * FROM games").all(),
    /no such table/,
  );
  await assert.rejects(
    database
      .prepare(
        "INSERT INTO competitions (id, organizer_id, created_at) VALUES ('missing-name', ?, 'now')",
      )
      .bind(first)
      .run(),
    /Competition name is required/,
  );
  for (const name of ["", " \t\n", "\u00a0"]) {
    await assert.rejects(
      database.prepare("UPDATE competitions SET name = ?").bind(name).run(),
      /Competition name is required/,
    );
  }
  await migrate(database, "0004_game_timing_and_avatars.sql");
  const preRevision = await snapshot();
  await migrate(database, "0005_player_friendships.sql");
  await migrate(database, "0006_competition_revision.sql");
  assert.deepEqual(await snapshot(), preRevision);
  const revision = () =>
    database
      .prepare("SELECT revision FROM competitions WHERE id = 'competition'")
      .first("revision");
  assert.equal(await revision(), 0);
  await assert.rejects(
    database.batch([
      database.prepare(
        "UPDATE competition_games SET first_score = 2 WHERE id = 'game'",
      ),
      database.prepare(
        "UPDATE competition_games SET first_score = -1 WHERE id = 'game'",
      ),
    ]),
    /CHECK/,
  );
  assert.equal(await revision(), 0);
  await database
    .prepare("UPDATE competition_games SET first_score = 2 WHERE id = 'game'")
    .run();
  assert.equal(await revision(), 1);
  const beforeInvitations = await snapshot();
  await migrate(database, "0007_competition_game_invitations.sql");
  const afterInvitations = await snapshot();
  afterInvitations[3] = afterInvitations[3].map(
    ({ rematch_of_id, created_revision, ...game }) => {
      assert.equal(rematch_of_id, null);
      assert.equal(created_revision, null);
      return game;
    },
  );
  assert.deepEqual(afterInvitations, beforeInvitations);
  assert.equal(
    await database
      .prepare("SELECT count(*) AS total FROM game_invitations")
      .first("total"),
    0,
  );
  const legacy = await database
    .prepare(
      "SELECT first_score, second_score, status FROM competition_games WHERE id = 'game'",
    )
    .first();
  await migrate(database, "0015_first_serve.sql");
  assert.deepEqual(
    await database
      .prepare(
        "SELECT first_score, second_score, status, first_server_id, serve_revision FROM competition_games WHERE id = 'game'",
      )
      .first(),
    { ...legacy, first_server_id: null, serve_revision: null },
  );
  assert.equal(
    await database
      .prepare(
        "SELECT first_serve_strategy FROM competitions WHERE id = 'competition'",
      )
      .first("first_serve_strategy"),
    "alternate",
  );
});

async function migrate(database, file = "0001_players_and_games.sql") {
  const migration = await readFile(
    new URL(`./migrations/${file}`, import.meta.url),
    "utf8",
  );
  const statements = migration.trim().split(/\n\s*\n/);
  await database.batch(
    statements.map((statement) => database.prepare(statement)),
  );
}

async function migrateSchema(database, through, after) {
  const files = (await readdir(new URL("./migrations/", import.meta.url)))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const count = through ? files.indexOf(through) + 1 : files.length;
  assert.ok(count > 0);
  const start = after ? files.indexOf(after) + 1 : 0;
  if (after) assert.ok(start > 0);
  for (const file of files.slice(start, count)) await migrate(database, file);
}

test("removing aliases preserves existing player profiles", async (t) => {
  const database = await openLocalDatabase(t);
  await migrateSchema(database, "0015_first_serve.sql");
  const playerId = randomUUID();
  await database
    .prepare(
      "INSERT INTO players (id, email, display_name, created_at, aliases) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      playerId,
      "existing@example.com",
      "Existing Player",
      "now",
      '["Former Alias"]',
    )
    .run();
  await migrate(database, "0016_remove_player_aliases.sql");
  const [player] = await executeLocally(
    database,
    queries.selectFrom("players").selectAll().compile(),
  );
  assert.equal(player.id, playerId);
  assert.equal(player.display_name, "Existing Player");
  assert.equal(player.email, "existing@example.com");
  assert.equal(Object.hasOwn(player, "aliases"), false);
});

test("the game history cutover clears competitions and preserves players and friendships", async (t) => {
  const database = await openLocalDatabase(t);
  await migrateSchema(database, "0010_application_session_recovery.sql");
  const organizer = "00000000-0000-4000-8000-000000000001";
  const opponent = "00000000-0000-4000-8000-000000000002";
  const time = "2026-12-06T15:00:00Z";
  const insertCompetition = (id) =>
    database
      .prepare(
        "INSERT INTO competitions (id, organizer_id, name, created_at) VALUES (?, ?, 'League', ?)",
      )
      .bind(id, organizer, time);
  const insertRoster = (id) =>
    database
      .prepare("INSERT INTO competition_roster VALUES (?, ?), (?, ?)")
      .bind(id, organizer, id, opponent);
  const insertGame = (id, competitionId) =>
    database
      .prepare(
        "INSERT INTO competition_games (id, competition_id, creator_id, first_player_id, second_player_id, target, created_at) VALUES (?, ?, ?, ?, ?, 11, ?)",
      )
      .bind(id, competitionId, organizer, organizer, opponent, time);
  await database.batch([
    database
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at, avatar_key) VALUES (?, 'organizer@example.com', 'Organizer', ?, 'photo'), (?, 'opponent@example.com', 'Opponent', ?, NULL)",
      )
      .bind(organizer, time, opponent, time),
    database
      .prepare("INSERT INTO player_friendships VALUES (?, ?, ?, ?)")
      .bind(organizer, opponent, opponent, time),
    insertCompetition("old-competition"),
    insertRoster("old-competition"),
    insertGame("old-game", "old-competition"),
    database
      .prepare(
        "UPDATE competition_games SET first_score = 11, winner_id = ?, status = 'finished', ended_at = ? WHERE id = 'old-game'",
      )
      .bind(organizer, time),
    database
      .prepare(
        "INSERT INTO competition_point_actions VALUES ('old-game', 'point', ?)",
      )
      .bind(organizer),
    database
      .prepare(
        "INSERT INTO competition_games (id, competition_id, creator_id, first_player_id, second_player_id, target, created_at, rematch_of_id, created_revision) SELECT 'old-rematch', competition_id, creator_id, first_player_id, second_player_id, target, ?, id, 3 FROM competition_games WHERE id = 'old-game'",
      )
      .bind(time),
    database
      .prepare(
        "INSERT INTO game_invitations VALUES ('invite', 'old-game', ?, ?, NULL)",
      )
      .bind(opponent, time),
  ]);

  const retainedRows = async () => {
    const results = await database.batch([
      database.prepare("SELECT * FROM players ORDER BY id"),
      database.prepare(
        "SELECT * FROM player_friendships ORDER BY first_player_id, second_player_id",
      ),
    ]);
    return results.map(({ results }) => results);
  };
  const before = await retainedRows();
  await migrate(database, "0011_game_event_history.sql");

  const cleared = await database.batch([
    database.prepare("SELECT * FROM competitions"),
    database.prepare("SELECT * FROM competition_roster"),
    database.prepare("SELECT * FROM competition_games"),
    database.prepare("SELECT * FROM competition_point_actions"),
    database.prepare("SELECT * FROM game_invitations"),
    database.prepare("SELECT * FROM game_commands"),
    database.prepare("SELECT * FROM game_events"),
    database.prepare("PRAGMA foreign_key_check"),
  ]);
  for (const { results } of cleared) assert.deepEqual(results, []);
  assert.deepEqual(await retainedRows(), before);

  await database.batch([
    insertCompetition("new-competition"),
    insertRoster("new-competition"),
    insertGame("new-game", "new-competition"),
    database
      .prepare(
        "INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json) VALUES ('new-game', 'create', 'create', ?, '{}')",
      )
      .bind(organizer),
    database
      .prepare(
        "INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json) VALUES ('new-game', 1, 'created', 'create', ?, 'created', '{}')",
      )
      .bind(time),
  ]);
  await assert.rejects(
    database
      .prepare(
        "INSERT INTO game_events VALUES ('new-game', 2, 'point', 'missing', ?, 'point_awarded', '{}')",
      )
      .bind(time)
      .run(),
    /FOREIGN KEY/,
  );
});

async function checkMigrationAndOperations(database) {
  const creator = "3d13eb5e-2d38-4e51-86cd-47d1e4777a13";
  const opponent = "b685eafd-4fc7-445a-9231-eb70581f695d";
  const time = "2026-12-03T17:00:00Z";
  const addPlayer = (id, email) =>
    database
      .prepare("INSERT INTO players VALUES (?, ?, ?, ?)")
      .bind(id, email, "Player", time)
      .run();

  await addPlayer(creator, "creator@example.com");
  await assert.rejects(addPlayer(opponent, "creator@example.com"), /UNIQUE/);
  await assert.rejects(addPlayer("invalid", "opponent@example.com"), /CHECK/);

  const startGame = (opponentId) =>
    database
      .prepare(
        "INSERT INTO games (id, creator_player_id, opponent_player_id, started_at) VALUES (?, ?, ?, ?)",
      )
      .bind("game-1", creator, opponentId, time)
      .run();

  await assert.rejects(startGame(opponent), /FOREIGN KEY/);
  await assert.rejects(startGame(creator), /CHECK/);
  await addPlayer(opponent, "opponent@example.com");
  await startGame(opponent);
  await assert.rejects(
    database.prepare("UPDATE games SET creator_score = 11").run(),
    /CHECK/,
  );
  await database
    .prepare(
      "UPDATE games SET creator_score = 11, opponent_score = 8, closed_at = ?",
    )
    .bind(time)
    .run();
}

test("PostgreSQL session storage preserves profiles and rotates and revokes sessions independently", async (t) => {
  const database = await postgresTestDatabase(t);
  const playerId = randomUUID();
  await database
    .prepare(
      "INSERT INTO players (id, email, display_name, created_at, firebase_uid) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      playerId,
      "session@example.com",
      "Session Player",
      "2026-12-04",
      "test:session@example.com",
    )
    .run();
  const { Database } = await import(
    "../apps/backend/dist/infrastructure/database/database.js"
  );
  const { SessionsDao } = await import(
    "../apps/backend/dist/sessions/persistence/sessions.dao.js"
  );
  const provider = new Database();
  database.onCleanup(() => provider.onApplicationShutdown());
  const dao = new SessionsDao(provider);
  const issuedAt = 1_800_000_000;
  const expiresAt = issuedAt + 7 * 24 * 60 * 60;
  const laptop = { id: randomUUID(), playerId, issuedAt, expiresAt };
  const phone = { ...laptop, id: randomUUID() };
  await dao.create({ ...laptop, refreshDigest: "laptop-digest" });
  await dao.create({ ...phone, refreshDigest: "phone-digest" });
  assert.deepEqual(await dao.findActive(laptop.id, expiresAt - 1), laptop);
  assert.equal(await dao.findActive(laptop.id, expiresAt), undefined);
  assert.equal(
    await dao.rotate(laptop.id, "laptop-digest", "late", expiresAt),
    undefined,
  );
  assert.equal(
    await dao.rotate(laptop.id, "laptop-digest", "laptop-digest", issuedAt + 1),
    undefined,
  );

  const rotated = await Promise.all([
    dao.rotate(laptop.id, "laptop-digest", "next-a", issuedAt + 1),
    dao.rotate(laptop.id, "laptop-digest", "next-b", issuedAt + 1),
  ]);
  assert.deepEqual(rotated.filter(Boolean), [laptop]);
  const winner = rotated[0] ? "next-a" : "next-b";
  assert.equal(
    await dao.rotate(laptop.id, winner, "laptop-digest", issuedAt + 2),
    undefined,
  );
  assert.deepEqual(
    (
      await database
        .prepare(
          "SELECT refresh_digest FROM application_session_consumed_tokens WHERE session_id = ?",
        )
        .bind(laptop.id)
        .all()
    ).results,
    [{ refresh_digest: "laptop-digest" }],
  );

  await dao.revoke(laptop.id, issuedAt + 3);
  await dao.revoke(laptop.id, issuedAt + 4);
  assert.equal(await dao.findActive(laptop.id, issuedAt + 4), undefined);
  assert.equal(
    await dao.rotate(laptop.id, winner, "after-revocation", issuedAt + 4),
    undefined,
  );
  assert.deepEqual(await dao.findActive(phone.id, issuedAt + 4), phone);
  assert.deepEqual(
    await dao.rotate(phone.id, "phone-digest", "phone-next", issuedAt + 4),
    phone,
  );
});

test("NestJS player and competition API persists and authorizes requests through PostgreSQL", async (t) => {
  const local = localBindings(t);
  const database = await postgresTestDatabase(t);
  const bucket = await local.getR2Bucket("AVATARS");

  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../apps/backend/dist/app.module.js");
  const { apiValidation } = await import("../apps/backend/dist/api-errors.js");
  const { SessionBootstrapService } = await import(
    "../apps/backend/dist/sessions/session-bootstrap.service.js"
  );
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  database.onCleanup(() => app.close());
  app.useBodyParser("raw", { type: "application/octet-stream", limit: "5mb" });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");

  const fetchHttp = fetch;
  const signingKey = testApplicationKeys(t);
  const authFixture = fixtureSessions(app, database);
  const bootstrap = app.get(SessionBootstrapService);
  const pushes = [];
  let databaseReads = 0;
  const { Database } = await import(
    "../apps/backend/dist/infrastructure/database/database.js"
  );
  const query = Database.prototype.query;
  t.mock.method(Database.prototype, "query", function (statement) {
    databaseReads++;
    return query.call(this, statement);
  });
  t.mock.method(app.get(PushClient), "publicKey", () => "test-public-key");
  let failAvatarUpload = false;
  fixtureAvatarStore(t, app, bucket, {
    beforePut() {
      if (failAvatarUpload) throw unavailablePhotoStore();
    },
  });
  t.mock.method(app.get(PushClient), "send", async (subscriptions, payload) => {
    pushes.push({ subscriptions, payload });
    return subscriptions.map(({ endpoint }) => ({
      endpoint,
      status: endpoint.endsWith("/expired") ? 410 : 201,
    }));
  });
  async function request(
    path,
    { email, data, status, code, method, token } = {},
  ) {
    // These calls are fixture setup for product tests. Public signup is tested separately.
    if (
      path === "players" &&
      data?.email &&
      (status === 201 || status === 200)
    ) {
      return authFixture.registerApproved(data.email, data.displayName);
    }
    const headers = {};
    const credential = token ?? (await authFixture.bearer(email));
    if (credential) headers.Authorization = `Bearer ${credential}`;
    if (data !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetchHttp(`${await app.getUrl()}/api/${path}`, {
      headers,
      ...(data === undefined
        ? {}
        : { method: method ?? "POST", body: JSON.stringify(data) }),
    });
    const body = response.status === 204 ? null : await response.json();
    const expectedStatuses = Array.isArray(status) ? status : [status ?? 200];
    assert.ok(
      expectedStatuses.includes(response.status),
      `Expected ${expectedStatuses}, received ${response.status}: ${JSON.stringify(body)}`,
    );
    if (code) {
      assert.equal(body.code, code);
      assert.equal(typeof body.message, "string");
    }
    assert.equal(
      response.headers.has("X-Ping-Pong-Competition-Revision"),
      false,
    );
    return body;
  }

  const malformed = await fetchHttp(`${await app.getUrl()}/api/me/profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, "INVALID_INPUT");

  const alex = "alex@example.com";
  const sam = "sam@example.com";
  const pat = "pat@example.com";
  const registration = (email, displayName, status = 201, identity = email) =>
    request("players", {
      email: identity,
      data: { email, displayName },
      status,
    });

  await request("me", { status: 401, code: "APPLICATION_SESSION_REQUIRED" });
  for (const path of ["players", "competitions", "competitions/missing"]) {
    await request(path, {
      email: alex,
      status: 401,
      code: "APPLICATION_SESSION_REQUIRED",
    });
  }

  const profile = await registration(" ALEX@EXAMPLE.COM ", " Alex ", 201, alex);
  const alexId = profile.player.id;
  assert.match(
    alexId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.deepEqual(profile, {
    player: {
      id: alexId,
      displayName: "Alex",
      avatarUrl: null,
      email: alex,
    },
  });
  assert.deepEqual(await registration(alex, "Changed", 200), profile);
  assert.deepEqual(await request("me", { email: alex }), profile);
  const {
    player: { id: samId },
  } = await registration(sam, "Sam");
  const {
    player: { id: patId },
  } = await registration(pat, "Pat");
  const creator = { id: alexId, displayName: "Alex", avatarUrl: null };
  const opponent = { id: samId, displayName: "Sam", avatarUrl: null };
  await request("me/profile", {
    data: { displayName: "Changed" },
    status: 401,
  });
  await request("me/profile", {
    email: "unregistered@example.com",
    data: { displayName: "Changed" },
    status: 401,
    code: "APPLICATION_SESSION_REQUIRED",
  });
  for (const data of [
    {},
    { displayName: "  " },
    { displayName: null },
    { displayName: "a".repeat(161) },
    { aliases: ["Former alias"] },
    { playerId: samId, displayName: "Changed" },
  ]) {
    await request("me/profile", {
      email: alex,
      data,
      status: 400,
      code: "INVALID_INPUT",
    });
  }
  assert.deepEqual(await request("me", { email: alex }), profile);
  assert.deepEqual(
    await request("me/profile", {
      email: alex,
      data: { displayName: " Alex Updated " },
    }),
    { player: { ...profile.player, displayName: "Alex Updated" } },
  );
  const publicProfile = (await request("players", { email: sam })).players.find(
    ({ id }) => id === alexId,
  );
  assert.deepEqual(publicProfile, { ...creator, displayName: "Alex Updated" });
  assert.deepEqual(
    await request("me/profile", {
      email: alex,
      data: { displayName: "Alex" },
    }),
    profile,
  );
  assert.deepEqual(await request("players", { email: sam }), {
    players: [
      creator,
      { id: patId, displayName: "Pat", avatarUrl: null },
      opponent,
    ],
  });

  await request("games", { email: alex, status: 404 });
  await request("games", {
    email: alex,
    data: { opponentPlayerId: samId },
    status: 404,
  });
  await request("games/missing", { email: alex, status: 404 });
  await request("games/missing/close", {
    email: alex,
    data: { creatorScore: 11, opponentScore: 0 },
    status: 404,
  });
  await checkCompetitionApi(database, request, {
    alex,
    sam,
    pat,
    alexId,
    samId,
    patId,
  });
  await checkActiveGamesAndInvitations(request, {
    alex,
    sam,
    pat,
    alexId,
    samId,
    patId,
  });
  await checkFriendshipApi(request, { alex, sam, pat, alexId, samId, patId });
  await checkScoringTakeoverAndAlerts(request, pushes, {
    alex,
    sam,
    pat,
    alexId,
    samId,
    patId,
  });
  const sharp = (await import("sharp")).default;
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const upload = async (body) =>
    fetchHttp(`${appUrl}/api/me/avatar`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        Authorization: `Bearer ${await authFixture.bearer(alex)}`,
      },
      body,
    });
  const appUrl = await app.getUrl();
  const malformedPhoto = await upload(Buffer.from("invalid image"));
  assert.equal(malformedPhoto.status, 400);
  const uploaded = await upload(image);
  assert.equal(uploaded.status, 201);
  const firstUrl = (await uploaded.json()).player.avatarUrl;
  assert.ok(firstUrl.startsWith(`/api/players/${alexId}/avatar/`));
  const readPhoto = async (url, email) => {
    const token = await authFixture.bearer(email);
    return fetchHttp(appUrl + url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };
  assert.equal((await readPhoto(firstUrl)).status, 401);
  const savedPhoto = await readPhoto(firstUrl, sam);
  assert.equal(savedPhoto.headers.get("content-type"), "image/webp");
  const metadata = await sharp(
    Buffer.from(await savedPhoto.arrayBuffer()),
  ).metadata();
  assert.equal(metadata.width, 256);
  failAvatarUpload = true;
  assert.equal((await upload(image)).status, 503);
  failAvatarUpload = false;
  assert.equal((await readPhoto(firstUrl, sam)).status, 200);
  const replaced = await upload(image);
  assert.equal(replaced.status, 201);
  const secondUrl = (await replaced.json()).player.avatarUrl;
  assert.notEqual(firstUrl, secondUrl);
  assert.equal((await readPhoto(firstUrl, sam)).status, 404);
  assert.equal((await bucket.list()).objects.length, 1);
  await request("me/avatar/remove", { email: alex, data: {}, status: 201 });
  assert.equal((await readPhoto(secondUrl, sam)).status, 404);
  assert.equal((await bucket.list()).objects.length, 0);

  const countSessions = () =>
    database
      .prepare("SELECT count(*) AS total FROM application_sessions")
      .first("total");
  const baselineSessions = await countSessions();
  const existing = await bootstrap.bootstrapFirebase(
    testIdentity("  ALEX@EXAMPLE.COM  "),
  );
  assert.equal(existing.kind, "session");
  assert.equal(existing.player.id, alexId);
  assert.equal(existing.player.displayName, "Alex");
  assert.equal(await countSessions(), baselineSessions + 1);
  const savedDigest = await database
    .prepare("SELECT refresh_digest FROM application_sessions WHERE id=?")
    .bind(existing.session)
    .first("refresh_digest");
  assert.match(savedDigest, /^[a-f0-9]{64}$/);
  assert.notEqual(savedDigest, existing.refreshToken);
  const pendingEmail = "pending@example.com";
  const pending = await bootstrap.bootstrapFirebase(testIdentity(pendingEmail));
  assert.equal(pending.kind, "registration");
  assert.equal(await countSessions(), baselineSessions + 1);
  assert.equal(
    (await bootstrap.firebaseRegistrationProfile(pending.registrationToken))
      .email,
    pendingEmail,
  );
  await request("competitions", {
    email: pendingEmail,
    status: 401,
    code: "APPLICATION_SESSION_REQUIRED",
  });
  const scopedRequest = await fetchHttp(`${appUrl}/api/competitions`, {
    headers: { Authorization: `Bearer ${pending.registrationToken}` },
  });
  assert.equal(scopedRequest.status, 401);
  await assert.rejects(
    bootstrap.firebaseRegistration(pending.registrationToken, "  "),
    { status: 400 },
  );
  const attempts = await Promise.all([
    bootstrap.firebaseRegistration(pending.registrationToken, " New Player "),
    bootstrap.firebaseRegistration(pending.registrationToken, " New Player "),
  ]);
  assert.equal(attempts[0].player.id, attempts[1].player.id);
  assert.equal(attempts[0].player.email, pendingEmail);
  assert.equal(attempts[0].player.displayName, "New Player");
  assert.equal(attempts[0].approvalStatus, "pending");
  assert.equal(await countSessions(), baselineSessions + 1);
  await database
    .prepare("UPDATE players SET approval_status='approved' WHERE id=?")
    .bind(attempts[0].player.id)
    .run();
  const registered = await bootstrap.firebaseRegistration(
    pending.registrationToken,
  );
  assert.equal(registered.kind, "session");
  assert.equal(await countSessions(), baselineSessions + 2);
  await assert.rejects(
    bootstrap.firebaseRegistrationProfile(pending.registrationToken),
    { status: 401 },
  );
  assert.equal(
    (await bootstrap.bootstrapFirebase(testIdentity(pendingEmail))).player.id,
    registered.player.id,
  );
  const expired = await bootstrap.bootstrapFirebase(
    testIdentity("expired@example.com"),
  );
  await database
    .prepare("UPDATE application_registration_grants SET expires_at=0")
    .run();
  await assert.rejects(
    bootstrap.firebaseRegistration(expired.registrationToken, "Expired Player"),
    { status: 401 },
  );
  assert.equal(await countSessions(), baselineSessions + 3);

  const { issueAccessToken, verifyAccessToken } = await import(
    "../apps/backend/dist/sessions/access-token.js"
  );
  const { ApplicationSessionsService } = await import(
    "../apps/backend/dist/sessions/application-sessions.service.js"
  );
  const sessions = app.get(ApplicationSessionsService);
  const now = Math.floor(Date.now() / 1000);
  const record = {
    id: existing.session,
    playerId: alexId,
    expiresAt: existing.expiresAt,
  };
  const access = issueAccessToken(record, now);
  assert.equal(access.expiresAt, now + 3600);
  assert.equal((await sessions.authorize(access.token, now)).email, alex);
  const [header, payload, signature] = access.token.split(".");
  const wrongSignature = `${header}.${payload}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
  assert.throws(() => verifyAccessToken(wrongSignature, now), { status: 401 });
  const wrongAudience = Buffer.from(
    JSON.stringify({
      ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
      aud: "another-service",
    }),
  ).toString("base64url");
  const message = `${header}.${wrongAudience}`;
  const invalidClaim = `${message}.${createHmac("sha256", signingKey).update(message).digest("base64url")}`;
  assert.throws(() => verifyAccessToken(invalidClaim, now), { status: 401 });
  assert.throws(() => verifyAccessToken(access.token, now + 3600), {
    status: 401,
  });
  const finalAccess = issueAccessToken(record, existing.expiresAt - 1);
  assert.equal(finalAccess.expiresAt, existing.expiresAt);
  await assert.rejects(
    sessions.authorize(finalAccess.token, existing.expiresAt),
    { status: 401 },
  );

  const protectedProfile = async (token, displayName) =>
    fetchHttp(`${appUrl}/api/me${displayName ? "/profile" : ""}`, {
      headers: {
        "X-Ping-Pong-Require-App-Session": "1",
        "X-Ping-Pong-Verified-Email": sam,
        Authorization: `Bearer ${token}`,
        ...(displayName && { "Content-Type": "application/json" }),
      },
      ...(displayName && {
        method: "POST",
        body: JSON.stringify({ displayName }),
      }),
    });
  assert.equal((await protectedProfile(pending.registrationToken)).status, 401);
  const profileResponse = await protectedProfile(access.token);
  assert.equal(profileResponse.status, 200);
  assert.equal((await profileResponse.json()).player.id, alexId);
  assert.equal(
    (await protectedProfile(pending.registrationToken, "Lex")).status,
    401,
  );
  const updatedProfile = await protectedProfile(access.token, "Lex");
  assert.equal(updatedProfile.status, 200);
  assert.equal((await updatedProfile.json()).player.id, alexId);
  assert.equal(
    (await request("me", { email: alex })).player.displayName,
    "Lex",
  );
  assert.equal((await request("me", { email: sam })).player.displayName, "Sam");
  assert.equal((await protectedProfile(access.token, "Alex")).status, 200);
  const other = await bootstrap.bootstrapFirebase(testIdentity(alex));
  const otherAccess = issueAccessToken({ ...record, id: other.session }, now);
  await sessions.signOut(access.token, now);
  assert.equal((await protectedProfile(access.token)).status, 401);
  assert.equal((await protectedProfile(otherAccess.token)).status, 200);

  const { RefreshSessionsService } = await import(
    "../apps/backend/dist/sessions/refresh-sessions.service.js"
  );
  const refresh = app.get(RefreshSessionsService);
  const original = `${other.session}.${other.refreshToken}`;
  const operation = randomUUID();
  const [first, repeated] = await Promise.all([
    refresh.renew(original, operation, now + 1),
    refresh.renew(original, operation, now + 1),
  ]);
  assert.deepEqual(first, repeated);
  assert.notEqual(first.refresh, original);
  assert.equal(first.expiresAt, other.expiresAt);
  assert.equal(
    (await refresh.renew(first.refresh, operation, now + 2)).refresh,
    first.refresh,
  );
  assert.equal(
    (await refresh.renew(original, operation, now + 2)).refresh,
    first.refresh,
  );
  await assert.rejects(refresh.renew(original, operation, now + 121), {
    status: 401,
  });
  await assert.rejects(refresh.renew(original, randomUUID(), now + 122), {
    status: 401,
  });
  await assert.rejects(refresh.renew(first.refresh, randomUUID(), now + 123), {
    status: 401,
  });

  const racing = await bootstrap.bootstrapFirebase(testIdentity(alex));
  const raceToken = `${racing.session}.${racing.refreshToken}`;
  const [renewOutcome, logoutOutcome] = await Promise.allSettled([
    refresh.renew(raceToken, randomUUID(), now + 1),
    refresh.signOut(raceToken, now + 1),
  ]);
  assert.equal(logoutOutcome.status, "fulfilled");
  const remaining =
    renewOutcome.status === "fulfilled"
      ? renewOutcome.value.refresh
      : raceToken;
  await assert.rejects(refresh.renew(remaining, randomUUID(), now + 2), {
    status: 401,
  });
  await checkGameHistoryApi({
    database,
    appUrl,
    fetchHttp,
    organizer: { email: alex, id: alexId },
    opponent: { email: sam, id: samId },
    owner: { email: pat, id: patId },
    async issueSession(email) {
      const { session, player, expiresAt } = await bootstrap.bootstrapFirebase(
        testIdentity(email),
      );
      return issueAccessToken(
        { id: session, playerId: player.id, expiresAt },
        now,
      ).token;
    },
  });

  const competition = await request("competitions", {
    email: alex,
    data: { name: "Manual scoring fixture", playerIds: [alexId, samId, patId] },
    status: 201,
  });
  const game = await request(`competitions/${competition.id}/games`, {
    email: alex,
    data: { firstPlayerId: alexId, secondPlayerId: samId, target: 11 },
    status: 201,
  });
  const gamePath = `competitions/${competition.id}/games/${game.id}`;
  const manualPoint = randomUUID();
  await request(`${gamePath}/points`, {
    email: alex,
    data: { actionId: manualPoint, playerId: samId },
  });
  const priorHistory = await request(`${gamePath}/history`, { email: alex });
  const savedCompetition = () =>
    request(`competitions/${competition.id}`, { email: alex });
  const beforeRename = await savedCompetition();
  await request("me/profile", {
    email: sam,
    data: { displayName: "Sam Updated" },
  });
  const afterRename = await savedCompetition();
  assert.equal(afterRename.revision, beforeRename.revision);
  assert.deepEqual(
    afterRename.games,
    beforeRename.games.map((saved) => ({
      ...saved,
      history: {
        ...saved.history,
        undo: { targetId: manualPoint, label: "Point for Sam Updated" },
      },
    })),
  );
  assert.deepEqual(
    afterRename.roster.find(({ id }) => id === samId),
    {
      id: samId,
      displayName: "Sam Updated",
      avatarUrl: null,
    },
  );
  const forward = {
    PING_PONG: {
      getByName: () => ({
        fetch(incoming) {
          const url = new URL(incoming.url);
          return fetchHttp(new Request(appUrl + url.pathname, incoming));
        },
      }),
    },
  };
  const ctx = {
    access: { getIdentity: () => ({ email: alex }) },
    waitUntil() {
      assert.fail("A retired route cannot publish a revision");
    },
  };
  for (const [route, type, body] of [
    [
      "prepare",
      "application/vnd.ping-pong.voice",
      new Uint8Array([0, 0, 0, 1, 0, 87, 65, 86]),
    ],
    [
      "save",
      "application/json",
      JSON.stringify({ utteranceId: randomUUID(), sessionId: randomUUID() }),
    ],
  ]) {
    const path = `/api/${gamePath}/voice/${route}`;
    const init = {
      method: "POST",
      headers: {
        "Content-Type": type,
        Authorization: `Bearer ${await authFixture.bearer(alex)}`,
      },
      body,
    };
    assert.equal((await fetchHttp(appUrl + path, init)).status, 404);
    assert.equal(
      (
        await fetchPrivateSite(
          new Request(`https://test.example${path}`, init),
          forward,
          ctx,
        )
      ).status,
      404,
    );
  }
  assert.deepEqual(await savedCompetition(), afterRename);
  const corrected = await request(`${gamePath}/undo`, {
    email: alex,
    data: {
      actionId: randomUUID(),
      expectedSequence: priorHistory.historyVersion,
      targetId: manualPoint,
    },
  });
  assert.equal(corrected.players.find(({ id }) => id === samId).score, 0);
  await request(`${gamePath}/abandon`, { email: alex, data: {} });

  await t.test(
    "head-to-head analytics scope the effective history to the signed-in pair",
    async (analyticsTest) => {
      const fixture = await createAnalyticsFixture(request, database);
      const { maya, alex, june, lee, comeback, reverse, lastPointAt } = fixture;
      const origin = "https://analytics.example.test";
      const env = {
        PING_PONG: {
          getByName: () => ({
            fetch: (incoming) => {
              const url = new URL(incoming.url);
              return fetchHttp(
                new Request(appUrl + url.pathname + url.search, incoming),
              );
            },
          }),
        },
      };
      const stats = (opponent, zone = "America/Los_Angeles") =>
        `stats/head-to-head?${new URLSearchParams({ opponentId: opponent.id, timeZone: zone })}`;
      const older = (opponent, before) =>
        `stats/head-to-head/games?${new URLSearchParams({ opponentId: opponent.id, before })}`;
      async function read(path, email) {
        return request(path, { email });
      }

      const readsBeforeUnauthenticated = databaseReads;
      await request(stats(alex), {
        status: 401,
        code: "APPLICATION_SESSION_REQUIRED",
      });
      assert.equal(databaseReads, readsBeforeUnauthenticated);
      await request(older(alex, reverse.id), {
        status: 401,
        code: "APPLICATION_SESSION_REQUIRED",
      });
      assert.equal(databaseReads, readsBeforeUnauthenticated);

      const readsBeforeUnregistered = databaseReads;
      await request(stats(alex), {
        email: "unregistered@analytics.example.test",
        status: 401,
        code: "APPLICATION_SESSION_REQUIRED",
      });
      assert.equal(databaseReads - readsBeforeUnregistered, 0);
      const blocked = await fetchPrivateSite(
        new Request(`${origin}/api/${stats(alex)}`),
        env,
        {},
      );
      assert.equal(blocked.status, 403);
      assert.deepEqual(await read("stats/opponents", maya.email), {
        opponents: [alex, june].map(({ id, displayName }) => ({
          id,
          displayName,
        })),
      });

      const empty = await read(stats(lee, "invalid"), maya.email);
      assert.equal(empty.timeZone, "UTC");
      assert.equal(empty.excludedGames, 0);
      assert.equal(empty.record.games, 0);
      assert.deepEqual(empty.games, []);
      assert.equal(empty.nextGameCursor, null);
      assert.deepEqual(empty.record.pointShare, { v: null, o: null });
      assert.equal(JSON.stringify(empty).includes(lee.id), false);

      const readsBefore = databaseReads;
      const data = await read(stats(alex), maya.email);
      assert.equal(databaseReads - readsBefore, 3); // Resolve the player, then read the pair's history.
      assert.equal(data.timeZone, "America/Los_Angeles");
      assert.equal(data.excludedGames, 2);
      assert.deepEqual(data.record.wins, { v: 1, o: 1 });
      assert.deepEqual(data.record.points, { v: 13, o: 22 });
      assert.deepEqual(data.record.pointShare, { v: null, o: null });
      assert.deepEqual(data.form, [
        { gameId: reverse.id, winner: "o" },
        { gameId: comeback.id, winner: "v" },
      ]);
      assert.deepEqual(data.trends.weeks, [
        {
          period: "2026-W01",
          games: 2,
          wins: { v: 1, o: 1 },
          points: { v: 13, o: 22 },
        },
      ]);
      assert.deepEqual(data.comebacks.v, {
        count: 1,
        biggest: {
          gameId: comeback.id,
          competitionId: comeback.competitionId,
          points: 4,
        },
      });
      assert.deepEqual(data.decisive, {
        deuceWins: { v: 1, o: 0 },
        gamePoints: {
          v: { opportunities: 2, converted: 1, saved: 1, conversionRate: null },
          o: { opportunities: 2, converted: 1, saved: 1, conversionRate: null },
        },
      });
      const [newest, corrected] = data.games;
      assert.equal(newest.id, reverse.id);
      assert.equal(corrected.id, comeback.id);
      assert.equal(corrected.progression.length, 24);
      assert.deepEqual(corrected.progression[4], {
        index: 5,
        vScore: 1,
        oScore: 4,
        diff: -3,
        at: "2026-01-05T00:05:41.000Z",
      });
      assert.deepEqual(corrected.progression.at(-1), {
        index: 24,
        vScore: 13,
        oScore: 11,
        diff: 2,
        at: lastPointAt,
      });
      assert.equal(corrected.turningPoint, 23);
      assert.equal(corrected.durationMs, 460000);
      assert.equal(corrected.medianIntervalMs, 10000);
      assert.equal(corrected.meanIntervalMs, 10000);
      const reversedView = await read(stats(maya), alex.email);
      assert.deepEqual(reversedView.record.points, { v: 22, o: 13 });

      const secondCompetition = await fixture.addMoreGames();
      const { session, player, expiresAt } = await bootstrap.bootstrapFirebase(
        testIdentity(maya.email),
      );
      const { token } = issueAccessToken(
        { id: session, playerId: player.id, expiresAt },
        now,
      );
      async function browserRead(path) {
        const response = await fetchHttp(`${appUrl}/api/${path}`, {
          headers: { Cookie: `__Host-uchiva-access=${token}` },
        });
        assert.equal(response.status, 200);
        return response.json();
      }
      const all = await browserRead(stats(alex));
      assert.equal(all.record.games, 5);
      assert.deepEqual(all.record.pointShare, { v: 35 / 68, o: 33 / 68 });
      assert.equal(
        all.games.filter(
          ({ competitionId }) => competitionId === secondCompetition,
        ).length,
        3,
      );

      const recentIds = await fixture.addPaginationGames();
      const orderedIds = [...recentIds, ...all.games.map(({ id }) => id)];
      const firstPage = await browserRead(stats(alex));
      assert.equal(firstPage.record.games, 22);
      assert.equal(firstPage.excludedGames, 2);
      assert.deepEqual(firstPage.record.wins, { v: 12, o: 10 });
      assert.deepEqual(
        firstPage.games.map(({ id }) => id),
        orderedIds.slice(0, 10),
      );
      assert.equal(firstPage.nextGameCursor, orderedIds[9]);
      assert.deepEqual(firstPage.comebacks.v.biggest, data.comebacks.v.biggest);
      const beforeOlder = databaseReads;
      const secondPage = await read(
        older(alex, firstPage.nextGameCursor),
        maya.email,
      );
      assert.equal(databaseReads - beforeOlder, 3);
      assert.deepEqual(
        secondPage.games.map(({ id }) => id),
        orderedIds.slice(10, 20),
      );
      assert.deepEqual(
        secondPage.games.find(({ id }) => id === comeback.id),
        corrected,
      );
      assert.equal(secondPage.nextGameCursor, orderedIds[19]);
      const lastPage = await browserRead(
        older(alex, secondPage.nextGameCursor),
      );
      assert.deepEqual(
        lastPage.games.map(({ id }) => id),
        orderedIds.slice(20),
      );
      assert.equal(lastPage.nextGameCursor, null);

      for (const [opponent, before] of [
        [alex, fixture.otherOpponent.id],
        [alex, fixture.live.id],
        [lee, firstPage.nextGameCursor],
      ]) {
        assert.deepEqual(await read(older(opponent, before), maya.email), {
          games: [],
          nextGameCursor: null,
        });
      }
      await request(older(alex, "invalid"), { email: maya.email, status: 400 });
      await analyticsTest.test(
        "first serve uses saved pair history and the selected competition strategy",
        async () => {
          const roster = [maya.id, alex.id, june.id];
          const competition = (strategy, status = 201) =>
            request("competitions", {
              email: maya.email,
              status,
              data: {
                name: "First serve trial",
                playerIds: roster,
                firstServeStrategy: strategy,
              },
            });
          const create = (id, first, second) =>
            request(`competitions/${id}/games`, {
              email: first.email,
              status: 201,
              data: {
                firstPlayerId: first.id,
                secondPlayerId: second.id,
                target: 11,
              },
            });
          const gamePath = (game) =>
            `competitions/${game.competitionId}/games/${game.id}`;
          const award = (game, scorer, player) =>
            request(`${gamePath(game)}/points`, {
              email: scorer.email,
              data: { playerId: player.id, actionId: randomUUID() },
            });
          const finish = async (game, scorer, player) => {
            for (let point = 0; point < 11; point++)
              game = await award(game, scorer, player);
            return game;
          };
          await competition("unsupported", 400);
          const alternating = await competition(undefined);
          assert.equal(alternating.firstServeStrategy, "alternate");
          const base = await create(alternating.id, maya, alex);
          assert.ok([maya.id, alex.id].includes(base.firstServerId));
          assert.equal(base.nextServerId, base.firstServerId);
          let current = await award(base, maya, alex);
          assert.equal(current.nextServerId, base.firstServerId);
          current = await award(base, maya, alex);
          assert.notEqual(current.nextServerId, base.firstServerId);
          const beforeUndo = await request(`${gamePath(base)}/scoreboard`, {
            email: maya.email,
          });
          current = await request(`${gamePath(base)}/undo`, {
            email: maya.email,
            data: {
              actionId: randomUUID(),
              expectedSequence: current.historyVersion,
              targetId: beforeUndo.undo.targetId,
            },
          });
          assert.equal(current.nextServerId, base.firstServerId);
          assert.equal(
            (
              await request(`${gamePath(base)}/scoreboard`, {
                email: alex.email,
              })
            ).firstServerId,
            base.firstServerId,
          );

          const abandon = (game) =>
            request(`${gamePath(game)}/abandon`, {
              email: maya.email,
              data: {},
            });
          await abandon(base);
          const differentPair = await create(alternating.id, maya, june);
          await abandon(differentPair);
          const reversedPair = await create(alternating.id, alex, maya);
          assert.notEqual(reversedPair.firstServerId, base.firstServerId);
          await abandon(reversedPair);
          const repeatedPair = await create(alternating.id, maya, alex);
          assert.equal(repeatedPair.firstServerId, base.firstServerId);
          await abandon(repeatedPair);

          const previous = await competition("previous-winner");
          assert.equal(previous.firstServeStrategy, "previous-winner");
          const first = await create(previous.id, maya, alex);
          const completed = await finish(first, maya, alex);
          assert.equal(completed.nextServerId, undefined);
          await database
            .prepare(
              "UPDATE competition_games SET first_server_id = NULL, serve_revision = NULL WHERE id = ?",
            )
            .bind(completed.id)
            .run();
          assert.equal(
            (
              await request(`${gamePath(completed)}/scoreboard`, {
                email: maya.email,
              })
            ).firstServerId,
            undefined,
          );
          const abandoned = await create(previous.id, maya, alex);
          await request(`${gamePath(abandoned)}/abandon`, {
            email: maya.email,
            data: {},
          });
          await finish(await create(previous.id, maya, june), maya, june);
          const following = await create(previous.id, alex, maya);
          assert.equal(following.firstServerId, alex.id);
          await abandon(following);
          const action = {
            actionId: randomUUID(),
            expectedHistoryVersion: completed.historyVersion,
          };
          const rematch = () =>
            request(`${gamePath(completed)}/rematch`, {
              email: maya.email,
              data: action,
              status: 201,
            });
          const child = await rematch();
          assert.equal(child.firstServerId, alex.id);
          assert.deepEqual(await rematch(), child);
          const historicalDuplicate = randomUUID();
          await database
            .prepare(`
            INSERT INTO competition_games (id, competition_id, creator_id, first_player_id, second_player_id,
              target, created_at, rematch_of_id, created_revision)
            SELECT ?, g.competition_id, g.creator_id, g.first_player_id, g.second_player_id, g.target,
              g.created_at, g.rematch_of_id, c.revision + 1
            FROM competition_games g JOIN competitions c ON c.id = g.competition_id WHERE g.id = ?
          `)
            .bind(historicalDuplicate, child.id)
            .run();
          assert.deepEqual(
            (
              await request(`${gamePath(completed)}/scoreboard`, {
                email: alex.email,
              })
            ).rematch,
            { gameId: child.id, createdRevision: child.createdRevision },
          );
          assert.deepEqual(await rematch(), child);
          // Earlier deployments could leave several simultaneous games. Each remains resolvable.
          const overlapping = (
            await request("competitions/active-games", { email: maya.email })
          ).games;
          assert.equal(overlapping.length, 2);
          await abandon(child);
          await abandon({ ...child, id: historicalDuplicate });

          const closing = await competition("alternate");
          const closeSource = await finish(
            await create(closing.id, maya, alex),
            maya,
            maya,
          );
          const [race] = await Promise.all([
            request(`${gamePath(closeSource)}/rematch`, {
              email: maya.email,
              data: {},
              status: [201, 409],
            }),
            request(`competitions/${closing.id}/end`, {
              email: maya.email,
              data: {},
            }),
          ]);
          const closed = await request(`competitions/${closing.id}`, {
            email: alex.email,
          });
          const children = closed.games.filter(
            ({ rematchOfId }) => rematchOfId === closeSource.id,
          );
          assert.equal(closed.status, "ended");
          if (race.code) {
            assert.equal(race.code, "COMPETITION_ENDED");
            assert.equal(children.length, 0);
          } else {
            assert.equal(children.length, 1);
            assert.equal(children[0].id, race.id);
            assert.equal(children[0].status, "abandoned");
          }

          const random = await competition("random-each-game");
          assert.equal(random.firstServeStrategy, "random-each-game");
          const randomGame = await create(random.id, maya, alex);
          assert.ok([maya.id, alex.id].includes(randomGame.firstServerId));
          const reloaded = await request(`competitions/${random.id}`, {
            email: alex.email,
          });
          assert.equal(
            reloaded.games[0].firstServerId,
            randomGame.firstServerId,
          );
        },
      );
    },
  );
  await t.test(
    "two-watch readiness, competing claims, corrections, and mode changes",
    async () => {
      const competition = await request("competitions", {
        email: alex,
        data: { name: "Two-watch match", playerIds: [alexId, samId] },
        status: 201,
      });
      const root = `competitions/${competition.id}`;
      const pair = { firstPlayerId: alexId, secondPlayerId: samId };
      const readiness = (email = alex, selected = pair, status = 200) =>
        request(`${root}/watch-readiness?${new URLSearchParams(selected)}`, {
          email,
          status,
        });
      assert.deepEqual(await readiness(), { bothReady: false });
      await readiness(pat, pair, 400);
      await readiness(alex, { ...pair, secondPlayerId: patId }, 400);
      await request("competitions/watch-readiness", {
        data: { ready: true },
        status: 401,
      });
      const alexWatch = await bootstrap.bootstrapFirebase(testIdentity(alex));
      const samWatch = await bootstrap.bootstrapFirebase(testIdentity(sam));
      const samOtherWatch = await bootstrap.bootstrapFirebase(
        testIdentity(sam),
      );
      const report = (session) =>
        request("competitions/watch-readiness", {
          token: issueAccessToken(
            {
              id: session.session,
              playerId: session.player.id,
              expiresAt: session.expiresAt,
            },
            Math.floor(Date.now() / 1000),
          ).token,
          data: { ready: true },
        });
      await report(alexWatch);
      await report(samWatch);
      assert.deepEqual(await readiness(), { bothReady: true });
      await report(samOtherWatch);
      await database
        .prepare(
          "UPDATE watch_readiness SET expires_at = 0 WHERE session_id = ?",
        )
        .bind(samWatch.session)
        .run();
      assert.deepEqual(await readiness(), { bothReady: true });
      await database
        .prepare(
          "UPDATE application_sessions SET revoked_at = issued_at WHERE id = ?",
        )
        .bind(samOtherWatch.session)
        .run();
      assert.deepEqual(await readiness(), { bothReady: false });
      await database
        .prepare("DELETE FROM application_sessions WHERE id = ?")
        .bind(alexWatch.session)
        .run();
      assert.equal(
        await database
          .prepare(
            "SELECT session_id FROM watch_readiness WHERE session_id = ?",
          )
          .bind(alexWatch.session)
          .first(),
        null,
      );

      const game = await request(`${root}/games`, {
        email: alex,
        data: { ...pair, target: 11, scoringMode: "two-watch" },
        status: 201,
      });
      const path = `${root}/games/${game.id}`;
      const score = (email) => request(`${path}/scoreboard`, { email });
      const point = (email, data, status = 200, code) =>
        request(`${path}/points`, { email, data, status, code });
      const change = (email, data, status = 200, revision) =>
        request(`${path}/scoring-mode`, { email, data, status, revision });
      const correction = (email, type, data, status = 200, code) =>
        request(`${path}/${type}`, { email, data, status, code });
      const action = (playerId, saved) => ({
        playerId,
        actionId: randomUUID(),
        modeVersion: saved.modeVersion,
        expectedSequence: saved.historyVersion,
      });
      const correct = (saved, target) => ({
        actionId: randomUUID(),
        expectedSequence: saved.historyVersion,
        modeVersion: saved.modeVersion,
        targetId: target,
      });
      assert.equal((await score(sam)).canScore, true);
      assert.equal((await score(sam)).canTakeOver, false);
      await point(sam, action(alexId, game), 403, "WATCH_OWN_POINT_ONLY");
      const first = action(alexId, game);
      const other = action(samId, game);
      const results = await Promise.all([
        point(alex, first, [200, 409]),
        point(sam, other, [200, 409]),
      ]);
      assert.equal(
        results.filter(({ code }) => code === "RALLY_ALREADY_RECORDED").length,
        1,
      );
      let saved = await score(sam);
      assert.equal(
        saved.players.reduce((sum, p) => sum + p.score, 0),
        1,
      );
      const own = action(samId, saved);
      await point(sam, own);
      saved = await score(sam);
      await correction(sam, "undo", correct(saved, own.actionId));
      saved = await score(sam);
      await correction(sam, "redo", correct(saved, own.actionId));
      saved = await score(alex);
      await correction(alex, "undo", correct(saved, own.actionId));
      saved = await score(sam);
      assert.equal(saved.redo, null);
      await correction(
        sam,
        "redo",
        correct(saved, own.actionId),
        409,
        "STALE_GAME_HISTORY",
      );
      const organizerRedo = correct(await score(alex), own.actionId);
      await correction(alex, "redo", organizerRedo);
      await correction(sam, "undo", correct(await score(sam), own.actionId));
      assert.equal((await score(sam)).redo.targetId, own.actionId);
      await point(alex, action(alexId, await score(alex)));
      assert.equal((await score(sam)).redo, null);
      const before = await score(alex);
      const down = {
        mode: "single",
        actionId: randomUUID(),
        modeVersion: before.modeVersion,
      };
      await change(sam, down, 403, false);
      const single = await change(alex, down, 200, true);
      assert.deepEqual(await change(alex, down, 200, false), single);
      assert.equal(single.scoringMode, "single");
      assert.deepEqual(
        single.players,
        before.players.map(({ id, score }) => ({ id, score })),
      );
      const replay = results[0].code
        ? await point(sam, other)
        : await point(alex, first);
      assert.deepEqual(replay, single);
      const dual = await change(
        alex,
        {
          mode: "two-watch",
          actionId: randomUUID(),
          modeVersion: single.modeVersion,
        },
        200,
        true,
      );
      await point(sam, action(samId, before), 409, "SCORING_MODE_CHANGED");
      await correction(alex, "redo", organizerRedo);
      const newer = action(alexId, dual);
      await point(alex, newer);
      await correction(
        sam,
        "undo",
        correct(dual, own.actionId),
        409,
        "STALE_GAME_HISTORY",
      );
      let current = await score(alex);
      while (current.result === null) {
        await point(alex, action(alexId, current));
        current = await score(alex);
      }
      await change(
        alex,
        {
          mode: "single",
          actionId: randomUUID(),
          modeVersion: current.modeVersion,
        },
        409,
        false,
      );
      const winning = current.undo.targetId;
      assert.equal(
        (await correction(alex, "undo", correct(current, winning))).status,
        "in_progress",
      );
      current = await score(alex);
      assert.equal(
        (await correction(alex, "redo", correct(current, winning))).status,
        "finished",
      );
      const rematch = await request(`${path}/rematch`, {
        email: alex,
        data: {},
        status: 201,
      });
      assert.equal(rematch.scoringMode, "two-watch");
      assert.ok(rematch.players.every(({ score }) => score === 0));
    },
  );
});

test("the private D1 batch validates requests and rolls back a failed batch", async (t) => {
  const database = await openLocalDatabase(t);
  const url = `http://${d1Hostname}/batch`;
  const post = (body, destination = url) =>
    fetchD1(
      new Request(destination, { method: "POST", body: JSON.stringify(body) }),
      database,
    );
  assert.equal((await post({ queries: [] })).status, 400);
  assert.equal(
    (await post({ queries: [{ sql: "select ?", params: [true] }] })).status,
    400,
  );
  assert.equal(
    (await post({}, "https://uchiva.example.com/batch")).status,
    404,
  );
  assert.equal((await fetchD1(new Request(url), database)).status, 405);
  const execute = (statements) =>
    executeD1Batch(
      statements.map((statement) => statement.compile(queries)),
      (destination, options) => {
        assert.equal(destination, url);
        return fetchD1(new Request(destination, options), database);
      },
    );

  await database.prepare("CREATE TABLE example (id INTEGER PRIMARY KEY)").run();
  await assert.rejects(
    execute([
      sql`INSERT INTO example VALUES (${1})`,
      sql`INSERT INTO example VALUES (${1})`,
    ]),
    /D1 request failed/,
  );
  assert.deepEqual(await execute([sql`SELECT id FROM example`]), [[]]);
  assert.deepEqual(
    await execute([
      sql`INSERT INTO example VALUES (${2})`,
      sql`SELECT id FROM example`,
    ]),
    [[], [{ id: 2 }]],
  );
});

async function checkFriendshipApi(
  request,
  { alex, sam, pat, alexId, samId, patId },
) {
  const path = "me/friendships";
  const list = (email, status) => request(path, { email, status });
  const send = (email, playerId, options) =>
    request(`${path}/${playerId}/request`, { email, data: {}, ...options });
  const accept = (email, playerId, options) =>
    request(`${path}/${playerId}/accept`, { email, data: {}, ...options });

  await list(undefined, 401);
  await list("unregistered@example.com", 401);
  await send(undefined, samId, { status: 401 });
  await accept("unregistered@example.com", alexId, { status: 401 });
  await send(alex, alexId.toUpperCase(), {
    status: 400,
    code: "INVALID_FRIEND_TARGET",
  });
  await send(alex, randomUUID(), { status: 404, code: "PLAYER_NOT_FOUND" });

  const outgoing = { playerId: samId, status: "outgoing" };
  const incoming = { playerId: alexId, status: "incoming" };
  assert.deepEqual(await send(alex, samId), outgoing);
  assert.deepEqual(await send(alex, samId), outgoing);
  assert.deepEqual(await send(sam, alexId), incoming);
  await accept(alex, samId, {
    status: 403,
    code: "NOT_FRIEND_REQUEST_RECIPIENT",
  });
  await accept(pat, alexId, { status: 404, code: "FRIEND_REQUEST_NOT_FOUND" });
  assert.deepEqual(await list(alex), { relationships: [outgoing] });
  assert.deepEqual(await list(sam), { relationships: [incoming] });
  assert.deepEqual(await list(pat), { relationships: [] });

  const accepted = { playerId: alexId, status: "friends" };
  assert.deepEqual(
    await Promise.all([accept(sam, alexId), accept(sam, alexId)]),
    [accepted, accepted],
  );
  assert.deepEqual(await list(sam), { relationships: [accepted] });
  assert.deepEqual(await list(alex), {
    relationships: [{ playerId: samId, status: "friends" }],
  });
  assert.deepEqual(await send(alex, samId), {
    playerId: samId,
    status: "friends",
  });

  const crossed = await Promise.all([send(alex, patId), send(pat, alexId)]);
  assert.deepEqual(crossed.map(({ status }) => status).sort(), [
    "incoming",
    "outgoing",
  ]);
  assert.deepEqual(await list(pat), { relationships: [crossed[1]] });
}

async function checkScoringTakeoverAndAlerts(
  request,
  pushes,
  { alex, sam, pat, alexId, samId, patId },
) {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  const subscription = (name) => ({
    endpoint: `https://web.push.apple.com/${name}`,
    keys: { p256dh: `${name}-p256dh`, auth: `${name}-auth` },
  });
  const subscribe = (email, body, options) =>
    request("push/subscriptions", {
      email,
      data: body,
      status: 204,
      ...options,
    });

  await request("push/public-key", { status: 401 });
  assert.deepEqual(await request("push/public-key", { email: sam }), {
    publicKey: "test-public-key",
  });
  await subscribe(undefined, subscription("anonymous"), { status: 401 });
  await subscribe(sam, { endpoint: "not a url", keys: {} }, { status: 400 });
  await subscribe(sam, subscription("sam-phone"));
  await subscribe(sam, subscription("sam-phone"));
  await subscribe(sam, subscription("expired"));
  await subscribe(alex, subscription("alex-phone"));

  const competition = await request("competitions", {
    email: pat,
    data: { name: "Takeover", playerIds: [patId, samId, alexId] },
    status: 201,
  });
  const path = `competitions/${competition.id}`;
  const game = await request(`${path}/games`, {
    email: sam,
    data: { firstPlayerId: patId, secondPlayerId: samId, target: 11 },
    status: 201,
  });
  const gamePath = `${path}/games/${game.id}`;
  const point = (email, playerId, actionId = randomUUID(), options = {}) =>
    request(`${gamePath}/points`, {
      email,
      data: { playerId, actionId },
      ...options,
    });
  const takeOver = (email, options) =>
    request(`${gamePath}/scorer`, { email, data: {}, ...options });
  const committedBeforeTakeover = randomUUID();
  await point(sam, patId, committedBeforeTakeover);
  assert.equal(pushes.length, 0);

  await takeOver(alex, { status: 403, code: "NOT_GAME_PARTICIPANT" });
  const revision = (await request(path, { email: pat })).revision;
  const taken = await takeOver(pat);
  assert.equal(taken.creatorId, patId);
  assert.deepEqual(
    taken.players.map(({ score }) => score),
    [1, 0],
  );
  assert.equal((await request(path, { email: pat })).revision, revision + 1);
  assert.deepEqual(await takeOver(pat), taken);
  assert.equal((await request(path, { email: pat })).revision, revision + 1);
  await settle();
  assert.equal(pushes.length, 1);
  assert.deepEqual(
    pushes[0].subscriptions.map(({ endpoint }) => endpoint).sort(),
    [subscription("expired").endpoint, subscription("sam-phone").endpoint],
  );
  assert.deepEqual(pushes[0].payload, {
    kind: "takeover",
    competitionId: competition.id,
    gameId: game.id,
    scorerName: "Pat",
  });

  const scoreboard = await request(`${gamePath}/scoreboard`, { email: sam });
  assert.equal(scoreboard.organizerId, patId);
  assert.equal(scoreboard.canScore, false);
  assert.equal(scoreboard.canTakeOver, true);
  assert.equal(scoreboard.undo, undefined);
  assert.deepEqual(scoreboard.recentActionIds, [committedBeforeTakeover]);

  // The former scorer's retry of a committed point still counts as saved.
  const retried = await point(sam, patId, committedBeforeTakeover);
  assert.deepEqual(
    retried.players.map(({ score }) => score),
    [1, 0],
  );
  await point(sam, samId, randomUUID(), {
    status: 403,
    code: "NOT_GAME_ORGANIZER",
  });
  await point(pat, patId, committedBeforeTakeover, {
    status: 409,
    code: "POINT_ACTION_CONFLICT",
  });

  // 1-1 is a boundary, so Sam gets one alert and the expired endpoint is dropped.
  const boundary = randomUUID();
  const atBoundary = await point(pat, samId, boundary);
  assert.equal(atBoundary.switchHands, true);
  await point(pat, samId, boundary);
  await settle();
  assert.equal(pushes.length, 2);
  assert.deepEqual(pushes[1].payload, {
    kind: "switch_hands",
    competitionId: competition.id,
    gameId: game.id,
  });
  await point(pat, samId);
  await settle();
  assert.equal(pushes.length, 2);

  // Undoing and redoing the boundary point reaches 1-1 again.
  const undo = (kind, targetId, expectedSequence) =>
    request(`${gamePath}/${kind}`, {
      email: pat,
      data: { actionId: randomUUID(), expectedSequence, targetId },
    });
  let corrected = await request(path, { email: pat }).then(({ games }) =>
    games.find(({ id }) => id === game.id),
  );
  corrected = await undo(
    "undo",
    corrected.history.undo.targetId,
    corrected.historyVersion,
  );
  corrected = await undo(
    "undo",
    corrected.history.undo.targetId,
    corrected.historyVersion,
  );
  assert.deepEqual(
    corrected.players.map(({ score }) => score),
    [1, 0],
  );
  await undo("redo", corrected.history.redo.targetId, corrected.historyVersion);
  await settle();
  assert.equal(pushes.length, 3);
  assert.deepEqual(
    pushes[2].subscriptions.map(({ endpoint }) => endpoint),
    [subscription("sam-phone").endpoint],
  );

  // Signing out removes the subscription for that device.
  await request("push/subscriptions", {
    email: sam,
    data: { endpoint: subscription("sam-phone").endpoint },
    method: "DELETE",
    status: 204,
  });
  await request("push/subscriptions", {
    email: alex,
    data: { endpoint: subscription("alex-phone").endpoint },
    method: "DELETE",
    status: 204,
  });
  for (let count = 0; count < 4; count++) await point(pat, samId);
  await settle();
  assert.equal(pushes.length, 3);

  await request(`${path}/end`, { email: pat, data: {} });
  await takeOver(sam, { status: 409, code: "COMPETITION_ENDED" });
}

async function checkActiveGamesAndInvitations(
  request,
  { alex, sam, pat, alexId, samId, patId },
) {
  const competition = (email, name) =>
    request("competitions", {
      email,
      data: { name, playerIds: [alexId, samId, patId] },
      status: 201,
    });
  const first = await competition(alex, "First table");
  const second = await competition(pat, "Second table");
  const start = (competition, email, firstPlayerId, status = 201) =>
    request(`competitions/${competition.id}/games`, {
      email,
      data: { firstPlayerId, secondPlayerId: samId, target: 11 },
      status,
    });
  const active = (email) => request("competitions/active-games", { email });
  const list = (email) => request("game-invitations", { email });
  const abandon = (game, email, status = 200) =>
    request(`competitions/${game.competitionId}/games/${game.id}/abandon`, {
      email,
      data: {},
      status,
    });

  await request("competitions/active-games", { status: 401 });
  const outcomes = await Promise.all([
    start(first, alex, alexId, [201, 409]),
    start(second, pat, patId, [201, 409]),
  ]);
  const game = outcomes.find(({ id }) => id);
  const conflict = outcomes.find(({ code }) => code);
  assert.equal(conflict.code, "PLAYER_ALREADY_IN_GAME");
  const creator = game.creatorId === alexId ? alex : pat;
  const outsider = creator === alex ? pat : alex;
  const expected = {
    gameId: game.id,
    competitionId: game.competitionId,
    competitionName:
      game.competitionId === first.id ? "First table" : "Second table",
    ownScore: 0,
    opponentScore: 0,
  };
  assert.deepEqual(await active(sam), {
    games: [{ ...expected, opponentName: creator === alex ? "Alex" : "Pat" }],
  });
  assert.deepEqual(await active(creator), {
    games: [{ ...expected, opponentName: "Sam" }],
  });
  assert.deepEqual(await active(outsider), { games: [] });
  assert.equal((await list(sam)).invitations.length, 1);
  const previous = (await list(sam)).invitations[0];
  await abandon(game, outsider, 403);
  await abandon(game, sam);
  assert.deepEqual(await active(sam), { games: [] });
  assert.deepEqual(await list(sam), { invitations: [] });
  const next = await start(first, alex, alexId);
  const current = (await list(sam)).invitations;
  assert.equal(current.length, 1);
  assert.equal(current[0].gameId, next.id);
  // A stale dismissal cannot consume the newest notice.
  await request(`game-invitations/${previous.id}/acknowledge`, {
    email: sam,
    data: {},
  });
  assert.deepEqual((await list(sam)).invitations, current);
  await request(`game-invitations/${current[0].id}/acknowledge`, {
    email: sam,
    data: {},
  });
  assert.deepEqual(await list(sam), { invitations: [] });
  assert.equal((await active(sam)).games[0].gameId, next.id);
  await abandon(next, alex);
}

async function checkCompetitionApi(
  database,
  request,
  { alex, sam, pat, alexId, samId, patId },
) {
  const unknown = randomUUID();
  await request("competitions", { status: 401 });
  await request("competitions", {
    email: "unregistered@example.com",
    status: 401,
  });
  await request("competitions/missing", { email: sam, status: 404 });

  await request("competitions/missing/games", {
    email: alex,
    data: { firstPlayerId: alexId, secondPlayerId: samId, target: 11 },
    status: 404,
  });
  for (const name of [undefined, null, 123, "", " \t\n\u00a0"]) {
    await request("competitions", {
      email: alex,
      data: { name, playerIds: [alexId, samId] },
      status: 400,
      code: "INVALID_INPUT",
    });
  }

  const createCompetition = (playerIds, status) =>
    request("competitions", {
      email: alex,
      data: { name: " Friday Doubles ", playerIds },
      status,
    });
  await createCompetition([alexId], 400);
  await createCompetition([alexId, alexId.toUpperCase()], 400);
  await createCompetition([alexId, unknown], 400);
  assert.deepEqual(await request("competitions", { email: pat }), {
    competitions: [],
  });

  const competition = await createCompetition([alexId, samId, patId], 201);
  const competitionPath = `competitions/${competition.id}`;
  assert.equal(competition.status, "open");
  assert.equal(competition.revision, undefined);
  assert.equal((await request(competitionPath, { email: alex })).revision, 0);
  assert.equal(competition.name, "Friday Doubles");
  assert.equal(competition.type, "free-form");
  assert.deepEqual(competition.roster, [
    { id: alexId, displayName: "Alex", avatarUrl: null },
    { id: patId, displayName: "Pat", avatarUrl: null },
    { id: samId, displayName: "Sam", avatarUrl: null },
  ]);
  assert.deepEqual(competition.organizer, competition.roster[0]);
  assert.deepEqual(competition.games, []);
  assert.deepEqual(await request(competitionPath, { email: pat }), {
    ...competition,
    revision: 0,
  });
  const { games: _games, revision: _revision, ...summary } = competition;
  assert.deepEqual(await request("competitions", { email: sam }), {
    competitions: [summary],
  });

  const createGame = (target, status = 201, secondPlayerId = samId) =>
    request(`${competitionPath}/games`, {
      email: pat,
      data: { firstPlayerId: patId, secondPlayerId, target },
      status,
    });
  await createGame(12, 400);
  const invitations = (email) => request("game-invitations", { email });
  const acknowledge = (id, email, status = 200) =>
    request(`game-invitations/${id}/acknowledge`, { email, data: {}, status });
  await request("game-invitations", { status: 401 });
  await request("game-invitations", {
    email: "unregistered@example.com",
    status: 401,
  });
  assert.deepEqual(await invitations(alex), { invitations: [] });
  await createGame(11, 400, patId);
  await request(`${competitionPath}/games`, {
    email: pat,
    data: { firstPlayerId: alexId, secondPlayerId: samId, target: 11 },
    status: 400,
    code: "INVALID_GAME_PLAYERS",
  });
  assert.equal((await request(competitionPath, { email: alex })).revision, 0);
  assert.deepEqual(await invitations(pat), { invitations: [] });
  await createGame(11, 400, unknown);

  const game11 = await createGame(11);
  assert.equal((await createGame(21, 409)).code, "PLAYER_ALREADY_IN_GAME");
  const savedRevision = async () =>
    (await request(competitionPath, { email: alex })).revision;
  assert.equal(await savedRevision(), 1);
  assert.equal(game11.creatorId, patId);
  assert.deepEqual(await invitations(alex), { invitations: [] });
  assert.deepEqual(await invitations(pat), { invitations: [] });
  const samInvitations = (await invitations(sam)).invitations;
  const invitation = samInvitations.find(({ gameId }) => gameId === game11.id);
  assert.ok(invitation);
  assert.equal(invitation.competitionId, competition.id);
  assert.equal(invitation.competitionName, competition.name);
  await acknowledge(invitation.id, alex, 404);
  assert.deepEqual((await invitations(sam)).invitations, samInvitations);
  await acknowledge(invitation.id, sam);
  await acknowledge(invitation.id, sam);
  assert.ok(
    !(await invitations(sam)).invitations.some(
      ({ id }) => id === invitation.id,
    ),
  );
  assert.equal(game11.status, "in_progress");
  assert.equal(game11.tied, false);
  assert.deepEqual(
    game11.players.map(({ score }) => score),
    [0, 0],
  );

  const point = (
    game,
    playerId,
    { actionId = randomUUID(), email = pat, status, code } = {},
  ) =>
    request(`${competitionPath}/games/${game.id}/points`, {
      email,
      data: { playerId, actionId },
      status,
      code,
    });
  await point(game11, samId, {
    email: alex,
    status: 403,
    code: "NOT_GAME_ORGANIZER",
  });
  await point(game11, alexId, { status: 400, code: "INVALID_SCORING_PLAYER" });
  await point({ id: unknown }, samId, {
    status: 404,
    code: "COMPETITION_GAME_NOT_FOUND",
  });
  await point(game11, samId, {
    email: sam,
    status: 403,
    code: "NOT_GAME_ORGANIZER",
  });
  const actionId = randomUUID();
  const duplicate = await Promise.all([
    point(game11, patId, { actionId }),
    point(game11, patId, { actionId }),
  ]);
  for (const result of duplicate) {
    assert.deepEqual(
      result.players.map(({ score }) => score),
      [1, 0],
    );
  }
  await point(game11, samId, {
    email: pat,
    actionId,
    status: 409,
    code: "POINT_ACTION_CONFLICT",
  });

  assert.equal(await savedRevision(), 2);

  async function finishAtDeuce(game, firstPlayerPoints) {
    for (let score = firstPlayerPoints; score < game.target - 1; score++) {
      await point(game, patId);
    }
    let result;
    for (let score = 0; score < game.target - 1; score++) {
      result = await point(game, samId);
    }
    assert.equal(result.tied, true);
    result = await point(game, patId);
    assert.equal(result.tied, false);
    assert.equal(result.status, "in_progress");
    assert.equal(result.winnerId, null);

    const winningActionId = randomUUID();
    result = await point(game, patId, { actionId: winningActionId });
    assert.equal(result.status, "finished");
    assert.equal(result.winnerId, patId);
    assert.deepEqual(
      result.players.map(({ score }) => score),
      [game.target + 1, game.target - 1],
    );
    const finishedRevision = await savedRevision();
    assert.deepEqual(
      await point(game, patId, { actionId: winningActionId }),
      result,
    );
    await point(game, samId, { status: 409, code: "GAME_NOT_IN_PROGRESS" });
    assert.equal(await savedRevision(), finishedRevision);
    return result;
  }

  const finished11 = await finishAtDeuce(game11, 1);
  const dismiss = (game, options = {}) =>
    request(`${competitionPath}/games/${game.id}/dismiss`, {
      email: pat,
      data: { expectedHistoryVersion: game.historyVersion },
      ...options,
    });
  const beforeDismissal = await savedRevision();
  await dismiss(finished11, {
    email: sam,
    status: 403,
    code: "NOT_GAME_ORGANIZER",
  });
  await dismiss(
    { ...finished11, historyVersion: finished11.historyVersion - 1 },
    {
      status: 409,
      code: "FINISH_UNAVAILABLE",
    },
  );
  assert.equal(await savedRevision(), beforeDismissal);
  const dismissed11 = { ...finished11, dismissalRevision: beforeDismissal + 1 };
  assert.deepEqual(
    await Promise.all([dismiss(finished11), dismiss(finished11)]),
    [dismissed11, dismissed11],
  );
  assert.equal(await savedRevision(), dismissed11.dismissalRevision);
  assert.deepEqual(
    (await request(competitionPath, { email: sam })).games.find(
      ({ id }) => id === game11.id,
    ),
    dismissed11,
  );
  const rematch = (game, options = {}) =>
    request(`${options.path ?? competitionPath}/games/${game.id}/rematch`, {
      email: pat,
      data: {},
      status: 201,
      ...options,
    });
  const game21 = await createGame(21);
  await rematch(game21, { status: 409, code: "GAME_NOT_FINISHED" });
  await rematch(finished11, { status: 409, code: "PLAYER_ALREADY_IN_GAME" });
  const finishedView = await request(
    `${competitionPath}/games/${finished11.id}/scoreboard`,
    { email: pat },
  );
  assert.equal(finishedView.winnerId, finished11.winnerId);
  const undoWinning = {
    actionId: randomUUID(),
    expectedSequence: finishedView.historyVersion,
    targetId: finishedView.undo.targetId,
  };
  await request(`${competitionPath}/games/${finished11.id}/undo`, {
    email: pat,
    data: undoWinning,
    status: 409,
    code: "PLAYER_ALREADY_IN_GAME",
  });
  assert.equal(
    (
      await request(`${competitionPath}/games/${finished11.id}/scoreboard`, {
        email: pat,
      })
    ).historyVersion,
    finishedView.historyVersion,
  );
  await rematch(finished11, { email: undefined, status: 401 });
  const beforeDeniedRematch = await request(competitionPath, { email: alex });
  await rematch(finished11, {
    email: alex,
    status: 403,
    code: "NOT_GAME_ORGANIZER",
  });
  assert.deepEqual(
    await request(competitionPath, { email: alex }),
    beforeDeniedRematch,
  );
  const unrelated = await createCompetition([samId, patId], 201);
  await rematch(finished11, {
    path: `competitions/${unrelated.id}`,
    status: 404,
    code: "COMPETITION_GAME_NOT_FOUND",
  });
  const finished21 = await finishAtDeuce(game21, 0);
  const rematchAction = {
    actionId: randomUUID(),
    expectedHistoryVersion: finished21.historyVersion,
  };
  await rematch(finished21, {
    data: {
      ...rematchAction,
      expectedHistoryVersion: finished21.historyVersion - 1,
    },
    status: 409,
    code: "STALE_GAME_HISTORY",
  });
  const [replay, concurrentReplay] = await Promise.all([
    rematch(finished21, {
      email: pat,
      data: { ...rematchAction, firstPlayerId: patId, target: 11 },
    }),
    rematch(finished21, {
      data: { ...rematchAction, actionId: randomUUID() },
    }),
    dismiss(finished21, { status: [200, 409] }),
  ]);
  assert.equal(concurrentReplay.id, replay.id);
  assert.deepEqual(await rematch(finished21, { data: rematchAction }), replay);
  await rematch(finished21, {
    data: {
      ...rematchAction,
      actionId: randomUUID(),
      expectedHistoryVersion: finished21.historyVersion - 1,
    },
    status: 409,
    code: "STALE_GAME_HISTORY",
  });
  await dismiss(finished21, { status: 409, code: "FINISH_UNAVAILABLE" });
  assert.notEqual(replay.id, finished21.id);
  assert.equal(replay.competitionId, competition.id);
  assert.equal(replay.rematchOfId, finished21.id);
  assert.equal(replay.createdRevision, await savedRevision());
  assert.equal(
    (await invitations(sam)).invitations.filter(
      ({ gameId }) => gameId === replay.id,
    ).length,
    1,
  );
  const rematchSnapshot = await request(competitionPath, { email: sam });
  assert.deepEqual(rematchSnapshot.games[0], replay);
  assert.equal(replay.creatorId, patId);
  assert.equal(replay.target, 21);
  assert.equal(replay.status, "in_progress");
  assert.equal(replay.winnerId, null);
  assert.deepEqual(
    replay.players,
    finished21.players.map(({ id }) => ({ id, score: 0 })),
  );
  const abandon = (game, email = alex) =>
    request(`${competitionPath}/games/${game.id}/abandon`, { email, data: {} });
  const abandonedReplay = await abandon(replay, sam);
  const abandoned = await createGame(21);
  assert.equal(abandoned.rematchOfId, null);
  assert.equal(abandoned.createdRevision, null);
  await point(abandoned, samId);
  const partial = await abandon(abandoned, pat);
  const single = await createGame(11);
  const abandonPath = `${competitionPath}/games/${single.id}/abandon`;
  const abandonedSingle = await request(abandonPath, { email: sam, data: {} });
  assert.equal(abandonedSingle.status, "abandoned");
  assert.ok(Number.isFinite(Date.parse(abandonedSingle.endedAt)));
  assert.deepEqual(
    await request(abandonPath, { email: alex, data: {} }),
    abandonedSingle,
  );
  await point(single, patId, { status: 409, code: "GAME_NOT_IN_PROGRESS" });
  assert.ok(Number.isFinite(Date.parse(finished11.endedAt)));
  const historyGame = await createGame(11);
  const rallyHistory = (game, options = {}) =>
    request(`${options.path ?? competitionPath}/games/${game.id}/history`, {
      email: alex,
      ...options,
    });
  assert.deepEqual(await rallyHistory(historyGame), {
    gameId: historyGame.id,
    historyVersion: historyGame.historyVersion,
    rallies: [],
  });
  await rallyHistory(historyGame, { email: undefined, status: 401 });
  await rallyHistory(historyGame, {
    path: `competitions/${unrelated.id}`,
    status: 404,
    code: "COMPETITION_GAME_NOT_FOUND",
  });
  const firstPoint = randomUUID();
  const secondPoint = randomUUID();
  const wearScoreboard = (game, options = {}) =>
    request(`${options.path ?? competitionPath}/games/${game.id}/scoreboard`, {
      email: pat,
      ...options,
    });
  const firstView = await wearScoreboard(historyGame);
  assert.equal(firstView.canScore, true);
  assert.deepEqual(firstView.game, {
    accountId: patId,
    competitionId: competition.id,
    gameId: historyGame.id,
  });
  await wearScoreboard(historyGame, { email: undefined, status: 401 });
  await wearScoreboard(historyGame, {
    email: alex,
    status: 403,
    code: "NOT_GAME_PARTICIPANT",
  });
  await wearScoreboard(historyGame, {
    path: `competitions/${unrelated.id}`,
    status: 404,
    code: "COMPETITION_GAME_NOT_FOUND",
  });
  await point(historyGame, patId, { actionId: firstPoint });
  let corrected = await point(historyGame, samId, { actionId: secondPoint });
  const savedView = await wearScoreboard(historyGame);
  assert.equal(savedView.switchHands, true);
  assert.equal(savedView.target, 11);
  assert.equal(savedView.organizerId, patId);
  assert.equal(savedView.canTakeOver, false);
  assert.deepEqual(savedView.recentActionIds, [secondPoint, firstPoint]);
  assert.equal(corrected.switchHands, true);
  assert.deepEqual(
    savedView.players.map(({ id, score }) => ({ id, score })),
    corrected.players,
  );
  assert.equal(savedView.undo.targetId, secondPoint);
  const opponentView = await wearScoreboard(historyGame, {
    email: sam,
  });
  assert.equal(opponentView.canScore, false);
  assert.equal(opponentView.canTakeOver, true);
  assert.equal(opponentView.organizerName, savedView.organizerName);
  assert.equal(opponentView.undo, undefined);
  const rematchedView = await wearScoreboard(finished21);
  assert.equal(rematchedView.canFinish, false);
  assert.equal(rematchedView.canRematch, false);
  assert.deepEqual(rematchedView.rematch, {
    gameId: replay.id,
    createdRevision: replay.createdRevision,
  });
  assert.equal(rematchedView.undo, null);
  const correct = (direction, targetId, actionId = randomUUID()) =>
    request(`${competitionPath}/games/${historyGame.id}/${direction}`, {
      email: pat,
      data: {
        actionId,
        expectedSequence: corrected.historyVersion,
        targetId,
      },
    });
  const firstUndo = randomUUID();
  corrected = await correct("undo", secondPoint, firstUndo);
  corrected = await correct("undo", firstPoint);
  assert.deepEqual((await rallyHistory(historyGame)).rallies, []);
  corrected = await correct("redo", firstPoint);
  corrected = await correct("redo", secondPoint);
  assert.deepEqual((await rallyHistory(historyGame)).rallies, [
    { playerId: patId, scores: { [patId]: 1, [samId]: 0 } },
    { playerId: samId, scores: { [patId]: 1, [samId]: 1 } },
  ]);
  corrected = await correct("undo", secondPoint);
  const newPoint = await point(historyGame, patId);
  const correctedRallies = [
    { playerId: patId, scores: { [patId]: 1, [samId]: 0 } },
    { playerId: patId, scores: { [patId]: 2, [samId]: 0 } },
  ];
  assert.deepEqual(await rallyHistory(historyGame), {
    gameId: historyGame.id,
    historyVersion: newPoint.historyVersion,
    rallies: correctedRallies,
  });

  const end = (email = alex, status, code) =>
    request(`${competitionPath}/end`, { email, data: {}, status, code });
  await end(sam, 403, "NOT_COMPETITION_ORGANIZER");
  const raceAction = randomUUID();
  // Observe the response directly so either valid serialization can be tested.
  const [ended, race] = await Promise.all([
    end(),
    point(historyGame, patId, { actionId: raceAction, status: [200, 409] }),
  ]);
  assert.equal(ended.status, "ended");
  const closedView = await wearScoreboard(historyGame);
  assert.equal(closedView.competitionOpen, false);
  assert.equal(closedView.canScore, false);
  assert.equal(closedView.undo, null);
  assert.ok(Number.isFinite(Date.parse(ended.endedAt)));
  const results = new Map(ended.games.map((game) => [game.id, game]));
  assert.deepEqual(results.get(game11.id), dismissed11);
  assert.deepEqual(results.get(game21.id), {
    ...finished21,
    historyVersion: finished21.historyVersion + 1,
  });
  assert.deepEqual(results.get(replay.id), abandonedReplay);
  assert.deepEqual(results.get(abandoned.id), partial);
  assert.equal(results.get(historyGame.id).status, "abandoned");
  assert.equal(results.get(historyGame.id).players[0].score, race.code ? 2 : 3);
  if (!race.code)
    correctedRallies.push({
      playerId: patId,
      scores: { [patId]: 3, [samId]: 0 },
    });
  const endedRevision = await savedRevision();
  assert.deepEqual(await end(), ended);
  assert.deepEqual(await request(competitionPath, { email: sam }), {
    ...ended,
    revision: endedRevision,
  });
  await createGame(11, 409);
  await rematch(finished21, { status: 409, code: "COMPETITION_ENDED" });
  await point(abandoned, samId, { status: 409, code: "GAME_NOT_IN_PROGRESS" });
  await assertGameHistory(database, ended);
  assert.deepEqual((await rallyHistory(historyGame)).rallies, correctedRallies);
  const locked = await rallyHistory(finished21);
  assert.equal(locked.historyVersion, finished21.historyVersion + 1);
  assert.deepEqual(locked.rallies.at(-1), {
    playerId: patId,
    scores: { [patId]: 22, [samId]: 20 },
  });
}

test("account deletion completes durable, verified erasure while unrelated scoring continues", async (t) => {
  const local = localBindings(t);
  const database = await postgresTestDatabase(t);
  const bucket = await local.getR2Bucket("AVATARS");

  const departed = {
    email: "former@example.test",
    name: "Former Player",
    id: randomUUID(),
  };
  const maya = { email: "maya@example.test", name: "Maya", id: randomUUID() };
  const alex = { email: "alex@example.test", name: "Alex", id: randomUUID() };
  const june = { email: "june@example.test", name: "June", id: randomUUID() };
  const lee = { email: "lee@example.test", name: "Lee", id: randomUUID() };
  const ari = { email: "ari@example.test", name: "Ari", id: randomUUID() };
  const createdAt = new Date().toISOString();
  for (const player of [departed, maya, alex, june, lee, ari]) {
    await database
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(player.id, player.email, player.name, createdAt)
      .run();
  }
  const oldCompetition = randomUUID();
  await database
    .prepare(
      "INSERT INTO competitions (id, organizer_id, name, created_at) VALUES (?, ?, ?, ?)",
    )
    .bind(oldCompetition, maya.id, "Existing competition", createdAt)
    .run();
  const legacyGameId = randomUUID();
  await database.batch([
    ...[maya.id, alex.id].map((playerId) =>
      database
        .prepare("INSERT INTO competition_roster VALUES (?, ?)")
        .bind(oldCompetition, playerId),
    ),
    database
      .prepare(`
      INSERT INTO competition_games (
        id, competition_id, creator_id, first_player_id, second_player_id, target, created_at, first_score, second_score
      ) VALUES (?, ?, ?, ?, ?, 11, ?, 4, 3)
    `)
      .bind(legacyGameId, oldCompetition, maya.id, maya.id, alex.id, createdAt),
  ]);
  assert.deepEqual(
    await database
      .prepare(
        "SELECT first_score, second_score, scoring_mode, scoring_mode_version FROM competition_games WHERE id = ?",
      )
      .bind(legacyGameId)
      .first(),
    {
      first_score: 4,
      second_score: 3,
      scoring_mode: "single",
      scoring_mode_version: 0,
    },
  );
  assert.equal(
    await database
      .prepare("SELECT organizer_id FROM competitions WHERE id = ?")
      .bind(oldCompetition)
      .first("organizer_id"),
    maya.id,
  );

  const { NestFactory } = await import("@nestjs/core");
  const { AppModule } = await import("../apps/backend/dist/app.module.js");
  const { apiValidation } = await import("../apps/backend/dist/api-errors.js");
  const { SessionBootstrapService } = await import(
    "../apps/backend/dist/sessions/session-bootstrap.service.js"
  );
  const { issueAccessToken } = await import(
    "../apps/backend/dist/sessions/access-token.js"
  );
  const { credentialDigest } = await import(
    "../apps/backend/dist/sessions/session-credential.js"
  );
  await import("reflect-metadata");
  t.mock.method(console, "warn", () => {});
  for (const [name, value] of Object.entries({
    APPLICATION_SESSION_KEY_ID: "deletion-test",
    APPLICATION_SESSION_KEYS: JSON.stringify({
      "deletion-test": randomBytes(32).toString("base64url"),
    }),
    APPLICATION_SESSION_RECOVERY_KEY: randomBytes(32).toString("base64url"),
  })) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
    process.env[name] = value;
  }
  async function startProcessor() {
    const processor = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    processor.useBodyParser("raw", {
      type: "application/octet-stream",
      limit: "5mb",
    });
    processor.useGlobalPipes(apiValidation);
    processor.setGlobalPrefix("api");
    syntheticFirebase(t, processor);
    t.mock.method(
      processor.get(FirebaseIdentityService),
      "deleteUser",
      async (uid) => {
        deletedUids.add(uid);
      },
    );
    installAvatarMock(processor);
    await processor.listen(0, "127.0.0.1");
    return processor;
  }
  const deletedUids = new Set();
  let failPurge = true;
  let purges = 0;
  let letUploadFinish;
  let uploadStarted;
  const started = new Promise((resolve) => {
    uploadStarted = resolve;
  });
  const held = new Promise((resolve) => {
    letUploadFinish = resolve;
  });
  let inFlightAvatar;
  let holdUpload = false;
  function installAvatarMock(processor) {
    fixtureAvatarStore(t, processor, bucket, {
      async beforePut(key) {
        if (holdUpload && key.startsWith(`${departed.id}/`)) {
          inFlightAvatar = key;
          uploadStarted();
          await held;
        }
      },
      beforePurge() {
        purges++;
        if (failPurge) throw unavailablePhotoStore();
      },
    });
  }
  let app = await startProcessor();
  let authFixture = fixtureSessions(app, database);
  database.onCleanup(() => app.close());
  let appUrl = await app.getUrl();
  const http = fetch;

  async function send(path, player, body, status = 200, headers = {}) {
    const response = await http(`${appUrl}/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(player && {
          Authorization: `Bearer ${path === "me/deletion" || path === "session/bootstrap" ? firebaseProof(player.email) : await authFixture.bearer(player.email)}`,
        }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(data)}`);
    return data;
  }
  // The legacy migration fixture has served its purpose. End it before fresh games.
  await send(`competitions/${oldCompetition}/end`, maya, {});
  const playerIds = [departed.id, maya.id, alex.id, june.id, lee.id, ari.id];
  const transferred = await send(
    "competitions",
    departed,
    { name: "Former Player cup", playerIds },
    201,
  );
  const closed = await send(
    "competitions",
    departed,
    { name: "Weekend cup", playerIds },
    201,
  );
  const createGame = (competition, scorer, opponent) =>
    send(
      `competitions/${competition.id}/games`,
      scorer,
      {
        firstPlayerId: scorer.id,
        secondPlayerId: opponent.id,
        target: 11,
      },
      201,
    );
  const gamePath = (game) =>
    `competitions/${game.competitionId}/games/${game.id}`;
  const point = (game, scorer, recipient = scorer, status = 200) =>
    send(
      `${gamePath(game)}/points`,
      scorer,
      { playerId: recipient.id, actionId: randomUUID() },
      status,
    );
  const affected = await createGame(transferred, departed, june);
  let result;
  for (let i = 0; i < 11; i++) result = await point(affected, departed);
  assert.equal(result.status, "finished");
  const rematch = await send(
    `${gamePath(affected)}/rematch`,
    departed,
    {},
    201,
  );
  const kept = await createGame(transferred, maya, alex);
  const finished = await createGame(closed, lee, ari);
  for (let i = 0; i < 11; i++) await point(finished, lee);
  const abandoned = await createGame(closed, lee, ari);
  await point(abandoned, lee);

  const session = await app
    .get(SessionBootstrapService)
    .bootstrapFirebase(testIdentity(departed.email));
  const issued = Math.floor(Date.now() / 1000);
  const access = issueAccessToken(
    {
      id: session.session,
      playerId: departed.id,
      expiresAt: session.expiresAt,
    },
    issued,
  );
  const oldGrant = randomBytes(32).toString("base64url");
  await database.batch([
    database
      .prepare(
        "INSERT INTO watch_readiness(session_id, expires_at) VALUES (?, ?)",
      )
      .bind(session.session, issued + 600),
    database
      .prepare("INSERT INTO application_registration_grants VALUES (?, ?, ?)")
      .bind(credentialDigest(oldGrant), departed.email, issued + 600),
    database
      .prepare("INSERT INTO application_session_consumed_tokens VALUES (?, ?)")
      .bind(session.session, "old-refresh"),
    database
      .prepare(
        "INSERT INTO application_session_recoveries VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        session.session,
        randomUUID(),
        "old",
        "new",
        "encrypted",
        issued + 120,
      ),
    database
      .prepare("INSERT INTO player_friendships VALUES (?, ?, ?, ?)")
      .bind(...[departed.id, maya.id].sort(), departed.id, createdAt),
    database
      .prepare("INSERT INTO push_subscriptions VALUES (?, ?, ?, ?, ?, ?, NULL)")
      .bind(
        randomUUID(),
        departed.id,
        "https://push.example.test/former",
        "p256",
        "auth",
        createdAt,
      ),
  ]);
  const photo = `${departed.id}/${randomUUID()}.webp`;
  const retiredPhoto = `${departed.id}/${randomUUID()}.webp`;
  const otherPhoto = `${maya.id}/${randomUUID()}.webp`;
  for (const key of [photo, retiredPhoto, otherPhoto])
    await bucket.put(key, "fictional photo");
  await database.batch([
    database
      .prepare("UPDATE players SET avatar_key = ? WHERE id = ?")
      .bind(photo, departed.id),
    database
      .prepare("INSERT INTO avatar_cleanup VALUES (?, ?)")
      .bind(retiredPhoto, createdAt),
  ]);

  const sharp = (await import("sharp")).default;
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const departedToken = await authFixture.bearer(departed.email);
  holdUpload = true;
  const upload = http(`${appUrl}/api/me/avatar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      Authorization: `Bearer ${departedToken}`,
    },
    body: image,
  });
  await started;
  const handoffs = [{ competitionId: transferred.id, playerId: maya.id }];
  const confirmation = { playerId: departed.id, confirmed: true, handoffs };
  await send("me/deletion", maya, confirmation, 409);
  await send(
    "me/deletion",
    departed,
    { ...confirmation, confirmed: false },
    400,
  );
  const options = await send("me/deletion", departed);
  assert.equal(options.player.id, departed.id);
  assert.equal(options.competitions.length, 2);
  assert.ok(
    options.competitions.every(
      (competition) => competition.successors.length === playerIds.length - 1,
    ),
  );

  const deletionStreams = await Promise.all(
    [transferred, closed].map(async (competition) => {
      const stream = await subscribeCompetition(
        http,
        `${appUrl}/api/competitions/${competition.id}/events`,
        await authFixture.bearer(maya.email),
      );
      assert.deepEqual(await stream.read(), { event: "ready", data: {} });
      return { competition, stream };
    }),
  );
  const origin = "https://deletion.example.test";
  const revisionHints = [];
  const env = {
    DB: database,
    PING_PONG: {
      getByName: () => ({
        fetch(incoming) {
          const url = new URL(incoming.url);
          return http(new Request(appUrl + url.pathname, incoming));
        },
      }),
    },
    COMPETITION_EVENTS: {
      getByName: (id) => ({
        async publish(revision) {
          revisionHints.push({ id, revision });
        },
      }),
    },
  };
  const ctx = { access: { getIdentity: () => ({ email: departed.email }) } };
  const crossOrigin = await fetchPrivateSite(
    new Request(`${origin}/api/me/deletion`, {
      method: "POST",
      headers: {
        Origin: "https://other.example.test",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(confirmation),
    }),
    env,
    ctx,
  );
  assert.equal(crossOrigin.status, 403);
  const spoofedJob = await fetchPrivateSite(
    new Request(`${origin}/api/internal/account-deletion`, {
      method: "POST",
      headers: { "X-Ping-Pong-Account-Deletion-Job": "1" },
    }),
    env,
    ctx,
  );
  assert.equal(spoofedJob.status, 404);

  await Promise.all([
    send("me/deletion", departed, confirmation, 202),
    send("me/deletion", departed, confirmation, 202),
  ]);
  assert.equal(
    await database
      .prepare("SELECT count(*) AS total FROM account_deletions")
      .first("total"),
    1,
  );
  assert.equal((await send("me/deletion", departed)).status, "queued");
  await send("me", undefined, undefined, 401, {
    "X-Ping-Pong-Require-App-Session": "1",
    Authorization: `Bearer ${access.token}`,
  });
  await send("session/refresh", undefined, { operationId: randomUUID() }, 401, {
    "X-Ping-Pong-Session-Route": "refresh",
    Authorization: `Bearer ${session.session}.${session.refreshToken}`,
  });
  await send(
    "session/registration",
    undefined,
    { displayName: "Stale grant" },
    401,
    {
      "X-Ping-Pong-Session-Route": "registration",
      Authorization: `Bearer ${oldGrant}`,
    },
  );
  await send("session/bootstrap", departed, {}, 403, {
    "X-Ping-Pong-Session-Route": "bootstrap",
  });
  await send(
    "players",
    departed,
    { email: departed.email, displayName: "Replacement" },
    404,
  );
  await send(`${gamePath(rematch)}/scoreboard`, maya, undefined, 404);
  await point(rematch, maya, maya, 404);
  await point(rematch, departed, departed, 401);
  assert.ok(
    (await send("players", maya)).players.every(
      (player) => player.id !== departed.id,
    ),
  );
  assert.deepEqual((await send("me/friendships", maya)).relationships, []);
  assert.ok(
    (await send("stats/opponents", maya)).opponents.every(
      ({ id }) => id !== departed.id,
    ),
  );
  const avatar = await http(
    `${appUrl}/api/players/${photo.replace("/", "/avatar/")}`,
    {
      headers: {
        Authorization: `Bearer ${await authFixture.bearer(maya.email)}`,
      },
    },
  );
  assert.equal(avatar.status, 404);

  const { AccountDeletionService } = await import(
    "../apps/backend/dist/account-deletion/account-deletion.service.js"
  );
  const run = async () => {
    const result = await app.get(AccountDeletionService).runScheduled();
    revisionHints.push(...result.revisions);
  };
  await database
    .prepare("UPDATE account_deletions SET lease_id = 'stale', lease_until = ?")
    .bind(Date.now() + 30_000)
    .run();
  await run();
  assert.equal(purges, 0);
  await database.prepare("UPDATE account_deletions SET lease_until = 1").run();
  letUploadFinish();
  assert.equal((await upload).status, 503);

  const [, , concurrent] = await Promise.all([run(), run(), point(kept, maya)]);
  assert.equal(concurrent.players.find(({ id }) => id === maya.id).score, 1);
  const job = await database
    .prepare("SELECT * FROM account_deletions WHERE player_id = ?")
    .bind(departed.id)
    .first();
  assert.ok(
    job,
    "The account must stay fenced after partial failure or a bounded processing slice",
  );
  assert.equal(
    (await send(`competitions/${transferred.id}`, maya)).organizer.id,
    maya.id,
  );

  for (let attempt = 0; attempt < 8 && purges === 0; attempt++) await run();
  assert.equal(purges, 1, "The first avatar purge fails and backs off");
  assert.equal(
    await database
      .prepare("SELECT failures FROM account_deletions")
      .first("failures"),
    1,
  );
  assert.equal((await send("me/deletion", departed)).status, "queued");
  assert.ok(await bucket.head(inFlightAvatar));

  // A revoked session cannot reach a new object upload after deletion acceptance.
  const rejectedUpload = await http(`${appUrl}/api/me/avatar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      Authorization: `Bearer ${departedToken}`,
    },
    body: image,
  });
  assert.equal(rejectedUpload.status, 401);
  for (const { competition, stream } of deletionStreams) {
    await stream.revision(
      (await send(`competitions/${competition.id}`, maya)).revision,
    );
    await stream.close();
  }
  await bucket.delete(retiredPhoto);
  failPurge = false;
  await app.close();
  app = await startProcessor();
  authFixture = fixtureSessions(app, database);
  appUrl = await app.getUrl();
  await database.prepare("UPDATE account_deletions SET available_at = 0").run();
  await run();
  assert.equal(
    await database
      .prepare("SELECT count(*) AS total FROM account_deletions")
      .first("total"),
    0,
  );
  assert.equal(
    await database
      .prepare("SELECT id FROM players WHERE id = ?")
      .bind(departed.id)
      .first(),
    null,
  );
  assert.equal(
    (await bucket.list({ prefix: `${departed.id}/` })).objects.length,
    0,
  );
  assert.ok(await bucket.head(otherPhoto));

  for (const [statement, value] of [
    ["SELECT 1 FROM application_sessions WHERE player_id = ?", departed.id],
    ["SELECT 1 FROM watch_readiness WHERE session_id = ?", session.session],
    [
      "SELECT 1 FROM application_session_consumed_tokens WHERE session_id = ?",
      session.session,
    ],
    [
      "SELECT 1 FROM application_session_recoveries WHERE session_id = ?",
      session.session,
    ],
    [
      "SELECT 1 FROM application_registration_grants WHERE email = ?",
      departed.email,
    ],
    [
      "SELECT 1 FROM player_friendships WHERE ? IN (first_player_id, second_player_id)",
      departed.id,
    ],
    ["SELECT 1 FROM push_subscriptions WHERE player_id = ?", departed.id],
    ["SELECT 1 FROM game_invitations WHERE recipient_id = ?", departed.id],
    ["SELECT 1 FROM avatar_cleanup WHERE object_key = ?", retiredPhoto],
    ["SELECT 1 FROM game_commands WHERE game_id = ?", affected.id],
    ["SELECT 1 FROM game_events WHERE game_id = ?", rematch.id],
    ["SELECT 1 FROM competition_roster WHERE player_id = ?", departed.id],
  ])
    assert.equal(
      await database.prepare(statement).bind(value).first(),
      null,
      statement,
    );

  const surviving = await send(`competitions/${transferred.id}`, maya);
  assert.equal(surviving.status, "open");
  assert.equal(surviving.organizer.id, maya.id);
  assert.ok(!surviving.name.includes(departed.name));
  assert.deepEqual(
    surviving.games.map(({ id }) => id),
    [kept.id],
  );
  assert.equal(
    (await send(`${gamePath(kept)}/history`, maya)).rallies.length,
    1,
  );
  const closedView = await send(`competitions/${closed.id}`, alex);
  assert.equal(closedView.organizer, null);
  assert.equal(closedView.status, "ended");
  assert.equal(
    closedView.games.find(({ id }) => id === finished.id).status,
    "finished",
  );
  assert.equal(
    closedView.games.find(({ id }) => id === abandoned.id).status,
    "abandoned",
  );
  assert.ok(revisionHints.some(({ id }) => id === transferred.id));
  assert.ok(revisionHints.some(({ id }) => id === closed.id));

  assert.ok(deletedUids.has(testIdentity(departed.email).uid));
  await send("session/bootstrap", departed, {}, 403);
  const replacementIdentity = {
    ...testIdentity(departed.email),
    uid: "replacement-uid",
  };
  const replacement = await app
    .get(SessionBootstrapService)
    .bootstrapFirebase(replacementIdentity);
  assert.equal(replacement.kind, "registration");
  const requested = await app
    .get(SessionBootstrapService)
    .firebaseRegistration(replacement.registrationToken, "New player");
  assert.notEqual(requested.player.id, departed.id);
  assert.equal(requested.approvalStatus, "pending");
  await send("me/deletion", departed, confirmation, 409);

  // Rehearse replaying a trusted deletion record against a private restore
  // of a snapshot that predates the request. The active database is unaffected.
  await app.close();
  const snapshot = await postgresTestDatabase(t);
  app = await startProcessor();
  appUrl = await app.getUrl();
  snapshot.onCleanup(() => app.close());
  for (const player of [departed, maya]) {
    await snapshot
      .prepare(
        "INSERT INTO players (id, email, display_name, created_at, firebase_uid) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        player.id,
        player.email,
        player.name,
        createdAt,
        testIdentity(player.email).uid,
      )
      .run();
  }
  const { AccountDeletionDao } = await import(
    "../apps/backend/dist/account-deletion/persistence/account-deletion.dao.js"
  );
  const { parseDeletionReceipt } = await import(
    "../apps/backend/dist/account-deletion/reconcile-receipts.js"
  );
  const savedReceipt = await bucket.get(`deletion-receipts/${job.job_id}.json`);
  const receipt = parseDeletionReceipt(await savedReceipt.text());
  assert.ok(await app.get(AccountDeletionDao).reconcile(receipt));
  await app.get(AccountDeletionService).runScheduled();
  assert.equal(
    await snapshot
      .prepare("SELECT id FROM players WHERE id = ?")
      .bind(departed.id)
      .first(),
    null,
  );
  assert.equal(
    await snapshot
      .prepare("SELECT id FROM players WHERE id = ?")
      .bind(maya.id)
      .first("id"),
    maya.id,
  );
  assert.equal(
    await database
      .prepare("SELECT id FROM players WHERE email = ?")
      .bind(departed.email)
      .first("id"),
    requested.player.id,
  );
});
