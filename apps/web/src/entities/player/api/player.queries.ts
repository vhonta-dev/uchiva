import { queryOptions } from "@tanstack/react-query";
import { fetchCurrentPlayer } from "./player.client";

export const currentPlayerQuery = queryOptions({
  queryKey: ["me"],
  queryFn: ({ signal }) => fetchCurrentPlayer(signal),
});
