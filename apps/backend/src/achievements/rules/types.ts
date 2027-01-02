export const ACHIEVEMENT_SPORTS = ["table_tennis"] as const;
export type AchievementSport = (typeof ACHIEVEMENT_SPORTS)[number];

export const ACHIEVEMENT_CATEGORIES = ["match_performance"] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

export type TieredAchievementTier = "bronze" | "silver" | "gold";
export type OneOffAchievementTier = "milestone";
export type AchievementTier = TieredAchievementTier | OneOffAchievementTier;
export type AchievementProgression = "tiered" | "one-off";

export type AchievementTierSpec = {
  readonly tier: AchievementTier;
  readonly threshold: number;
};

export type EvaluatedGame = {
  gameId: string;
  competitionId: string;
  target: 11 | 21;
  playerScore: number;
  opponentScore: number;
  won: boolean;
  winnerDeficit: number;
  deuce: boolean;
  gpSaved: number;
  longestRun: number;
  createdAt: string;
  endedAt: string | null;
  opponentIsRegistered: boolean;
};

export type AchievementRule = {
  readonly key: string;
  readonly sport: AchievementSport;
  readonly category: AchievementCategory;
  readonly progression: AchievementProgression;
  readonly tiers: readonly AchievementTierSpec[];
  evaluate(games: readonly EvaluatedGame[]): number;
};

export type EvaluatedAchievement = {
  key: string;
  sport: AchievementSport;
  category: AchievementCategory;
  progression: AchievementProgression;
  tiers: readonly AchievementTierSpec[];
  progress: number;
  currentTier: AchievementTier | null;
  nextThreshold: number | null;
  qualifiedTiers: readonly AchievementTier[];
};
