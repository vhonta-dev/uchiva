import { request } from "@/shared/api/request";
import type {
  AchievementSport,
  FriendAchievementsResponse,
  SelfAchievementsResponse,
  UnacknowledgedAchievementsResponse,
} from "../model/achievement";

export function fetchSelfAchievements(
  sport: AchievementSport = "table_tennis",
  signal?: AbortSignal,
) {
  return request<SelfAchievementsResponse>(
    `achievements?sport=${encodeURIComponent(sport)}`,
    signal ? { signal } : undefined,
  );
}

export function fetchFriendAchievements(
  playerId: string,
  sport: AchievementSport = "table_tennis",
  signal?: AbortSignal,
) {
  return request<FriendAchievementsResponse>(
    `players/${encodeURIComponent(playerId)}/achievements?sport=${encodeURIComponent(sport)}`,
    signal ? { signal } : undefined,
  );
}

export function fetchUnacknowledgedAchievements(
  sport: AchievementSport = "table_tennis",
  signal?: AbortSignal,
) {
  return request<UnacknowledgedAchievementsResponse>(
    `achievements/unacknowledged?sport=${encodeURIComponent(sport)}`,
    signal ? { signal } : undefined,
  );
}

export function acknowledgeAchievementUnlock(unlockId: string) {
  return request<{ acknowledged: true }>(
    `achievements/unlocks/${encodeURIComponent(unlockId)}/acknowledge`,
    { body: {} },
  );
}
