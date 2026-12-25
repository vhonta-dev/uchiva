import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  type Competition,
  type CompetitionGame,
  competitionGameHref,
  competitionHref,
  refreshCompetition,
} from "@/entities/competition";

export function useScoreboardNavigation(
  competition: Competition,
  game: CompetitionGame,
  playerId: string,
) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [baseline, setBaseline] = useState<number>();
  const followed = useRef(false);
  const canFollow =
    game.creatorId === playerId ||
    game.players.some(({ id }) => id === playerId);
  const competitionId = competition.id;

  useEffect(() => {
    if (!canFollow) return;
    let active = true;
    let retry: number | undefined;
    async function readBaseline() {
      try {
        const snapshot = await refreshCompetition(
          client,
          competitionId,
          playerId,
        );
        if (active) setBaseline(snapshot.revision);
      } catch {
        if (active) retry = window.setTimeout(readBaseline, 3_000);
      }
    }
    void readBaseline();
    return () => {
      active = false;
      window.clearTimeout(retry);
    };
  }, [canFollow, client, competitionId, playerId]);

  useEffect(() => {
    if (!canFollow || followed.current || baseline === undefined) return;
    const revision = competition.revision ?? 0;
    const rematch = competition.games.reduce<CompetitionGame | undefined>(
      (latest, candidate) => {
        const created = candidate.createdRevision ?? 0;
        if (
          candidate.rematchOfId !== game.id ||
          created <= baseline ||
          created > revision
        )
          return latest;
        return created > (latest?.createdRevision ?? 0) ? candidate : latest;
      },
      undefined,
    );
    if (rematch) {
      followed.current = true;
      navigate(competitionGameHref(competitionId, rematch.id));
    } else if (
      game.dismissalRevision !== undefined &&
      game.dismissalRevision > baseline &&
      game.dismissalRevision <= revision
    ) {
      followed.current = true;
      navigate(competitionHref(competitionId), { replace: true });
    }
  }, [
    baseline,
    canFollow,
    competition,
    competitionId,
    game.id,
    game.dismissalRevision,
    navigate,
  ]);
}
