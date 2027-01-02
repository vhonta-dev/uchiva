import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import type { PlayerRow } from "../infrastructure/database/schema.ts";
import { PlayersService } from "../players/players.service.ts";
import { AchievementsDao } from "./persistence/achievements.dao.ts";
import { rulesForSport, tierProgress } from "./rules/registry.ts";
import type {
  AchievementCategory,
  AchievementProgression,
  AchievementSport,
  AchievementTier,
  AchievementTierSpec,
} from "./rules/types.ts";

export type SelfAchievementUnlockView = {
  id: string;
  tier: AchievementTier;
  unlockedAt: string;
  acknowledgedAt: string | null;
};

export type SelfAchievementView = {
  key: string;
  sport: AchievementSport;
  category: AchievementCategory;
  progression: AchievementProgression;
  tiers: readonly AchievementTierSpec[];
  progress: number;
  currentTier: AchievementTier | null;
  nextThreshold: number | null;
  unlocks: SelfAchievementUnlockView[];
};

export type FriendAchievementUnlockView = {
  tier: AchievementTier;
  unlockedAt: string;
};

export type FriendAchievementView = {
  key: string;
  sport: AchievementSport;
  category: AchievementCategory;
  progression: AchievementProgression;
  currentTier: AchievementTier;
  unlockedAt: string;
  unlocks: FriendAchievementUnlockView[];
};

export type UnacknowledgedUnlockView = {
  id: string;
  sport: AchievementSport;
  achievementKey: string;
  tier: AchievementTier;
  unlockedAt: string;
};

@Injectable()
export class AchievementsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(AchievementsDao) private readonly dao: AchievementsDao,
  ) {}

  async selfAchievements(
    identity: PlayerRow | undefined,
    sport: AchievementSport = "table_tennis",
  ): Promise<{
    sport: AchievementSport;
    achievements: SelfAchievementView[];
  }> {
    const player = await this.players.resolvePlayer(identity);
    const { progressRows, unlockRows } = await this.dao.selfAchievements(
      player.id,
      sport,
    );

    const progressByKey = new Map(
      progressRows.map((row) => [row.achievement_key, row]),
    );
    const unlocksByKey = Map.groupBy(unlockRows, (row) => row.achievement_key);

    const achievements: SelfAchievementView[] = rulesForSport(sport).map(
      (rule) => {
        const tierOrder = new Map(
          rule.tiers.map((spec, index) => [spec.tier, index]),
        );
        const saved = progressByKey.get(rule.key);
        const progress = saved?.progress ?? 0;
        const { nextThreshold } = tierProgress(rule.tiers, progress);
        const ruleUnlocks = (unlocksByKey.get(rule.key) ?? [])
          .filter((row) => tierOrder.has(row.tier as AchievementTier))
          .toSorted(
            (a, b) =>
              (tierOrder.get(a.tier as AchievementTier) ?? 0) -
              (tierOrder.get(b.tier as AchievementTier) ?? 0),
          )
          .map((row) => ({
            id: row.id,
            tier: row.tier as AchievementTier,
            unlockedAt: row.unlocked_at,
            acknowledgedAt: row.acknowledged_at,
          }));
        const currentTier =
          (saved?.current_tier as AchievementTier | null | undefined) ??
          ruleUnlocks.at(-1)?.tier ??
          null;

        return {
          key: rule.key,
          sport: rule.sport,
          category: rule.category,
          progression: rule.progression,
          tiers: rule.tiers,
          progress,
          currentTier,
          nextThreshold,
          unlocks: ruleUnlocks,
        };
      },
    );

    return { sport, achievements };
  }

  async friendAchievements(
    identity: PlayerRow | undefined,
    targetPlayerId: string,
    sport: AchievementSport = "table_tennis",
  ): Promise<{
    sport: AchievementSport;
    player: { id: string; displayName: string };
    achievements: FriendAchievementView[];
  }> {
    const viewer = await this.players.resolvePlayer(identity);
    const result = await this.dao.friendAchievements(
      viewer.id,
      targetPlayerId,
      sport,
    );
    if (!result) {
      throw apiError(404, "PLAYER_NOT_FOUND", "Player not found.");
    }

    const unlocksByKey = Map.groupBy(
      result.unlockRows,
      (row) => row.achievement_key,
    );
    const achievements: FriendAchievementView[] = [];

    for (const rule of rulesForSport(sport)) {
      const tierOrder = new Map(
        rule.tiers.map((spec, index) => [spec.tier, index]),
      );
      const ruleUnlocks = (unlocksByKey.get(rule.key) ?? [])
        .filter((row) => tierOrder.has(row.tier as AchievementTier))
        .toSorted(
          (a, b) =>
            (tierOrder.get(a.tier as AchievementTier) ?? 0) -
            (tierOrder.get(b.tier as AchievementTier) ?? 0),
        )
        .map((row) => ({
          tier: row.tier as AchievementTier,
          unlockedAt: row.unlocked_at,
        }));
      const highest = ruleUnlocks.at(-1);
      if (!highest) continue;
      achievements.push({
        key: rule.key,
        sport: rule.sport,
        category: rule.category,
        progression: rule.progression,
        currentTier: highest.tier,
        unlockedAt: highest.unlockedAt,
        unlocks: ruleUnlocks,
      });
    }

    return {
      sport,
      player: result.player,
      achievements,
    };
  }

  async unacknowledgedUnlocks(
    identity: PlayerRow | undefined,
    sport: AchievementSport = "table_tennis",
  ): Promise<{ unlocks: UnacknowledgedUnlockView[] }> {
    const player = await this.players.resolvePlayer(identity);
    const rows = await this.dao.unacknowledgedUnlocks(player.id, sport);
    return {
      unlocks: rows.map((row) => ({
        id: row.id,
        sport: row.sport as AchievementSport,
        achievementKey: row.achievement_key,
        tier: row.tier as AchievementTier,
        unlockedAt: row.unlocked_at,
      })),
    };
  }

  async acknowledgeUnlock(
    identity: PlayerRow | undefined,
    unlockId: string,
  ): Promise<{ acknowledged: true }> {
    const player = await this.players.resolvePlayer(identity);
    const acknowledged = await this.dao.acknowledgeUnlock(player.id, unlockId);
    if (!acknowledged) {
      throw apiError(
        404,
        "ACHIEVEMENT_UNLOCK_NOT_FOUND",
        "Achievement unlock not found.",
      );
    }
    return { acknowledged: true };
  }
}
