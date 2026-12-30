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
  let needsRefresh = false;
  client.setQueryData(queryKey, (current) => {
    if ("games" in saved) {
      if (saved.revision === undefined) needsRefresh = true;
      return current?.revision !== undefined && saved.revision === undefined
        ? { ...saved, revision: current.revision }
        : saved;
    }
    if (!current || current.status === "ended") {
      needsRefresh = true;
      return current;
    }
    const { competitionRevision, ...gameWithoutRevision } = saved;
    if (competitionRevision === undefined) needsRefresh = true;
    const revision =
      competitionRevision !== undefined
        ? Math.max(current.revision ?? 0, competitionRevision)
        : current.revision;

    if (!current.games.some((game) => game.id === saved.id)) {
      if (saved.rematchOfId) needsRefresh = true;
      const inserted: CompetitionGame =
        !gameWithoutRevision.history &&
        gameWithoutRevision.historyVersion === 1 &&
        gameWithoutRevision.creatorId === viewerId
          ? {
              ...gameWithoutRevision,
              history: { version: 1, undo: null, redo: null },
            }
          : gameWithoutRevision;
      return {
        ...current,
        ...(revision !== undefined && { revision }),
        games: [inserted, ...current.games],
      };
    }

    return {
      ...current,
      ...(revision !== undefined && { revision }),
      games: current.games.map((game) => {
        if (game.id !== saved.id) return game;
        if (!coversGame(saved, game)) {
          needsRefresh = true;
          return game;
        }
        if (
          !gameWithoutRevision.history &&
          game.history &&
          gameWithoutRevision.historyVersion === game.history.version &&
          gameWithoutRevision.modeVersion === game.modeVersion &&
          gameWithoutRevision.creatorId === game.creatorId
        ) {
          return { ...gameWithoutRevision, history: game.history };
        }
        if (!gameWithoutRevision.history) {
          needsRefresh = true;
        }
        return gameWithoutRevision;
      }),
    };
  });
  if (needsRefresh) {
    scheduleCompetitionRefresh(client, id, viewerId);
  }
  if (!("games" in saved) && saved.status === "finished") {
    void client.invalidateQueries({ queryKey: ["stats", viewerId] });
  }
}
