import { request } from "@/shared/api/request";
import { competitionHref } from "./competition.client";

export function fetchWatchReadiness(
  id: string,
  firstPlayerId: string,
  secondPlayerId: string,
  signal: AbortSignal,
) {
  const pair = new URLSearchParams({ firstPlayerId, secondPlayerId });
  return request<{ bothReady: boolean }>(
    `${competitionHref(id).slice(1)}/watch-readiness?${pair}`,
    { signal },
  );
}
