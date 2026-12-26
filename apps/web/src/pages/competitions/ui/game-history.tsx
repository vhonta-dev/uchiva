import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import {
  type Competition,
  type CompetitionGame,
  displayName,
  gameHistoryQuery,
  ScoreProgression,
} from "@/entities/competition";
import { ApiError } from "@/shared/api/request";

export function GameHistory({
  competition,
  game,
  viewerId,
  refresh,
}: {
  competition: Competition;
  game: CompetitionGame;
  viewerId: string;
  refresh: () => void;
}) {
  const historyVersion = game.historyVersion;
  const history = useQuery(
    gameHistoryQuery(viewerId, competition.id, game.id, historyVersion),
  );
  const ahead =
    history.data !== undefined &&
    historyVersion !== undefined &&
    history.data.historyVersion > historyVersion;
  const unavailable =
    history.error instanceof ApiError && history.error.status === 404;
  useEffect(() => {
    if (ahead || unavailable) refresh();
  }, [ahead, unavailable, refresh]);
  const rallies =
    history.data?.historyVersion === historyVersion
      ? history.data?.rallies
      : undefined;

  const [first, second] = game.players;
  return (
    <section aria-label="Game history" className="space-y-3 pt-2">
      <h2 className="sr-only">Game history</h2>
      {history.isError || historyVersion === undefined ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="status">Game history unavailable.</p>
          <button
            type="button"
            className="min-h-11 underline"
            onClick={() => {
              if (historyVersion === undefined) refresh();
              else void history.refetch();
            }}
          >
            Retry history
          </button>
        </div>
      ) : rallies === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading game history…
        </p>
      ) : rallies.length === 0 ? (
        <p className="text-sm text-muted-foreground">No points recorded yet.</p>
      ) : (
        <>
          {game.status === "finished" && first && second && (
            <ScoreProgression
              firstName={displayName(competition, first.id)}
              secondName={displayName(competition, second.id)}
              scores={rallies.map(({ scores }) => ({
                first: scores[first.id] ?? 0,
                second: scores[second.id] ?? 0,
              }))}
            />
          )}
          <ol className="list-decimal space-y-1 pl-7 text-sm">
            {rallies.map(({ playerId, scores }) => {
              const score = game.players.map(({ id }) => scores[id]).join("–");
              return (
                <li key={score}>
                  <span className="flex flex-wrap justify-between gap-x-3 wrap-anywhere">
                    <span>{displayName(competition, playerId)} scored</span>
                    <span className="tabular-nums">{score}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
