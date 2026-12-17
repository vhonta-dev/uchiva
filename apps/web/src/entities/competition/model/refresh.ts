import type { QueryClient } from "@tanstack/react-query";
import { competitionQuery } from "../api/competition.queries";
import {
  type Competition,
  type CompetitionGame,
  coversGame,
} from "./competition";

export function refreshCompetition(
  client: QueryClient,
  id: string,
  viewerId: string,
) {
  return client.fetchQuery({ ...competitionQuery(id, viewerId), retry: false });
}

export function scheduleCompetitionRefresh(
  client: QueryClient,
  id: string,
  viewerId: string,
) {
  void refreshCompetition(client, id, viewerId).catch(() => undefined);
}

export async function applyCompetitionWrite(
  client: QueryClient,
  id: string,
  viewerId: string,
  saved: Competition | CompetitionGame,
) {
  const { queryKey } = competitionQuery(id, viewerId);
  await client.cancelQueries({ queryKey, exact: true });
  client.setQueryData(queryKey, (current) => {
    if ("games" in saved) {
      return current?.revision !== undefined && saved.revision === undefined
        ? { ...saved, revision: current.revision }
        : saved;
    }
    if (!current || current.status === "ended") return current;
    if (!current.games.some((game) => game.id === saved.id)) {
      return { ...current, games: [...current.games, saved] };
    }
    return {
      ...current,
      games: current.games.map((game) => {
        if (game.id !== saved.id) return game;
        if (!coversGame(saved, game)) return game;
        if (
          !saved.history &&
          game.history &&
          saved.historyVersion === game.history.version &&
          saved.modeVersion === game.modeVersion
        )
          return game;
        return saved;
      }),
    };
  });
  scheduleCompetitionRefresh(client, id, viewerId);
}
