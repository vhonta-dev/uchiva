import assert from "node:assert/strict";
import { test } from "node:test";
import {
  evaluateSportAchievements,
  isAchievementSport,
  rulesForSport,
  tierProgress,
} from "../apps/backend/src/achievements/rules/registry.ts";

let seq = 0;
function makeGame(overrides = {}) {
  seq += 1;
  return {
    gameId: `game-${seq}`,
    competitionId: "comp-1",
    target: 11,
    playerScore: 11,
    opponentScore: 6,
    won: true,
    winnerDeficit: 0,
    deuce: false,
    gpSaved: 0,
    longestRun: 3,
    createdAt: "2026-01-05T10:00:00.000Z",
    endedAt: "2026-01-05T10:05:00.000Z",
    opponentIsRegistered: true,
    ...overrides,
  };
}

function byKey(results) {
  return Object.fromEntries(results.map((item) => [item.key, item]));
}

test("sport registry exposes table_tennis with 6 Match Performance rules", () => {
  assert.equal(isAchievementSport("table_tennis"), true);
  assert.equal(isAchievementSport("badminton"), false);
  const rules = rulesForSport("table_tennis");
  assert.deepEqual(
    rules.map((r) => r.key),
    [
      "comeback_kid",
      "nerves_of_steel",
      "wall_of_defense",
      "unstoppable_run",
      "dominant_victory",
      "clean_sheet",
    ],
  );
  for (const rule of rules) {
    assert.equal(rule.sport, "table_tennis");
    assert.equal(rule.category, "match_performance");
  }
});

test("evaluates 11-point, 21-point, and guest games across all 6 rules", () => {
  const games = [
    // 11-pt win against guest: comeback by 5, deuce, 2 gp saved, 6-point run
    makeGame({
      target: 11,
      playerScore: 13,
      opponentScore: 11,
      won: true,
      winnerDeficit: 5,
      deuce: true,
      gpSaved: 2,
      longestRun: 6,
      opponentIsRegistered: false,
    }),
    // 11-pt win after trailing by 4: does NOT count for comeback_kid (requires >= 5)
    makeGame({
      target: 11,
      playerScore: 11,
      opponentScore: 5,
      won: true,
      winnerDeficit: 4,
      deuce: false,
      gpSaved: 0,
      longestRun: 5,
    }),
    // 11-pt dominant win (opponentScore = 4)
    makeGame({
      target: 11,
      playerScore: 11,
      opponentScore: 4,
      won: true,
    }),
    // 21-pt dominant win (opponentScore = 10) against guest
    makeGame({
      target: 21,
      playerScore: 21,
      opponentScore: 10,
      won: true,
      opponentIsRegistered: false,
    }),
    // 21-pt non-dominant win (opponentScore = 11)
    makeGame({
      target: 21,
      playerScore: 21,
      opponentScore: 11,
      won: true,
    }),
    // Loss with 3 gpSaved and 7-point run: counts for wall_of_defense and unstoppable_run,
    // but NOT comeback_kid, nerves_of_steel, dominant_victory, or clean_sheet
    makeGame({
      target: 11,
      playerScore: 10,
      opponentScore: 12,
      won: false,
      winnerDeficit: 6,
      deuce: true,
      gpSaved: 3,
      longestRun: 7,
    }),
    // Clean sheet 11-0 win: also qualifies as dominant_victory
    makeGame({
      target: 11,
      playerScore: 11,
      opponentScore: 0,
      won: true,
      longestRun: 11,
    }),
  ];

  const evaluated = byKey(evaluateSportAchievements("table_tennis", games));

  assert.equal(evaluated.comeback_kid.progress, 1);
  assert.equal(evaluated.comeback_kid.currentTier, "bronze");
  assert.equal(evaluated.comeback_kid.nextThreshold, 5);
  assert.deepEqual(evaluated.comeback_kid.qualifiedTiers, ["bronze"]);

  assert.equal(evaluated.nerves_of_steel.progress, 1);
  assert.equal(evaluated.nerves_of_steel.currentTier, "bronze");
  assert.equal(evaluated.nerves_of_steel.nextThreshold, 5);

  assert.equal(evaluated.wall_of_defense.progress, 5);
  assert.equal(evaluated.wall_of_defense.currentTier, "bronze");
  assert.equal(evaluated.wall_of_defense.nextThreshold, 20);

  assert.equal(evaluated.unstoppable_run.progress, 3);
  assert.equal(evaluated.unstoppable_run.currentTier, "bronze");
  assert.equal(evaluated.unstoppable_run.nextThreshold, 5);

  // 11-4, 21-10, and 11-0 all qualify as dominant victories
  assert.equal(evaluated.dominant_victory.progress, 3);
  assert.equal(evaluated.dominant_victory.currentTier, "bronze");
  assert.equal(evaluated.dominant_victory.nextThreshold, 5);

  assert.equal(evaluated.clean_sheet.progress, 1);
  assert.equal(evaluated.clean_sheet.currentTier, "milestone");
  assert.equal(evaluated.clean_sheet.nextThreshold, null);
  assert.deepEqual(evaluated.clean_sheet.qualifiedTiers, ["milestone"]);
});

test("tier thresholds advance through bronze, silver, gold and reduce cleanly when games are removed", () => {
  const games = Array.from({ length: 15 }, () =>
    makeGame({ won: true, deuce: true, gpSaved: 4 }),
  );
  const full = byKey(evaluateSportAchievements("table_tennis", games));
  assert.equal(full.nerves_of_steel.progress, 15);
  assert.equal(full.nerves_of_steel.currentTier, "gold");
  assert.equal(full.nerves_of_steel.nextThreshold, null);
  assert.deepEqual(full.nerves_of_steel.qualifiedTiers, [
    "bronze",
    "silver",
    "gold",
  ]);
  assert.equal(full.wall_of_defense.progress, 60);
  assert.equal(full.wall_of_defense.currentTier, "gold");
  assert.equal(full.wall_of_defense.nextThreshold, null);

  // Removing 10 games drops nerves_of_steel to 5 (silver) and wall_of_defense to 20 (silver)
  const reduced = byKey(
    evaluateSportAchievements("table_tennis", games.slice(0, 5)),
  );
  assert.equal(reduced.nerves_of_steel.progress, 5);
  assert.equal(reduced.nerves_of_steel.currentTier, "silver");
  assert.equal(reduced.nerves_of_steel.nextThreshold, 15);
  assert.deepEqual(reduced.nerves_of_steel.qualifiedTiers, [
    "bronze",
    "silver",
  ]);
  assert.equal(reduced.wall_of_defense.progress, 20);
  assert.equal(reduced.wall_of_defense.currentTier, "silver");
  assert.equal(reduced.wall_of_defense.nextThreshold, 50);

  // Empty history produces 0 progress and no unlocked tiers
  const empty = byKey(evaluateSportAchievements("table_tennis", []));
  for (const item of Object.values(empty)) {
    assert.equal(item.progress, 0);
    assert.equal(item.currentTier, null);
    assert.deepEqual(item.qualifiedTiers, []);
    assert.notEqual(item.nextThreshold, null);
  }
});

test("tierProgress clamps negative progress to zero", () => {
  const result = tierProgress(
    [
      { tier: "bronze", threshold: 1 },
      { tier: "silver", threshold: 5 },
    ],
    -3,
  );
  assert.equal(result.currentTier, null);
  assert.equal(result.nextThreshold, 1);
  assert.deepEqual(result.qualifiedTiers, []);
});
