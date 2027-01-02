import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AccountDeletionDao } from "../apps/backend/dist/account-deletion/persistence/account-deletion.dao.js";
import { AchievementRecalculationWorker } from "../apps/backend/dist/achievements/achievement-recalculation.worker.js";
import { AchievementsDao } from "../apps/backend/dist/achievements/persistence/achievements.dao.js";
import { runAchievementsBackfill } from "../apps/backend/dist/achievements/run-backfill.js";
import { apiValidation } from "../apps/backend/dist/api-errors.js";
import { AppModule } from "../apps/backend/dist/app.module.js";
import {
  fixtureSessions,
  testApplicationKeys,
} from "./application-auth.test-support.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

test("achievements HTTP API, competition hooks, undo/redo revocation, account deletion, and silent backfill", async (t) => {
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
  const worker = app.get(AchievementRecalculationWorker);
  const dao = app.get(AchievementsDao);
  const deletionDao = app.get(AccountDeletionDao);

  const { player: alice } = await auth.registerApproved(
    "alice-ach@example.test",
    "Alice",
  );
  const { player: bob } = await auth.registerApproved(
    "bob-ach@example.test",
    "Bob",
  );
  const { player: charlie } = await auth.registerApproved(
    "charlie-ach@example.test",
    "Charlie",
  );
  const { player: dave } = await auth.registerApproved(
    "dave-ach@example.test",
    "Dave",
  );

  const aliceToken = await auth.bearer("alice-ach@example.test");
  const bobToken = await auth.bearer("bob-ach@example.test");
  const charlieToken = await auth.bearer("charlie-ach@example.test");

  const get = (path, token) =>
    fetch(`${url}/api/${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  const post = (path, body, token) =>
    fetch(`${url}/api/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

  // Make Alice and Bob accepted friends; Alice and Charlie pending request; Dave is a non-friend
  const [f1, f2] = [alice.id, bob.id].toSorted();
  await db
    .prepare(`
      INSERT INTO player_friendships (first_player_id, second_player_id, requester_id, accepted_at)
      VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')
    `)
    .bind(f1, f2, alice.id)
    .run();

  const [p1, p2] = [alice.id, charlie.id].toSorted();
  await db
    .prepare(`
      INSERT INTO player_friendships (first_player_id, second_player_id, requester_id, accepted_at)
      VALUES (?, ?, ?, NULL)
    `)
    .bind(p1, p2, alice.id)
    .run();

  // 1. Initial self achievements returns all 6 locked rules; unsupported sport returns 400
  const badSport = await get("achievements?sport=badminton", aliceToken);
  assert.equal(badSport.status, 400);

  const initialSelfRes = await get("achievements", aliceToken);
  assert.equal(initialSelfRes.status, 200);
  const initialSelf = await initialSelfRes.json();
  assert.equal(initialSelf.sport, "table_tennis");
  assert.equal(initialSelf.achievements.length, 6);
  for (const item of initialSelf.achievements) {
    assert.equal(item.progress, 0);
    assert.equal(item.currentTier, null);
    assert.deepEqual(item.unlocks, []);
  }

  // 2. Create competition and play an 11-0 clean-sheet game via HTTP scoring
  const compRes = await post(
    "competitions",
    {
      name: "Achievements Open",
      type: "friendly",
      playerIds: [alice.id, bob.id],
    },
    aliceToken,
  );
  assert.equal(compRes.status, 201);
  const competition = await compRes.json();

  const gameRes = await post(
    `competitions/${competition.id}/games`,
    {
      firstPlayerId: alice.id,
      secondPlayerId: bob.id,
      target: 11,
      firstServerId: alice.id,
    },
    aliceToken,
  );
  assert.equal(gameRes.status, 201);
  let game = await gameRes.json();

  for (let i = 0; i < 11; i++) {
    const ptRes = await post(
      `competitions/${competition.id}/games/${game.id}/points`,
      {
        playerId: alice.id,
        actionId: randomUUID(),
      },
      aliceToken,
    );
    assert.equal(ptRes.status, 200);
    game = await ptRes.json();
  }
  assert.equal(game.status, "finished");

  // Wait for background worker triggered by post-commit wake()
  await worker.waitForIdle();
  // Drain any remaining job in case wake overlapped
  while (await worker.processOne()) {}

  // Verify Alice unlocked clean_sheet, dominant_victory, and unstoppable_run
  const afterWin = await (await get("achievements", aliceToken)).json();
  const byKey = Object.fromEntries(
    afterWin.achievements.map((item) => [item.key, item]),
  );
  assert.equal(byKey.clean_sheet.currentTier, "milestone");
  assert.equal(byKey.clean_sheet.progress, 1);
  assert.equal(byKey.clean_sheet.nextThreshold, null);
  assert.equal(byKey.dominant_victory.currentTier, "bronze");
  assert.equal(byKey.unstoppable_run.currentTier, "bronze");
  assert.equal(byKey.comeback_kid.currentTier, null);

  // Verify unacknowledged unlocks and idempotent acknowledgement
  const unackRes = await get("achievements/unacknowledged", aliceToken);
  assert.equal(unackRes.status, 200);
  const unack = await unackRes.json();
  assert.equal(unack.unlocks.length, 3);
  const cleanSheetUnlock = unack.unlocks.find(
    (u) => u.achievementKey === "clean_sheet",
  );
  assert.ok(cleanSheetUnlock);

  // Bob cannot acknowledge Alice's unlock
  const wrongOwnerAck = await post(
    `achievements/unlocks/${cleanSheetUnlock.id}/acknowledge`,
    {},
    bobToken,
  );
  assert.equal(wrongOwnerAck.status, 404);

  const ack1 = await post(
    `achievements/unlocks/${cleanSheetUnlock.id}/acknowledge`,
    {},
    aliceToken,
  );
  assert.equal(ack1.status, 200);
  assert.deepEqual(await ack1.json(), { acknowledged: true });
  // Idempotent second call
  const ack2 = await post(
    `achievements/unlocks/${cleanSheetUnlock.id}/acknowledge`,
    {},
    aliceToken,
  );
  assert.equal(ack2.status, 200);
  const remainingUnack = await (
    await get("achievements/unacknowledged", aliceToken)
  ).json();
  assert.equal(remainingUnack.unlocks.length, 2);

  // 3. Friend visibility and authorization boundaries
  const friendRes = await get(`players/${alice.id}/achievements`, bobToken);
  assert.equal(friendRes.status, 200);
  const friendBody = await friendRes.json();
  assert.equal(friendBody.sport, "table_tennis");
  assert.deepEqual(friendBody.player, { id: alice.id, displayName: "Alice" });
  assert.equal(friendBody.achievements.length, 3);
  for (const item of friendBody.achievements) {
    assert.equal("progress" in item, false);
    assert.equal("nextThreshold" in item, false);
    assert.equal("tiers" in item, false);
    assert.equal("email" in friendBody.player, false);
    assert.equal("avatarKey" in friendBody.player, false);
    assert.ok(item.currentTier);
    assert.ok(item.unlockedAt);
  }

  // Pending friend (Charlie), non-friend (Dave), unknown UUID -> 404
  assert.equal(
    (await get(`players/${alice.id}/achievements`, charlieToken)).status,
    404,
  );
  assert.equal(
    (await get(`players/${dave.id}/achievements`, aliceToken)).status,
    404,
  );
  assert.equal(
    (await get(`players/${randomUUID()}/achievements`, aliceToken)).status,
    404,
  );

  // Suspended friend -> 404
  await db
    .prepare("UPDATE players SET approval_status = 'suspended' WHERE id = ?")
    .bind(alice.id)
    .run();
  assert.equal(
    (await get(`players/${alice.id}/achievements`, bobToken)).status,
    404,
  );
  await db
    .prepare("UPDATE players SET approval_status = 'approved' WHERE id = ?")
    .bind(alice.id)
    .run();

  // 4. Undo winning point -> revokes unlocked tiers asynchronously
  const compDetail = await (
    await get(`competitions/${competition.id}`, aliceToken)
  ).json();
  const detailGame = compDetail.games.find((g) => g.id === game.id);
  const undoRes = await post(
    `competitions/${competition.id}/games/${game.id}/undo`,
    {
      actionId: randomUUID(),
      expectedSequence: detailGame.history.version,
      targetId: detailGame.history.undo.targetId,
    },
    aliceToken,
  );
  assert.equal(undoRes.status, 200);
  const afterUndoGame = await undoRes.json();
  assert.equal(afterUndoGame.status, "in_progress");

  await worker.waitForIdle();
  while (await worker.processOne()) {}

  const selfAfterUndo = await (await get("achievements", aliceToken)).json();
  assert.equal(
    selfAfterUndo.achievements.filter((a) => a.currentTier !== null).length,
    0,
  );
  const friendAfterUndo = await (
    await get(`players/${alice.id}/achievements`, bobToken)
  ).json();
  assert.equal(friendAfterUndo.achievements.length, 0);
  const unackAfterUndo = await (
    await get("achievements/unacknowledged", aliceToken)
  ).json();
  assert.equal(unackAfterUndo.unlocks.length, 0);

  // 5. Redo winning point -> re-earns tiers as fresh unacknowledged unlocks
  const redoRes = await post(
    `competitions/${competition.id}/games/${game.id}/redo`,
    {
      actionId: randomUUID(),
      expectedSequence: afterUndoGame.history.version,
      targetId: afterUndoGame.history.redo.targetId,
    },
    aliceToken,
  );
  assert.equal(redoRes.status, 200);
  assert.equal((await redoRes.json()).status, "finished");

  await worker.waitForIdle();
  while (await worker.processOne()) {}

  const unackAfterRedo = await (
    await get("achievements/unacknowledged", aliceToken)
  ).json();
  assert.equal(unackAfterRedo.unlocks.length, 3);

  // 6. Silent backfill CLI: clears existing unlocks/progress, runs backfill -> pre-acknowledged, idempotent, preserves live jobs
  await db
    .prepare("DELETE FROM player_achievement_unlocks WHERE player_id = ?")
    .bind(alice.id)
    .run();
  await db
    .prepare("DELETE FROM player_achievements WHERE player_id = ?")
    .bind(alice.id)
    .run();

  // Queue a live job for Bob first to verify backfill does not downgrade silent_backfill=false
  await dao.enqueue([bob.id], {
    silentBackfill: false,
    availableAt: Date.now() + 60_000,
  });
  const backfillSummary = await runAchievementsBackfill({ dao, worker });
  assert.ok(backfillSummary.enqueued >= 1);
  assert.ok(backfillSummary.drained >= 1);

  const bobLiveJob = await db
    .prepare(
      "SELECT silent_backfill FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(bob.id)
    .first();
  assert.equal(bobLiveJob.silent_backfill, false);

  // Alice's backfilled unlocks exist AND are already acknowledged
  const afterBackfill = await (await get("achievements", aliceToken)).json();
  assert.equal(
    afterBackfill.achievements.find((a) => a.key === "clean_sheet")
      ?.currentTier,
    "milestone",
  );
  const unackAfterBackfill = await (
    await get("achievements/unacknowledged", aliceToken)
  ).json();
  assert.equal(unackAfterBackfill.unlocks.length, 0);

  // Re-running backfill is idempotent
  const secondBackfill = await runAchievementsBackfill({ dao, worker });
  assert.ok(secondBackfill.drained >= 1);
  const unackAfterSecondBackfill = await (
    await get("achievements/unacknowledged", aliceToken)
  ).json();
  assert.equal(unackAfterSecondBackfill.unlocks.length, 0);

  // 7. Account deletion: deleting Bob queues Alice for recalculation, hides game, revokes Alice's unlocks, and scrubs Bob's rows
  await db
    .prepare(
      "UPDATE players SET firebase_uid = 'bob-firebase-uid' WHERE id = ?",
    )
    .bind(bob.id)
    .run();
  const receipt = await deletionDao.accept(
    "bob-firebase-uid",
    bob.id,
    [],
    Date.now(),
  );
  assert.ok(receipt);

  // Pending-deletion friend returns 404
  assert.equal(
    (await get(`players/${bob.id}/achievements`, aliceToken)).status,
    404,
  );

  // Bob's own queued job was removed, and Alice was queued for recalculation
  const bobJobsAfterAccept = await db
    .prepare(
      "SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(bob.id)
    .first("count");
  assert.equal(bobJobsAfterAccept, 0);

  const aliceJobAfterAccept = await db
    .prepare(
      "SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice.id)
    .first("count");
  assert.equal(aliceJobAfterAccept, 1);

  while (await worker.processOne()) {}

  // Alice's achievements from the game with deleting Bob are revoked
  const aliceAfterBobDeletion = await (
    await get("achievements", aliceToken)
  ).json();
  assert.equal(
    aliceAfterBobDeletion.achievements.filter((a) => a.currentTier !== null)
      .length,
    0,
  );

  // Reconciling receipt also queues affected opponents cleanly
  await deletionDao.reconcile(receipt);
  const aliceJobAfterReconcile = await db
    .prepare(
      "SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice.id)
    .first("count");
  assert.equal(aliceJobAfterReconcile, 1);

  // Explicit scrubbing during removeRelationships removes Bob's achievement rows before complete()
  const claimedDeletion = await deletionDao.claim(Date.now());
  assert.ok(claimedDeletion);
  await deletionDao.removeRelationships(claimedDeletion);
  const bobAchievementRows = await db
    .prepare(
      "SELECT count(*)::int AS count FROM player_achievements WHERE player_id = ?",
    )
    .bind(bob.id)
    .first("count");
  assert.equal(bobAchievementRows, 0);
});
