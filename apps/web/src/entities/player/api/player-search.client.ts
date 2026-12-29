import { request } from "@/shared/api/request";
import type { Player } from "../model/player";

export function searchPlayers(query: string, signal: AbortSignal) {
  return request<{ players: Player[] }>("players/search", {
    body: { query },
    signal,
  });
}
