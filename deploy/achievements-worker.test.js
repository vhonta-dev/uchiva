import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { AchievementRecalculationWorker } from "../apps/backend/dist/achievements/achievement-recalculation.worker.js";
import {
  AchievementsDao,
  retryBackoffMs,
} from "../apps/backend/dist/achievements/persistence/achievements.dao.js";
import { evaluateSportAchievements } from "../apps/backend/dist/achievements/rules/registry.js";
import { Database } from "../apps/backend/dist/infrastructure/database/database.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

async function seedPlayer(db, displayName) {
  const id = randomUUID();
  await db
    .prepare(`
      INSERT INTO players (id, email, display_name, created_at, approval_status)
      VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z', 'approved')
    `)
    .bind(id, `${id}@example.test`, displayName)
    .run();
  return id;
}

async function seedCompetitionWithRoster(db, organizerId, memberIds) {
  const competitionId = randomUUID();
  await db
    .prepare(`
      INSERT INTO competitions (id, name, organizer_id, created_at)
      VALUES (?, 'Achievements Cup', ?, '2026-01-01T00:00:00.000Z')
    `)
    .bind(competitionId, organizerId)
    .run();
  for (const playerId of memberIds) {
    await db
      .prepare(`
        INSERT INTO competition_roster (competition_id, member_id, player_id, role)
        VALUES (?, ?, ?, 'player')
      `)
      .bind(competitionId, playerId, playerId)
      .run();
  }
  return competitionId;
}

async function seedFinishedCleanSheetGame(
  db,
  competitionId,
  winnerId,
  loserId,
  { withMetrics = true, target = 11 } = {},
) {
  const gameId = randomUUID();
  await db
    .prepare(`
      INSERT INTO competition_games (
        id, competition_id, creator_id, first_player_id, second_player_id,
        target, created_at, first_score, second_score, status, winner_id, ended_at
      )
      VALUES (?, ?, ?, ?, ?, ?, '2026-01-02T10:00:00.000Z', ?, 0, 'finished', ?, '2026-01-02T10:05:00.000Z')
    `)
    .bind(
      gameId,
      competitionId,
      winnerId,
      winnerId,
      loserId,
      target,
      target,
      winnerId,
    )
    .run();

  for (let i = 0; i < target; i++) {
    const commandId = randomUUID();
    const occurredAt = new Date(
      Date.parse("2026-01-02T10:00:00.000Z") + i * 1000,
    ).toISOString();
    await db
      .prepare(`
        INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
        VALUES (?, ?, 'award_point', ?, ?)
      `)
      .bind(gameId, commandId, winnerId, JSON.stringify({ playerId: winnerId }))
      .run();
    await db
      .prepare(`
        INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
        VALUES (?, ?, ?, ?, ?, 'point_awarded', '{}')
      `)
      .bind(
        gameId,
        i + 1,
        randomUUID().replaceAll("-", ""),
        commandId,
        occurredAt,
      )
      .run();
  }

  if (withMetrics) {
    await db
      .prepare(`
        INSERT INTO game_metrics (
          game_id, first_points, second_points, lead_changes,
          first_biggest_lead, second_biggest_lead, turning_point,
          first_longest_run, second_longest_run, winner_deficit, deuce,
          first_gp_opportunities, first_gp_converted, first_gp_saved,
          second_gp_opportunities, second_gp_converted, second_gp_saved,
          start_ms, end_ms, duration_ms, intervals_json,
          median_interval_ms, mean_interval_ms
        )
        VALUES (?, ?, 0, 0, ?, 0, 1, ?, 0, 0, false, 1, 1, 0, 0, 0, 0, 0, 10000, 10000, '[]', 1000, 1000)
      `)
      .bind(gameId, target, target, target)
      .run();
  }

  return gameId;
}

test("AchievementsDao handles coalescing, metrics fallback, generation races, revocation, and re-earning", async (t) => {
  const db = await postgresTestDatabase(t);
  const database = new Database("runtime");
  db.onCleanup(() => database.onApplicationShutdown());
  const dao = new AchievementsDao(database);

  const alice = await seedPlayer(db, "Alice");
  const bob = await seedPlayer(db, "Bob");
  const compId = await seedCompetitionWithRoster(db, alice, [alice, bob]);

  // Seed a clean sheet game WITHOUT a game_metrics row to verify fallback computation
  const gameId = await seedFinishedCleanSheetGame(db, compId, alice, bob, {
    withMetrics: false,
  });

  // Coalescing: silent backfill first, then live enqueue upgrades silent_backfill -> false and increments generation
  await dao.enqueue([alice], { silentBackfill: true, availableAt: 1000 });
  await dao.enqueue([alice], { silentBackfill: false, availableAt: 500 });

  const jobRow = await db
    .prepare(
      "SELECT generation, silent_backfill, available_at FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice)
    .first();
  assert.equal(jobRow.generation, 2);
  assert.equal(jobRow.silent_backfill, false);
  assert.equal(jobRow.available_at, 500);

  // Claim with SKIP LOCKED: second claim returns undefined while leased
  const now = 2000;
  const claimed = await dao.claimNextJob(now, 30_000);
  assert.ok(claimed);
  assert.equal(claimed.playerId, alice);
  assert.equal(claimed.generation, 2);
  assert.equal(claimed.silentBackfill, false);
  assert.equal(await dao.claimNextJob(now + 1000, 30_000), undefined);

  // Eligible games fallback computes metrics from game_commands
  const games = await dao.eligibleFinishedGames(alice);
  assert.equal(games.length, 1);
  assert.equal(games[0].playerScore, 11);
  assert.equal(games[0].opponentScore, 0);
  assert.equal(games[0].longestRun, 11);
  assert.equal(games[0].won, true);

  // Simulate concurrent generation bump before completing claimed job
  await dao.enqueue([alice], { silentBackfill: false, availableAt: 2500 });
  const evaluated = evaluateSportAchievements("table_tennis", games);
  const firstOutcome = await dao.applyEvaluationAndFinishJob(
    claimed,
    evaluated,
    2600,
  );
  assert.equal(firstOutcome, "requeued");

  // Requeued job is still present with generation=3 and cleared lease
  const requeuedRow = await db
    .prepare(
      "SELECT generation, lease_id FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice)
    .first();
  assert.equal(requeuedRow.generation, 3);
  assert.equal(requeuedRow.lease_id, null);

  // Claim again and complete cleanly
  const claimed2 = await dao.claimNextJob(3000, 30_000);
  assert.ok(claimed2);
  assert.equal(claimed2.generation, 3);
  const secondOutcome = await dao.applyEvaluationAndFinishJob(
    claimed2,
    evaluated,
    3100,
  );
  assert.equal(secondOutcome, "completed");

  // Verify unlocks exist and are unacknowledged
  const unack = await dao.unacknowledgedUnlocks(alice, "table_tennis");
  const keys = unack.map((u) => `${u.achievement_key}:${u.tier}`).sort();
  assert.deepEqual(keys, [
    "clean_sheet:milestone",
    "dominant_victory:bronze",
    "unstoppable_run:bronze",
  ]);
  const cleanSheetUnlock = unack.find(
    (u) => u.achievement_key === "clean_sheet",
  );
  assert.ok(cleanSheetUnlock);

  // Acknowledge is idempotent and scoped to owner
  assert.equal(await dao.acknowledgeUnlock(bob, cleanSheetUnlock.id), false);
  assert.equal(await dao.acknowledgeUnlock(alice, cleanSheetUnlock.id), true);
  assert.equal(await dao.acknowledgeUnlock(alice, cleanSheetUnlock.id), true);

  // Revoke by marking game in_progress and recalculating
  await db
    .prepare(
      "UPDATE competition_games SET status = 'in_progress', first_score = 10, winner_id = NULL, ended_at = NULL WHERE id = ?",
    )
    .bind(gameId)
    .run();
  await dao.enqueue([alice], { availableAt: 4000 });
  const revokeClaim = await dao.claimNextJob(4000, 30_000);
  const emptyEval = evaluateSportAchievements(
    "table_tennis",
    await dao.eligibleFinishedGames(alice),
  );
  assert.equal(
    await dao.applyEvaluationAndFinishJob(revokeClaim, emptyEval, 4100),
    "completed",
  );
  const afterRevoke = await dao.selfAchievements(alice, "table_tennis");
  assert.equal(afterRevoke.unlockRows.length, 0);
  assert.equal(
    afterRevoke.progressRows.find((r) => r.achievement_key === "clean_sheet")
      ?.progress,
    0,
  );
  // Acknowledging revoked unlock returns false
  assert.equal(await dao.acknowledgeUnlock(alice, cleanSheetUnlock.id), false);

  // Re-earn by restoring finished status
  await db
    .prepare(
      "UPDATE competition_games SET status = 'finished', first_score = 11, winner_id = ?, ended_at = '2026-01-02T10:06:00.000Z' WHERE id = ?",
    )
    .bind(alice, gameId)
    .run();
  await dao.enqueue([alice], { availableAt: 5000 });
  const reearnClaim = await dao.claimNextJob(5000, 30_000);
  const reearnEval = evaluateSportAchievements(
    "table_tennis",
    await dao.eligibleFinishedGames(alice),
  );
  assert.equal(
    await dao.applyEvaluationAndFinishJob(reearnClaim, reearnEval, 5100),
    "completed",
  );
  const reearnedUnack = await dao.unacknowledgedUnlocks(alice, "table_tennis");
  const newCleanSheet = reearnedUnack.find(
    (u) => u.achievement_key === "clean_sheet",
  );
  assert.ok(newCleanSheet);
  assert.notEqual(newCleanSheet.id, cleanSheetUnlock.id);
});

test("AchievementRecalculationWorker processes async wakeups, retries with backoff, recovers expired leases, and honors disabled flag", async (t) => {
  const db = await postgresTestDatabase(t);
  const database = new Database("runtime");
  db.onCleanup(() => database.onApplicationShutdown());
  const dao = new AchievementsDao(database);

  const alice = await seedPlayer(db, "Alice");
  const bob = await seedPlayer(db, "Bob");
  const compId = await seedCompetitionWithRoster(db, alice, [alice, bob]);
  await seedFinishedCleanSheetGame(db, compId, alice, bob);

  // Disabled worker does not claim on init or wake
  await dao.enqueue([alice], { availableAt: Date.now() - 1000 });
  const disabledWorker = new AchievementRecalculationWorker(dao, {
    disabled: true,
    pollIntervalMs: 50,
  });
  disabledWorker.onModuleInit();
  disabledWorker.wake();
  await disabledWorker.waitForIdle();
  const stillQueued = await db
    .prepare(
      "SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice)
    .first("count");
  assert.equal(stillQueued, 1);
  await disabledWorker.onModuleDestroy();

  // Transient failure triggers exponential backoff
  const originalGames = dao.eligibleFinishedGames.bind(dao);
  let failOnce = true;
  t.mock.method(dao, "eligibleFinishedGames", async (playerId) => {
    if (failOnce) {
      failOnce = false;
      throw new Error("Simulated transient DB failure");
    }
    return originalGames(playerId);
  });

  const worker = new AchievementRecalculationWorker(dao, {
    disabled: false,
    pollIntervalMs: 60_000,
    leaseMs: 5_000,
  });
  t.after(() => worker.onModuleDestroy());

  const beforeFail = Date.now();
  const processedOnFail = await worker.processOne(beforeFail);
  assert.equal(processedOnFail, false);
  const failedJob = await db
    .prepare(
      "SELECT attempts, lease_id, available_at FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice)
    .first();
  assert.equal(failedJob.attempts, 1);
  assert.equal(failedJob.lease_id, null);
  assert.ok(failedJob.available_at >= beforeFail + retryBackoffMs(0) - 50);

  // Simulate crashed worker leaving an expired lease in the DB
  const past = Date.now() - 10_000;
  await db
    .prepare(
      "UPDATE achievement_recalculation_jobs SET available_at = ?, lease_id = ?, lease_until = ? WHERE player_id = ?",
    )
    .bind(past, randomUUID(), past, alice)
    .run();

  // Wake recovers the expired lease and completes asynchronously
  worker.wake();
  await worker.waitForIdle();

  const remainingJobs = await db
    .prepare(
      "SELECT count(*)::int AS count FROM achievement_recalculation_jobs WHERE player_id = ?",
    )
    .bind(alice)
    .first("count");
  assert.equal(remainingJobs, 0);

  const unlocked = await dao.unacknowledgedUnlocks(alice, "table_tennis");
  assert.equal(unlocked.length, 3);
});
