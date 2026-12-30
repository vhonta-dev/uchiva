import { queryOptions } from "@tanstack/react-query";
import { fetchStatsSummary } from "./stats-summary.client";

export function statsSummaryQuery(viewerId: string) {
  return queryOptions({
    queryKey: ["stats", viewerId, "summary"],
    queryFn: ({ signal }) => fetchStatsSummary(signal),
  });
}
