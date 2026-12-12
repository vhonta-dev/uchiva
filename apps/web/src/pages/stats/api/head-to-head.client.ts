import { request } from "@/shared/api/request";
import type { HeadToHead } from "../model/stats";

export function fetchHeadToHead(
  opponentId: string,
  timeZone: string,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ opponentId, timeZone });
  return request<HeadToHead>(`stats/head-to-head?${params}`, { signal });
}
