import type { AchievementRule, AchievementTierSpec } from "./types.ts";

const STANDARD_TIERS: readonly AchievementTierSpec[] = [
  { tier: "bronze", threshold: 1 },
  { tier: "silver", threshold: 5 },
  { tier: "gold", threshold: 15 },
];

const DEFENSE_TIERS: readonly AchievementTierSpec[] = [
  { tier: "bronze", threshold: 5 },
  { tier: "silver", threshold: 20 },
  { tier: "gold", threshold: 50 },
];

const ONE_OFF_TIER: readonly AchievementTierSpec[] = [
  { tier: "milestone", threshold: 1 },
];

export const TABLE_TENNIS_RULES: readonly AchievementRule[] = [
  {
    key: "comeback_kid",
    sport: "table_tennis",
    category: "match_performance",
    progression: "tiered",
    tiers: STANDARD_TIERS,
    evaluate(games) {
      let count = 0;
      for (const game of games) {
        if (game.won && game.winnerDeficit >= 5) count++;
      }
      return count;
    },
  },
  {
    key: "nerves_of_steel",
    sport: "table_tennis",
    category: "match_performance",
    progression: "tiered",
    tiers: STANDARD_TIERS,
    evaluate(games) {
      let count = 0;
      for (const game of games) {
        if (game.won && game.deuce) count++;
      }
      return count;
    },
  },
  {
    key: "wall_of_defense",
    sport: "table_tennis",
    category: "match_performance",
    progression: "tiered",
    tiers: DEFENSE_TIERS,
    evaluate(games) {
      let total = 0;
      for (const game of games) {
        if (game.gpSaved > 0) total += game.gpSaved;
      }
      return total;
    },
  },
  {
    key: "unstoppable_run",
    sport: "table_tennis",
    category: "match_performance",
    progression: "tiered",
    tiers: STANDARD_TIERS,
    evaluate(games) {
      let count = 0;
      for (const game of games) {
        if (game.longestRun >= 6) count++;
      }
      return count;
    },
  },
  {
    key: "dominant_victory",
    sport: "table_tennis",
    category: "match_performance",
    progression: "tiered",
    tiers: STANDARD_TIERS,
    evaluate(games) {
      let count = 0;
      for (const game of games) {
        if (!game.won) continue;
        if (
          (game.target === 11 && game.opponentScore <= 4) ||
          (game.target === 21 && game.opponentScore <= 10)
        ) {
          count++;
        }
      }
      return count;
    },
  },
  {
    key: "clean_sheet",
    sport: "table_tennis",
    category: "match_performance",
    progression: "one-off",
    tiers: ONE_OFF_TIER,
    evaluate(games) {
      let count = 0;
      for (const game of games) {
        if (game.won && game.opponentScore === 0) count++;
      }
      return count;
    },
  },
];
