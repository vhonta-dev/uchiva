export type AchievementSport = "table_tennis";
export type AchievementCategory = "match_performance";
export type AchievementTier = "bronze" | "silver" | "gold" | "milestone";
export type AchievementProgression = "tiered" | "one-off";

export type AchievementTierSpec = {
  tier: AchievementTier;
  threshold: number;
};

export type SelfAchievementUnlock = {
  id: string;
  tier: AchievementTier;
  unlockedAt: string;
  acknowledgedAt: string | null;
};

export type SelfAchievement = {
  key: string;
  sport: AchievementSport;
  category: AchievementCategory;
  progression: AchievementProgression;
  tiers: AchievementTierSpec[];
  progress: number;
  currentTier: AchievementTier | null;
  nextThreshold: number | null;
  unlocks: SelfAchievementUnlock[];
};

export type SelfAchievementsResponse = {
  sport: AchievementSport;
  achievements: SelfAchievement[];
};

export type FriendAchievementUnlock = {
  tier: AchievementTier;
  unlockedAt: string;
};

export type FriendAchievement = {
  key: string;
  sport: AchievementSport;
  category: AchievementCategory;
  progression: AchievementProgression;
  currentTier: AchievementTier;
  unlockedAt: string;
  unlocks: FriendAchievementUnlock[];
};

export type FriendAchievementsResponse = {
  sport: AchievementSport;
  player: { id: string; displayName: string };
  achievements: FriendAchievement[];
};

export type UnacknowledgedAchievementUnlock = {
  id: string;
  sport: AchievementSport;
  achievementKey: string;
  tier: AchievementTier;
  unlockedAt: string;
};

export type UnacknowledgedAchievementsResponse = {
  unlocks: UnacknowledgedAchievementUnlock[];
};

const KNOWN_RULES = new Set([
  "comeback_kid",
  "nerves_of_steel",
  "wall_of_defense",
  "unstoppable_run",
  "dominant_victory",
  "clean_sheet",
]);

export function achievementMessageIds(key: string): {
  titleId: string;
  descriptionId: string;
  known: boolean;
} {
  const known = KNOWN_RULES.has(key);
  return {
    titleId: `achievements.rule.${key}.title`,
    descriptionId: `achievements.rule.${key}.description`,
    known,
  };
}

export function tierMessageId(tier: AchievementTier | null): string {
  return tier ? `achievements.tier.${tier}` : "achievements.tier.locked";
}

export function nextTierSpec(
  achievement: Pick<SelfAchievement, "tiers" | "nextThreshold">,
): AchievementTierSpec | null {
  if (achievement.nextThreshold === null) return null;
  return (
    achievement.tiers.find(
      (spec) => spec.threshold === achievement.nextThreshold,
    ) ?? null
  );
}

export function achievementProgressPercent(
  progress: number,
  nextThreshold: number | null,
  currentTier: AchievementTier | null,
): number {
  if (nextThreshold === null) {
    return currentTier ? 100 : 0;
  }
  if (nextThreshold <= 0) return 0;
  return Math.min(
    100,
    Math.max(0, Math.round((progress / nextThreshold) * 100)),
  );
}
