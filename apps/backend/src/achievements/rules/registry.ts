import { TABLE_TENNIS_RULES } from "./table-tennis.rules.ts";
import {
  ACHIEVEMENT_SPORTS,
  type AchievementRule,
  type AchievementSport,
  type AchievementTier,
  type AchievementTierSpec,
  type EvaluatedAchievement,
  type EvaluatedGame,
} from "./types.ts";

export const ACHIEVEMENT_RULES_BY_SPORT: Record<
  AchievementSport,
  readonly AchievementRule[]
> = {
  table_tennis: TABLE_TENNIS_RULES,
};

export function isAchievementSport(value: string): value is AchievementSport {
  return (ACHIEVEMENT_SPORTS as readonly string[]).includes(value);
}

export function rulesForSport(
  sport: AchievementSport,
): readonly AchievementRule[] {
  return ACHIEVEMENT_RULES_BY_SPORT[sport];
}

export function tierProgress(
  tiers: readonly AchievementTierSpec[],
  progress: number,
): {
  qualifiedTiers: AchievementTier[];
  currentTier: AchievementTier | null;
  nextThreshold: number | null;
} {
  const safeProgress = Math.max(0, Math.trunc(progress));
  const qualifiedTiers: AchievementTier[] = [];
  let nextThreshold: number | null = null;
  for (const spec of tiers) {
    if (safeProgress >= spec.threshold) {
      qualifiedTiers.push(spec.tier);
    } else if (nextThreshold === null) {
      nextThreshold = spec.threshold;
    }
  }
  return {
    qualifiedTiers,
    currentTier: qualifiedTiers.at(-1) ?? null,
    nextThreshold,
  };
}

export function evaluateAchievementRule(
  rule: AchievementRule,
  games: readonly EvaluatedGame[],
): EvaluatedAchievement {
  const progress = Math.max(0, Math.trunc(rule.evaluate(games)));
  const { qualifiedTiers, currentTier, nextThreshold } = tierProgress(
    rule.tiers,
    progress,
  );
  return {
    key: rule.key,
    sport: rule.sport,
    category: rule.category,
    progression: rule.progression,
    tiers: rule.tiers,
    progress,
    currentTier,
    nextThreshold,
    qualifiedTiers,
  };
}

export function evaluateSportAchievements(
  sport: AchievementSport,
  games: readonly EvaluatedGame[],
): EvaluatedAchievement[] {
  return rulesForSport(sport).map((rule) =>
    evaluateAchievementRule(rule, games),
  );
}
