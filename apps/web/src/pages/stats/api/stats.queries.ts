import { queryOptions, skipToken } from "@tanstack/react-query";
import { fetchHeadToHead } from "./head-to-head.client";
import { fetchOlderGames } from "./older-games.client";
import { fetchOpponents } from "./opponents.client";

export function opponentsQuery(viewerId: string) {
  return queryOptions({
    queryKey: ["stats", viewerId, "opponents"],
    queryFn: ({ signal }) => fetchOpponents(signal),
  });
}

export function headToHeadQuery(
  viewerId: string,
  opponentId: string,
  timeZone: string,
) {
  return queryOptions({
    queryKey: ["stats", viewerId, "head-to-head", opponentId, timeZone],
    queryFn: ({ signal }) => fetchHeadToHead(opponentId, timeZone, signal),
  });
}

export function olderGamesQuery(
  viewerId: string,
  opponentId: string,
  before: string | undefined,
) {
  return queryOptions({
    queryKey: ["stats", viewerId, "head-to-head", opponentId, "games", before],
    queryFn: before
      ? ({ signal }) => fetchOlderGames(opponentId, before, signal)
      : skipToken,
  });
}
