import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import {
  fixtureSessions,
  testApplicationKeys,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("player discovery returns only bounded contextual identities", async (t) => {
  const db = await postgresTestDatabase(t);
  testApplicationKeys(t);
  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  db.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, db);
  const viewerEmail = "viewer@privacy.example.test";
  const { player: viewer } = await auth.registerApproved(viewerEmail, "Maya");
  const token = await auth.bearer(viewerEmail);
  const publicProfile = ({ id, displayName }) => ({ id, displayName });
  const viewerPublic = publicProfile(viewer);

  function get(path, credential = token) {
    return fetch(`${url}/api/${path}`, {
      headers: { Authorization: `Bearer ${credential}` },
    });
  }
  function post(path, body, credential = token) {
    return fetch(`${url}/api/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credential}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }
  async function search(query) {
    const response = await post("players/search", { query });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    return (await response.json()).players;
  }

  let serial = 0;
  async function player(displayName, status = "approved") {
    const id = randomUUID();
    await db
      .prepare(`
      INSERT INTO players (id, email, display_name, created_at, approval_status)
      VALUES (?, ?, ?, '2026-01-01', ?)
    `)
      .bind(id, `discovery-${++serial}@example.test`, displayName, status)
      .run();
    return { id, displayName };
  }

  const single = await player("Є");
  const ukrainian = await player("Євген Їжак");
  const czech = await player("Žofie");
  const exact = await player("Říha");
  const sameName = await player("Říha");
  const prefix = await player("Říha Novak");
  const infix = await player("Eva Říha");
  const punctuation = await player("Ana %_\\' Kim");
  await player("Ana xyz Kim");
  await player("Riha");
  const suspended = await player("Říha suspended", "suspended");
  await player("Říha pending", "pending");
  const deleting = await player("Říha deleting");
  await db
    .prepare(`
    INSERT INTO account_deletions (job_id, player_id, handoffs, accepted_at, available_at)
    VALUES (?, ?, '[]', 0, 0)
  `)
    .bind(randomUUID(), deleting.id)
    .run();

  await t.test(
    "search admission, normalization, literal matching and SQL result cap",
    async () => {
      assert.equal(
        (await post("players/search", { query: "Maya" }, "invalid")).status,
        401,
      );
      for (const data of [
        {},
        { query: "" },
        { query: "   " },
        { query: "\nŽofie" },
        { query: "x".repeat(161) },
        { query: "Žofie", limit: 500 },
      ]) {
        assert.equal((await post("players/search", data)).status, 400);
      }
      const crossOrigin = await fetch(`${url}/api/players/search`, {
        method: "POST",
        headers: {
          Origin: "https://other.example.test",
          "Content-Type": "application/json",
        },
        body: '{"query":"Žofie"}',
      });
      assert.equal(crossOrigin.status, 403);
      assert.deepEqual(await search("є"), [single]);
      assert.deepEqual(await search("ЇЖ"), [ukrainian]);
      assert.deepEqual(await search("ŽOF"), [czech]);
      assert.deepEqual(await search(" %_\\' "), [punctuation]);
      assert.deepEqual(await search("maYA"), []);
      assert.deepEqual(await search("ŘÍHA"), [
        ...[exact, sameName].sort((a, b) => a.id.localeCompare(b.id)),
        prefix,
        infix,
      ]);
      const capped = await Promise.all(
        Array.from({ length: 22 }, (_, i) =>
          player(`Cap name ${String(i).padStart(2, "0")}`),
        ),
      );
      const listed = await post("players/search", { query: "cap name" });
      assert.deepEqual(await listed.json(), { players: capped.slice(0, 20) });
    },
  );

  await t.test(
    "the legacy list is scoped to the caller and eligible accepted friends",
    async () => {
      const friendEmail = "friend@privacy.example.test";
      const { player: friend } = await auth.registerApproved(
        friendEmail,
        "Nina",
      );
      const { player: otherFriend } = await auth.registerApproved(
        "other-friend@privacy.example.test",
        "Sam",
      );
      const friendToken = await auth.bearer(friendEmail);
      assert.equal((await get("players", "invalid")).status, 401);

      const list = async (credential = token) => {
        const response = await get("players", credential);
        assert.equal(response.status, 200);
        assert.equal(
          response.headers.get("cache-control"),
          "private, no-store",
        );
        return response.json();
      };
      assert.deepEqual(await list(), { players: [viewerPublic] });
      assert.equal(
        (await post(`me/friendships/${friend.id}/request`, {})).status,
        200,
      );
      assert.deepEqual(await list(), { players: [viewerPublic] });
      assert.deepEqual(await list(friendToken), {
        players: [publicProfile(friend)],
      });
      assert.equal(
        (await post(`me/friendships/${viewer.id}/accept`, {}, friendToken))
          .status,
        200,
      );
      assert.equal(
        (
          await post(
            `me/friendships/${otherFriend.id}/request`,
            {},
            friendToken,
          )
        ).status,
        200,
      );
      const otherToken = await auth.bearer("other-friend@privacy.example.test");
      assert.equal(
        (await post(`me/friendships/${friend.id}/accept`, {}, otherToken))
          .status,
        200,
      );
      assert.deepEqual(await list(), {
        players: [viewerPublic, publicProfile(friend)],
      });
      assert.deepEqual(await list(friendToken), {
        players: [
          publicProfile(friend),
          viewerPublic,
          publicProfile(otherFriend),
        ],
      });
      assert.deepEqual(await list(otherToken), {
        players: [publicProfile(otherFriend), publicProfile(friend)],
      });

      assert.equal(
        (await post(`me/friendships/${otherFriend.id}/request`, {})).status,
        200,
      );
      assert.deepEqual(await list(), {
        players: [viewerPublic, publicProfile(friend)],
      });
      await db
        .prepare(
          "UPDATE players SET approval_status = 'suspended' WHERE id = ?",
        )
        .bind(friend.id)
        .run();
      assert.deepEqual(await list(), { players: [viewerPublic] });
      assert.equal((await get("players", friendToken)).status, 401);
      await db
        .prepare("UPDATE players SET approval_status = 'approved' WHERE id = ?")
        .bind(friend.id)
        .run();
      await db
        .prepare(`
      INSERT INTO account_deletions (job_id, player_id, handoffs, accepted_at, available_at)
      VALUES (?, ?, '[]', 0, 0)
    `)
        .bind(randomUUID(), friend.id)
        .run();
      assert.deepEqual(await list(), { players: [viewerPublic] });
      assert.equal((await get("players", friendToken)).status, 401);

      // Keep the remaining discovery checks on their own fixture relationships.
      await db
        .prepare(
          "DELETE FROM player_friendships WHERE first_player_id = ? OR second_player_id = ?",
        )
        .bind(viewer.id, viewer.id)
        .run();
    },
  );

  await t.test(
    "quota is shared by independent credentials and resets after its window",
    async () => {
      const alternate = await auth.issueSession(viewerEmail);
      assert.ok(alternate && alternate !== token);
      const secondsLeft = () =>
        db
          .prepare(`
      SELECT 60 - extract(second from statement_timestamp()) AS seconds_left
    `)
          .first("seconds_left");
      if (Number(await secondsLeft()) < 2)
        await new Promise((resolve) => setTimeout(resolve, 2100));
      await db
        .prepare(`
      UPDATE player_search_quotas
      SET window_start = date_trunc('minute', statement_timestamp()), searches = 29
      WHERE player_id = ?
    `)
        .bind(viewer.id)
        .run();
      const attempts = await Promise.all([
        post("players/search", { query: "Říha" }, token),
        post("players/search", { query: "Říha" }, alternate),
      ]);
      assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 429]);
      const throttled = attempts.find(({ status }) => status === 429);
      assert.match(throttled.headers.get("retry-after"), /^\d+$/);
      assert.equal((await throttled.json()).code, "PLAYER_SEARCH_THROTTLED");
      await db
        .prepare(`
      UPDATE player_search_quotas SET window_start = statement_timestamp() - interval '1 minute'
      WHERE player_id = ?
    `)
        .bind(viewer.id)
        .run();
      assert.equal(
        (await post("players/search", { query: "Říha" }, alternate)).status,
        200,
      );
      assert.equal(
        await db
          .prepare(
            "SELECT searches FROM player_search_quotas WHERE player_id = ?",
          )
          .bind(viewer.id)
          .first("searches"),
        1,
      );
    },
  );

  await t.test(
    "inactive counterparties are hidden and cannot receive or accept requests",
    async () => {
      assert.equal(
        (await post(`me/friendships/${suspended.id}/request`, {})).status,
        404,
      );
      assert.equal(
        (await post(`me/friendships/${deleting.id}/request`, {})).status,
        404,
      );
      const [first, second] = [suspended.id, viewer.id].sort();
      await db
        .prepare(`
      INSERT INTO player_friendships (first_player_id, second_player_id, requester_id)
      VALUES (?, ?, ?)
    `)
        .bind(first, second, suspended.id)
        .run();
      assert.deepEqual(await (await get("me/friendships")).json(), {
        relationships: [],
      });
      assert.equal(
        (await post(`me/friendships/${suspended.id}/accept`, {})).status,
        404,
      );
      await db
        .prepare("UPDATE players SET approval_status = 'approved' WHERE id = ?")
        .bind(suspended.id)
        .run();
      assert.deepEqual(await (await get("me/friendships")).json(), {
        relationships: [
          {
            playerId: suspended.id,
            displayName: suspended.displayName,
            status: "incoming",
          },
        ],
      });
      assert.deepEqual(
        await (await post(`me/friendships/${suspended.id}/accept`, {})).json(),
        {
          playerId: suspended.id,
          displayName: suspended.displayName,
          status: "friends",
        },
      );
      await db
        .prepare(
          "UPDATE players SET approval_status = 'suspended' WHERE id = ?",
        )
        .bind(suspended.id)
        .run();
    },
  );

  await t.test(
    "frequent opponents count only finished games played by the viewer without Stats access",
    async () => {
      const competition = await post("competitions", {
        name: "Privacy fixture",
        operatorIds: [viewer.id],
        playerIds: [exact.id, czech.id, prefix.id, infix.id, ukrainian.id],
        guests: [{ name: "Fictional Guest" }],
      });
      const saved = await competition.json();
      assert.equal(competition.status, 201, JSON.stringify(saved));
      const guest = saved.roster.find(({ role }) => role === "guest");
      const game = (first, second, date, status = "finished") =>
        db
          .prepare(`
      INSERT INTO competition_games (
        id, competition_id, creator_id, first_player_id, second_player_id, target,
        created_at, status, first_score, winner_id, ended_at
      ) VALUES (?, ?, ?, ?, ?, 11, ?, ?, ?, ?, ?)
    `)
          .bind(
            randomUUID(),
            saved.id,
            viewer.id,
            first.id,
            second.id,
            date,
            status,
            status === "finished" ? 11 : 0,
            status === "finished" ? first.id : null,
            status === "in_progress" ? null : date,
          );
      const old = "2026-01-01T10:00:00Z";
      const recent = "2026-01-02T10:00:00Z";
      await db.batch([
        game(viewer, exact, old),
        game(exact, viewer, old),
        game(viewer, czech, recent),
        game(prefix, viewer, recent),
        game(viewer, infix, old),
        game(viewer, guest, old),
        game(viewer, guest, recent),
        game(exact, ukrainian, recent),
        game(viewer, ukrainian, recent, "abandoned"),
        game(viewer, ukrainian, recent, "in_progress"),
      ]);
      await db.prepare("DELETE FROM tier_capabilities").run();
      assert.equal((await get("stats/opponents")).status, 403);
      const tied = [czech, prefix].sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(
        await (await get("competitions/roster-suggestions")).json(),
        { players: [exact, ...tied] },
      );
      await db
        .prepare(
          "UPDATE players SET approval_status = 'suspended' WHERE id = ?",
        )
        .bind(exact.id)
        .run();
      assert.deepEqual(
        await (await get("competitions/roster-suggestions")).json(),
        { players: [...tied, infix] },
      );
    },
  );
});
