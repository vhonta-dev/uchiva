import { queryOptions } from "@tanstack/react-query";
import { searchPlayers } from "./player-search.client";

export const playerSearchQuery = (viewerId: string, query: string) =>
  queryOptions({
    queryKey: ["player-search", viewerId, query],
    queryFn: ({ signal }) => searchPlayers(query, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
