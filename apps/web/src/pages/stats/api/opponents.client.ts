import { request } from "@/shared/api/request";
import type { Opponent } from "../model/stats";

export function fetchOpponents(signal: AbortSignal) {
  return request<{ opponents: Opponent[] }>("stats/opponents", { signal });
}
