import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import { PushClient } from "../apps/backend/dist/infrastructure/push.client.js";
import {
  firebaseProof,
  fixtureSessions,
  syntheticFirebase,
  testApplicationKeys,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("operator and guest roster roles work end-to-end across games, notifications, stats, and account deletion", async (t) => {
  const database = await postgresTestDatabase(t);
  testApplicationKeys(t);

  const notifications = [];
  const originalSend = PushClient.prototype.send;
  PushClient.prototype.send = async function mockedSend(
    subscriptions,
    payload,
  ) {
    for (const subscription of subscriptions) {
      notifications.push({ endpoint: subscription.endpoint, payload });
    }
    return subscriptions.map(({ endpoint }) => ({ endpoint, status: 201 }));
  };
  t.after(() => {
    PushClient.prototype.send = originalSend;
  });

  const waitForNotifications = async (predicate, timeoutMs = 2000) => {
    const deadline = Date.now() + timeoutMs;
    while (!predicate() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  };

  const app = await NestFactory.create(AppModule, {
    logger: false,
    abortOnError: false,
  });
  syntheticFirebase(t, app);
  database.onCleanup(() => app.close());
  app.setGlobalPrefix("api");
  app.useGlobalPipes(apiValidation);
  await app.listen(0, "127.0.0.1");
  const url = await app.getUrl();
  const auth = fixtureSessions(app, database);

  const { player: maya } = await auth.registerApproved(
    "maya-roles@example.test",
    "Maya",
  );
  const { player: alex } = await auth.registerApproved(
    "alex-roles@example.test",
    "Alex",
  );
  const { player: sam } = await auth.registerApproved(
    "sam-roles@example.test",
    "Sam",
  );
  const { player: leo } = await auth.registerApproved(
    "leo-roles@example.test",
    "Leo",
  );

  const tokens = {
    maya: await auth.bearer("maya-roles@example.test"),
    alex: await auth.bearer("alex-roles@example.test"),
    sam: await auth.bearer("sam-roles@example.test"),
    leo: await auth.bearer("leo-roles@example.test"),
  };

  const api = async (
    path,
    { token = tokens.maya, method, data, status = 200 } = {},
  ) => {
    const resolvedMethod = method ?? (data === undefined ? "GET" : "POST");
    const response = await fetch(`${url}/api/${path}`, {
      method: resolvedMethod,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(data !== undefined && { "Content-Type": "application/json" }),
      },
      ...(data !== undefined && { body: JSON.stringify(data) }),
    });
    const body = await response.json();
    assert.equal(
      response.status,
      status,
      `${resolvedMethod} ${path} expected ${status}, got ${response.status}: ${JSON.stringify(body)}`,
    );
    return body;
  };

  // Register push subscriptions for all 4 registered players.
  for (const [who, player] of [
    ["maya", maya],
    ["alex", alex],
    ["sam", sam],
    ["leo", leo],
  ]) {
    await database
      .prepare(
        "INSERT INTO push_subscriptions (id, player_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        randomUUID(),
        player.id,
        `https://push.example.test/${who}`,
        "p256dh",
        "auth",
        new Date().toISOString(),
      )
      .run();
  }

  // 1. Validation: < 2 total competitors, duplicate guest names (case-insensitive), duplicate registered member.
  await api("competitions", {
    data: {
      name: "Invalid One Competitor",
      operatorIds: [maya.id],
    },
    status: 400,
  });
  await api("competitions", {
    data: {
      name: "Duplicate Guest Case",
      operatorIds: [maya.id],
      guests: [{ name: "Jordan" }, { name: "  jordan  " }],
    },
    status: 400,
  });
  await api("competitions", {
    data: {
      name: "Dual Role Conflict",
      playerIds: [maya.id, alex.id],
      operatorIds: [maya.id],
    },
    status: 400,
  });
  // A 2-member competition with 1 operator + 1 guest is valid because operators can play.
  const operatorAndGuest = await api("competitions", {
    data: {
      name: "Operator and Guest",
      operatorIds: [maya.id],
      guests: [{ name: "Solo Guest" }],
    },
    status: 201,
  });
  assert.equal(operatorAndGuest.roster.length, 2);

  // 2. Create competition where Maya is operator, Alex & Sam are players, Jordan is a guest.
  const competition = await api("competitions", {
    data: {
      name: "Club Night",
      playerIds: [alex.id, sam.id],
      operatorIds: [maya.id],
      guests: [{ name: "  Jordan  " }],
    },
    status: 201,
  });
  const jordan = competition.roster.find((m) => m.role === "guest");
  assert.ok(jordan);
  assert.equal(jordan.displayName, "Jordan");
  assert.equal("avatarUrl" in jordan, false);
  assert.equal(
    competition.roster.find((m) => m.id === maya.id)?.role,
    "operator",
  );
  assert.equal(
    competition.roster.find((m) => m.id === alex.id)?.role,
    "player",
  );

  assert.deepEqual(await api("players/search", { data: { query: "Jordan" } }), {
    players: [],
  });

  // 3. Organizer adds another guest; case-insensitive duplicate & non-organizer rejected.
  await api(`competitions/${competition.id}/guests`, {
    token: tokens.alex,
    data: { name: "Riley" },
    status: 403,
  });
  await api(`competitions/${competition.id}/guests`, {
    data: { name: "JORDAN" },
    status: 409,
  });
  const withRiley = await api(`competitions/${competition.id}/guests`, {
    data: { name: "Riley" },
    status: 201,
  });
  const riley = withRiley.roster.find(
    (m) => m.role === "guest" && m.displayName === "Riley",
  );
  assert.ok(riley);

  // 4. Existing operators are rejected, and Leo cannot join an undiscoverable competition.
  await api(`competitions/${competition.id}/operators/join`, {
    token: tokens.maya,
    data: {},
    status: 409,
  });
  await api(`competitions/${competition.id}/operators/join`, {
    token: tokens.leo,
    data: {},
    status: 404,
  });

  // 5. Operator cannot use two-watch when operating for two others; player cannot create for two others or two-watch vs guest.
  await api(`competitions/${competition.id}/games`, {
    data: {
      firstPlayerId: alex.id,
      secondPlayerId: sam.id,
      target: 11,
      scoringMode: "two-watch",
    },
    status: 400,
  });
  // Player cannot create a game for two other players.
  await api(`competitions/${competition.id}/games`, {
    token: tokens.alex,
    data: { firstPlayerId: sam.id, secondPlayerId: jordan.id, target: 11 },
    status: 400,
  });
  // Player vs Guest cannot use two-watch.
  await api(`competitions/${competition.id}/games`, {
    token: tokens.alex,
    data: {
      firstPlayerId: alex.id,
      secondPlayerId: jordan.id,
      target: 11,
      scoringMode: "two-watch",
    },
    status: 400,
  });

  // 6. Operator Maya starts Alex vs Sam; both Alex & Sam get invitations, Maya gets none.
  const operatedGame = await api(`competitions/${competition.id}/games`, {
    data: { firstPlayerId: alex.id, secondPlayerId: sam.id, target: 11 },
    status: 201,
  });
  for (const [spectator, token] of [
    [leo, tokens.leo],
    [maya, tokens.maya],
  ]) {
    for (const [competitor, competitorToken] of [
      [alex, tokens.alex],
      [sam, tokens.sam],
    ]) {
      await api(`me/friendships/${competitor.id}/request`, { token, data: {} });
      await api(`me/friendships/${spectator.id}/accept`, {
        token: competitorToken,
        data: {},
      });
    }
  }
  const withLeo = await api(`competitions/${competition.id}/operators/join`, {
    token: tokens.leo,
    data: {},
  });
  assert.equal(withLeo.roster.find((m) => m.id === leo.id)?.role, "operator");
  assert.equal(
    (await api("game-invitations", { token: tokens.alex })).invitations.length,
    1,
  );
  assert.equal(
    (await api("game-invitations", { token: tokens.sam })).invitations.length,
    1,
  );
  assert.equal(
    (await api("game-invitations", { token: tokens.maya })).invitations.length,
    0,
  );

  // Maya cannot leave operator role while actively scoring a live game.
  await api(`competitions/${competition.id}/operators/me`, {
    token: tokens.maya,
    method: "DELETE",
    status: 409,
  });

  // Active games & watch scoreboard expose operator role cleanly.
  const mayaActive = await api("competitions/active-games", {
    token: tokens.maya,
  });
  assert.equal(mayaActive.games.length, 1);
  assert.equal(mayaActive.games[0].role, "operator");
  assert.equal(mayaActive.games[0].firstPlayerName, "Alex");
  assert.equal(mayaActive.games[0].secondPlayerName, "Sam");

  const mayaScoreboard = await api(
    `competitions/${competition.id}/games/${operatedGame.id}/scoreboard`,
    { token: tokens.maya },
  );
  assert.equal(mayaScoreboard.viewerRole, "operator");
  assert.equal(mayaScoreboard.canScore, true);
  assert.equal(mayaScoreboard.canChangeScoringMode, false);
  assert.equal(mayaScoreboard.canAbandon, true);
  assert.equal(mayaScoreboard.organizerName, "Maya");

  // Cannot switch an operator game to two-watch.
  await api(
    `competitions/${competition.id}/games/${operatedGame.id}/scoring-mode`,
    {
      token: tokens.maya,
      data: {
        actionId: randomUUID(),
        mode: "two-watch",
        modeVersion: 0,
      },
      status: 400,
    },
  );

  // Switch-hands boundary scored by operator notifies BOTH registered players.
  notifications.length = 0;
  await api(`competitions/${competition.id}/games/${operatedGame.id}/points`, {
    token: tokens.maya,
    data: { playerId: alex.id, actionId: randomUUID() },
  });
  await api(`competitions/${competition.id}/games/${operatedGame.id}/points`, {
    token: tokens.maya,
    data: { playerId: sam.id, actionId: randomUUID() },
  });
  await waitForNotifications(
    () =>
      notifications.filter((n) => n.payload.kind === "switch_hands").length >=
      2,
  );
  const switchRecipients = notifications
    .filter((n) => n.payload.kind === "switch_hands")
    .map((n) => n.endpoint)
    .sort();
  assert.deepEqual(switchRecipients, [
    "https://push.example.test/alex",
    "https://push.example.test/sam",
  ]);

  // 7. Operator Leo takes over scoring from Maya; Maya receives takeover push.
  notifications.length = 0;
  await api(`competitions/${competition.id}/games/${operatedGame.id}/scorer`, {
    token: tokens.leo,
    data: { modeVersion: 0 },
  });
  await waitForNotifications(() =>
    notifications.some(
      (n) =>
        n.endpoint === "https://push.example.test/maya" &&
        n.payload.kind === "takeover",
    ),
  );
  assert.equal(
    notifications.some(
      (n) =>
        n.endpoint === "https://push.example.test/maya" &&
        n.payload.kind === "takeover",
    ),
    true,
  );
  // Leo abandons the game he is now scoring.
  await api(`competitions/${competition.id}/games/${operatedGame.id}/abandon`, {
    token: tokens.leo,
    data: {},
  });
  // Leo can now leave the operator role since he has no active games.
  const afterLeave = await api(`competitions/${competition.id}/operators/me`, {
    token: tokens.leo,
    method: "DELETE",
  });
  assert.equal(
    afterLeave.roster.some((m) => m.id === leo.id),
    false,
  );

  // 8. Operator Maya scores Alex vs Guest Jordan to completion, verifies rematch & finish, and Stats excludes guest.
  notifications.length = 0;
  const guestGame = await api(`competitions/${competition.id}/games`, {
    data: { firstPlayerId: alex.id, secondPlayerId: jordan.id, target: 11 },
    status: 201,
  });
  const guestBoard = await api(
    `competitions/${competition.id}/games/${guestGame.id}/scoreboard`,
    { token: tokens.maya },
  );
  assert.equal(guestBoard.players[0].isGuest, false);
  assert.equal(guestBoard.players[1].isGuest, true);

  for (let i = 0; i < 11; i++) {
    await api(`competitions/${competition.id}/games/${guestGame.id}/points`, {
      token: tokens.maya,
      data: { playerId: alex.id, actionId: randomUUID() },
    });
  }
  await waitForNotifications(
    () =>
      notifications.filter((n) => n.payload.kind === "switch_hands").length >=
      5,
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  // Only Alex received switch-hands notifications (Jordan is a guest).
  assert.equal(notifications.length >= 5, true);
  assert.equal(
    notifications.every((n) => n.endpoint === "https://push.example.test/alex"),
    true,
  );
  const finishedBoard = await api(
    `competitions/${competition.id}/games/${guestGame.id}/scoreboard`,
    { token: tokens.maya },
  );
  assert.equal(finishedBoard.canRematch, true);
  assert.equal(finishedBoard.canFinish, true);

  // Rally history resolves guest name cleanly.
  const history = await api(
    `competitions/${competition.id}/games/${guestGame.id}/history`,
    { token: tokens.alex },
  );
  assert.equal(history.rallies.length, 11);

  // Stats opponent picker excludes guests, while personal profile summary includes finished guest games.
  const alexOpponents = await api("stats/opponents", { token: tokens.alex });
  assert.equal(
    alexOpponents.opponents.some((o) => o.id === jordan.id),
    false,
  );
  const alexSummary = await api("stats/summary", { token: tokens.alex });
  assert.equal(alexSummary.wins >= 1, true);
  assert.equal(alexSummary.totalGames >= 1, true);
  assert.equal(alexSummary.recentForm[0], "W");

  // Operator Maya can rematch the finished game.
  const rematch = await api(
    `competitions/${competition.id}/games/${guestGame.id}/rematch`,
    {
      token: tokens.maya,
      data: {
        actionId: randomUUID(),
        expectedHistoryVersion: finishedBoard.historyVersion,
      },
      status: 201,
    },
  );
  assert.equal(rematch.creatorId, maya.id);
  assert.equal(rematch.rematchOfId, guestGame.id);

  // 9. Playing operator flow + concurrent Courtside mode + promotion/demotion.
  // Abandon the earlier rematch so Alex & Jordan are free.
  await api(`competitions/${competition.id}/games/${rematch.id}/abandon`, {
    token: tokens.maya,
    data: {},
  });
  // Promote Alex from player -> operator and verify Alex can play Maya in two-watch mode.
  const promotedAlex = await api(
    `competitions/${competition.id}/operators/join`,
    { token: tokens.alex, data: {}, status: 200 },
  );
  assert.equal(
    promotedAlex.roster.find((m) => m.id === alex.id)?.role,
    "operator",
  );
  // Start Maya's own game (Maya [operator] vs Sam [player]) in two-watch mode.
  const mayaOwnGame = await api(`competitions/${competition.id}/games`, {
    token: tokens.maya,
    data: {
      firstPlayerId: maya.id,
      secondPlayerId: sam.id,
      target: 11,
      scoringMode: "two-watch",
    },
    status: 201,
  });
  assert.equal(mayaOwnGame.scoringMode, "two-watch");
  assert.equal(mayaOwnGame.modeVersion, 1);

  // While playing her own game, Maya starts a concurrent Courtside game for Alex vs Riley.
  const courtsideGame = await api(`competitions/${competition.id}/games`, {
    token: tokens.maya,
    data: {
      firstPlayerId: alex.id,
      secondPlayerId: riley.id,
      target: 11,
      scoringMode: "courtside",
    },
    status: 201,
  });
  assert.equal(courtsideGame.scoringMode, "courtside");
  assert.equal(courtsideGame.modeVersion, 1);

  // Watch active-games returns ONLY Maya's own game (excludes courtside game).
  const mayaConcurrentActive = await api("competitions/active-games", {
    token: tokens.maya,
  });
  assert.equal(mayaConcurrentActive.games.length, 1);
  assert.equal(mayaConcurrentActive.games[0].gameId, mayaOwnGame.id);
  assert.equal(mayaConcurrentActive.games[0].role, "player");

  // Watch scoreboard endpoint treats courtside game as read-only on watch.
  const courtsideWatchBoard = await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/scoreboard`,
    { token: tokens.maya },
  );
  assert.equal(courtsideWatchBoard.scoringMode, "courtside");
  assert.equal(courtsideWatchBoard.canScore, false);
  assert.equal(courtsideWatchBoard.canTakeOver, false);
  assert.equal(courtsideWatchBoard.canChangeScoringMode, false);

  // Scoring points on the courtside game succeeds via HTTP while Maya plays her own game.
  const courtsidePoint = await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/points`,
    {
      token: tokens.maya,
      data: {
        playerId: alex.id,
        actionId: randomUUID(),
        modeVersion: courtsideGame.modeVersion,
      },
    },
  );
  assert.equal(courtsidePoint.players[0].score, 1);

  // Alex can take over their own courtside game while preserving courtside mode.
  const takenOverCourtside = await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/scorer`,
    {
      token: tokens.alex,
      data: { modeVersion: courtsideGame.modeVersion },
    },
  );
  assert.equal(takenOverCourtside.creatorId, alex.id);
  assert.equal(takenOverCourtside.scoringMode, "courtside");

  // Switching courtside -> single makes it appear in Alex's watch active-games, and switching back hides it.
  const switchedToSingle = await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/scoring-mode`,
    {
      token: tokens.alex,
      data: {
        actionId: randomUUID(),
        mode: "single",
        modeVersion: takenOverCourtside.modeVersion,
      },
    },
  );
  assert.equal(switchedToSingle.scoringMode, "single");
  const alexActiveSingle = await api("competitions/active-games", {
    token: tokens.alex,
  });
  assert.equal(
    alexActiveSingle.games.some((g) => g.gameId === courtsideGame.id),
    true,
  );
  const switchedBackCourtside = await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/scoring-mode`,
    {
      token: tokens.alex,
      data: {
        actionId: randomUUID(),
        mode: "courtside",
        modeVersion: switchedToSingle.modeVersion,
      },
    },
  );
  assert.equal(switchedBackCourtside.scoringMode, "courtside");
  const alexActiveCourtside = await api("competitions/active-games", {
    token: tokens.alex,
  });
  assert.equal(
    alexActiveCourtside.games.some((g) => g.gameId === courtsideGame.id),
    false,
  );

  // Abandon courtside game; then Maya (who played a game) steps down from operator -> demoted to player!
  await api(
    `competitions/${competition.id}/games/${courtsideGame.id}/abandon`,
    {
      token: tokens.alex,
      data: {},
    },
  );
  const demotedMaya = await api(`competitions/${competition.id}/operators/me`, {
    token: tokens.maya,
    method: "DELETE",
  });
  assert.equal(
    demotedMaya.roster.find((m) => m.id === maya.id)?.role,
    "player",
  );
  // Playing operator receives game invitation when started by another player.
  await api(`competitions/${competition.id}/games/${mayaOwnGame.id}/abandon`, {
    token: tokens.maya,
    data: {},
  });
  await api(`competitions/${competition.id}/operators/join`, {
    token: tokens.maya,
    data: {},
    status: 200,
  });
  const beforeMayaInvites = (
    await api("game-invitations", { token: tokens.maya })
  ).invitations.length;
  const samVsMaya = await api(`competitions/${competition.id}/games`, {
    token: tokens.sam,
    data: { firstPlayerId: sam.id, secondPlayerId: maya.id, target: 11 },
    status: 201,
  });
  const afterMayaInvites = (
    await api("game-invitations", { token: tokens.maya })
  ).invitations.length;
  assert.equal(afterMayaInvites, beforeMayaInvites + 1);
  // Switch-hands push reaches playing operator Maya when Sam scores a boundary point.
  notifications.length = 0;
  await api(`competitions/${competition.id}/games/${samVsMaya.id}/points`, {
    token: tokens.sam,
    data: { playerId: sam.id, actionId: randomUUID() },
  });
  await api(`competitions/${competition.id}/games/${samVsMaya.id}/points`, {
    token: tokens.sam,
    data: { playerId: maya.id, actionId: randomUUID() },
  });
  await waitForNotifications(() =>
    notifications.some(
      (n) =>
        n.endpoint === "https://push.example.test/maya" &&
        n.payload.kind === "switch_hands",
    ),
  );
  assert.equal(
    notifications.some(
      (n) =>
        n.endpoint === "https://push.example.test/maya" &&
        n.payload.kind === "switch_hands",
    ),
    true,
  );

  // 10. Account deletion handoff excludes guests and includes registered members/operators.
  const guestOnlyComp = await api("competitions", {
    token: tokens.alex,
    data: {
      name: "Alex and Two Guests",
      operatorIds: [alex.id],
      guests: [{ name: "G1" }, { name: "G2" }],
    },
    status: 201,
  });
  const deletionOptions = await api("me/deletion", {
    token: firebaseProof("alex-roles@example.test"),
  });
  const guestOnlyChoice = deletionOptions.competitions.find(
    (c) => c.id === guestOnlyComp.id,
  );
  assert.ok(guestOnlyChoice);
  assert.deepEqual(guestOnlyChoice.successors, []);
});
