import { request } from "@/shared/api/request";
import type { GamePage } from "../model/stats";

export function fetchOlderGames(
  opponentId: string,
  before: string,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ opponentId, before });
  return request<GamePage>(`stats/head-to-head/games?${params}`, { signal });
}
