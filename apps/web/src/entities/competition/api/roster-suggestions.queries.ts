import { queryOptions } from "@tanstack/react-query";
import { fetchRosterSuggestions } from "./roster-suggestions.client";

export const rosterSuggestionsQuery = (viewerId: string) =>
  queryOptions({
    queryKey: ["roster-suggestions", viewerId],
    queryFn: ({ signal }) => fetchRosterSuggestions(signal),
  });
