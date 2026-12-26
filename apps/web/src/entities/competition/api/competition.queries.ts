import {
  type QueryClient,
  queryOptions,
  replaceEqualDeep,
} from "@tanstack/react-query";
import { ApiError } from "@/shared/api/request";
import { type Competition, coversGame } from "../model/competition";
import { fetchCompetition, fetchCompetitions } from "./competition.client";

export const competitionsQuery = queryOptions({
  queryKey: ["competitions"],
  queryFn: ({ signal }) => fetchCompetitions(signal),
});

export const competitionDetailKey = ["competition"] as const;

const competitionKey = (id: string, viewerId: string) => [
  ...competitionDetailKey,
  id,
  viewerId,
];
const latestHints = new WeakMap<object, number>();

export class CompetitionSnapshotPending extends Error {}

export function noteCompetitionRevision(
  client: QueryClient,
  id: string,
  viewerId: string,
  revision: number,
) {
  const query = client
    .getQueryCache()
    .find({ queryKey: competitionKey(id, viewerId), exact: true });
  if (query)
    latestHints.set(query, Math.max(revision, latestHints.get(query) ?? 0));
}

export const competitionQuery = (id: string, viewerId: string) =>
  queryOptions({
    queryKey: competitionKey(id, viewerId),
    queryFn: async ({ client, signal, queryKey }) => {
      const query = client.getQueryCache().find({ queryKey, exact: true });
      let snapshot: Competition;
      try {
        snapshot = await fetchCompetition(id, signal);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          query?.setState({ data: undefined, dataUpdatedAt: 0 });
          client.removeQueries({ queryKey: ["game-history", viewerId, id] });
          void client.invalidateQueries({
            queryKey: competitionsQuery.queryKey,
          });
        }
        throw error;
      }
      const minimum = query ? latestHints.get(query) : undefined;
      if (minimum !== undefined && (snapshot.revision ?? 0) < minimum) {
        throw new CompetitionSnapshotPending(
          "Waiting for the latest saved competition.",
        );
      }
      const current = client.getQueryData<Competition>(queryKey);
      if (current && (snapshot.revision ?? 0) >= (current.revision ?? 0)) {
        const visible = new Set(snapshot.games.map(({ id }) => id));
        for (const game of current.games) {
          if (!visible.has(game.id)) {
            client.removeQueries({
              queryKey: ["game-history", viewerId, id, game.id],
            });
          }
        }
      }
      return snapshot;
    },
    structuralSharing: (previous, incoming) => {
      const current = previous as Competition | undefined;
      const snapshot = incoming as Competition;
      if (
        current &&
        ((current.revision ?? 0) > (snapshot.revision ?? 0) ||
          (current.status === "ended" && snapshot.status === "open"))
      )
        return current;
      if (!current || snapshot.status === "ended")
        return replaceEqualDeep(current, snapshot);
      const games = new Map(snapshot.games.map((game) => [game.id, game]));
      for (const saved of current.games) {
        const incoming = games.get(saved.id);
        if (incoming && !coversGame(incoming, saved)) {
          games.set(saved.id, saved);
        }
      }
      return replaceEqualDeep(current, {
        ...snapshot,
        games: [...games.values()],
      });
    },
  });
