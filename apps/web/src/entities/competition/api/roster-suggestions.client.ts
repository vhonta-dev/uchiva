import type { Player } from "@/entities/player";
import { request } from "@/shared/api/request";

export const fetchRosterSuggestions = (signal: AbortSignal) =>
  request<{ players: Player[] }>("competitions/roster-suggestions", { signal });
