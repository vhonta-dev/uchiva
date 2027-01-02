import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { AchievementSport } from "../model/achievement";
import {
  fetchFriendAchievements,
  fetchSelfAchievements,
  fetchUnacknowledgedAchievements,
} from "./achievement.client";

export const selfAchievementsQuery = (
  viewerId: string,
  sport: AchievementSport = "table_tennis",
) =>
  queryOptions({
    queryKey: ["achievements", "self", viewerId, sport] as const,
    queryFn: ({ signal }) => fetchSelfAchievements(sport, signal),
  });

export const friendAchievementsQuery = (
  viewerId: string,
  friendId: string,
  sport: AchievementSport = "table_tennis",
) =>
  queryOptions({
    queryKey: ["achievements", "friend", viewerId, friendId, sport] as const,
    queryFn: ({ signal }) => fetchFriendAchievements(friendId, sport, signal),
  });

export const unacknowledgedAchievementsQuery = (
  viewerId: string,
  sport: AchievementSport = "table_tennis",
) =>
  queryOptions({
    queryKey: ["achievements", "unacknowledged", viewerId, sport] as const,
    queryFn: ({ signal }) => fetchUnacknowledgedAchievements(sport, signal),
    refetchOnWindowFocus: true,
    staleTime: 0,
    gcTime: 0,
  });

const pendingRefreshes = new Map<string, ReturnType<typeof setTimeout>>();

export function scheduleAchievementsRefresh(
  client: QueryClient,
  viewerId: string,
  sport: AchievementSport = "table_tennis",
  followUpDelayMs = 1500,
): () => void {
  const invalidate = () => {
    void client.invalidateQueries({
      queryKey: unacknowledgedAchievementsQuery(viewerId, sport).queryKey,
      exact: true,
    });
    void client.invalidateQueries({
      queryKey: selfAchievementsQuery(viewerId, sport).queryKey,
      exact: true,
    });
  };

  invalidate();

  const timerKey = `${viewerId}:${sport}`;
  const existing = pendingRefreshes.get(timerKey);
  if (existing !== undefined) {
    clearTimeout(existing);
  }
  const timer = setTimeout(() => {
    pendingRefreshes.delete(timerKey);
    invalidate();
  }, followUpDelayMs);
  pendingRefreshes.set(timerKey, timer);

  return () => {
    if (pendingRefreshes.get(timerKey) === timer) {
      clearTimeout(timer);
      pendingRefreshes.delete(timerKey);
    }
  };
}
