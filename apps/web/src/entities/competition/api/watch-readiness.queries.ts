import { queryOptions } from "@tanstack/react-query";
import { fetchWatchReadiness } from "./watch-readiness.client";

export const watchReadinessQuery = (
  competitionId: string,
  first: string,
  second: string,
  enabled = true,
) =>
  queryOptions({
    queryKey: ["watch-readiness", competitionId, first, second],
    queryFn: ({ signal }) =>
      fetchWatchReadiness(competitionId, first, second, signal),
    enabled: enabled && Boolean(first && second),
    retry: false,
    refetchInterval: 30_000,
  });
