import { request } from "@/shared/api/request";
import type { PlayerStatsSummary } from "../model/stats-summary";

export function fetchStatsSummary(signal?: AbortSignal) {
  return request<PlayerStatsSummary>("stats/summary", signal ? { signal } : {});
}
