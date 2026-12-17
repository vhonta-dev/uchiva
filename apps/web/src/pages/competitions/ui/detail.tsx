import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  applyCompetitionWrite,
  type Competition,
  type CompetitionGame,
  competitionGameHref,
  competitionsQuery,
  createCompetitionGame,
  displayName,
  endCompetition,
  gameResult,
  type ScoringMode,
  scheduleCompetitionRefresh,
  watchReadinessQuery,
} from "@/entities/competition";
import { Avatar } from "@/entities/player";
import { RequestError } from "@/shared/ui/request-state";
import { StatusBadge } from "@/shared/ui/status-badge";
import { CompetitionView } from "./view";

function AddGameForm({
  competition,
  playerId,
}: {
  competition: Competition;
  playerId: string;
}) {
  const navigate = useNavigate();
  const [selectedSecondId, setSecondPlayer] = useState("");
  const firstPlayer = competition.roster.find(({ id }) => id === playerId);
  const secondPlayer = competition.roster.find(
    ({ id }) => id === selectedSecondId,
  );
  const [other] = competition.roster.filter(({ id }) => id !== playerId);
  const fixedPair = competition.roster.length === 2 && firstPlayer && other;
  const firstPlayerId = firstPlayer?.id ?? "";
  const secondPlayerId = fixedPair ? other.id : (secondPlayer?.id ?? "");
  const [pickedMode, setMode] = useState<ScoringMode>();
  const readiness = useQuery(
    watchReadinessQuery(competition.id, firstPlayerId, secondPlayerId),
  );
  const scoringMode =
    pickedMode ??
    (readiness.data?.bothReady && !readiness.isError ? "two-watch" : "single");
  const [target, setTarget] = useState<11 | 21>(11);
  const client = useQueryClient();
  const refresh = (saved: Competition | CompetitionGame) =>
    applyCompetitionWrite(client, competition.id, playerId, saved);
  const add = useMutation({
    mutationFn: () =>
      createCompetitionGame(competition.id, {
        firstPlayerId,
        secondPlayerId,
        target,
        scoringMode,
      }),
    onSuccess: refresh,
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      firstPlayerId &&
      secondPlayerId &&
      firstPlayerId !== secondPlayerId &&
      !add.isPending
    ) {
      add.mutate(undefined, {
        onSuccess: (created) =>
          navigate(competitionGameHref(competition.id, created.id)),
      });
    }
  }

  return (
    <form className="panel space-y-3" onSubmit={submit}>
      <h2 className="text-lg font-semibold">Start a game</h2>
      <fieldset className="grid gap-3 sm:grid-cols-3" disabled={add.isPending}>
        {fixedPair ? (
          <p className="self-end wrap-anywhere sm:col-span-2">
            {firstPlayer.displayName} vs {other.displayName}
          </p>
        ) : (
          <>
            <p className="self-end wrap-anywhere">
              {firstPlayer?.displayName ?? "Your profile is not on this roster"}
            </p>
            <label className="field">
              Opponent
              <select
                required
                value={secondPlayerId}
                onChange={(event) => setSecondPlayer(event.target.value)}
              >
                <option value="">Choose a player</option>
                {competition.roster
                  .filter(({ id }) => id !== playerId)
                  .map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.displayName}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          Play to
          <select
            value={target}
            onChange={(event) =>
              setTarget(event.target.value === "21" ? 21 : 11)
            }
          >
            <option value={11}>11 points</option>
            <option value={21}>21 points</option>
          </select>
        </label>
      </fieldset>
      <label className="field">
        Scoring
        <select
          value={scoringMode}
          disabled={add.isPending}
          onChange={(event) =>
            setMode(event.target.value === "two-watch" ? "two-watch" : "single")
          }
        >
          <option value="single">One scorer</option>
          <option value="two-watch">Each player scores their own points</option>
        </select>
      </label>
      {add.error && <RequestError error={add.error} />}
      <button
        type="submit"
        className="action"
        disabled={add.isPending || !firstPlayerId || !secondPlayerId}
      >
        {add.isPending ? "Starting…" : "Start game"}
      </button>
    </form>
  );
}

function EndCompetition({
  competition,
  playerId,
}: {
  competition: Competition;
  playerId: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const refresh = (saved: Competition | CompetitionGame) =>
    applyCompetitionWrite(client, competition.id, playerId, saved);
  const unfinished = competition.games.filter(
    (game) => game.status === "in_progress",
  ).length;
  const end = useMutation({
    mutationFn: () => endCompetition(competition.id),
    onSuccess: async (saved) => {
      dialog.current?.close();
      await refresh(saved);
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
    },
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });

  return (
    <>
      <button
        type="button"
        className="action w-fit"
        onClick={() => dialog.current?.showModal()}
      >
        End competition
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="end-competition-title"
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/50"
        onCancel={(event) => {
          if (end.isPending) event.preventDefault();
        }}
      >
        <div className="space-y-4">
          <h2 id="end-competition-title" className="text-lg font-semibold">
            End this competition?
          </h2>
          <p>
            {unfinished === 0
              ? "Players won’t be able to add more games."
              : unfinished === 1
                ? "The unfinished game will be marked Abandoned. Its score will be saved."
                : `All ${unfinished} unfinished games will be marked Abandoned. Their scores will be saved.`}
          </p>
          {end.error && <RequestError error={end.error} />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 rounded-md border px-4 hover:bg-secondary disabled:opacity-50"
              onClick={() => dialog.current?.close()}
              disabled={end.isPending}
            >
              Keep open
            </button>
            <button
              type="button"
              className="action"
              onClick={() => {
                if (!end.isPending) end.mutate();
              }}
              disabled={end.isPending}
            >
              {end.isPending ? "Ending…" : "End competition"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function CompetitionRoster({ competition }: { competition: Competition }) {
  const wins = new Map<string, number>();
  for (const game of competition.games) {
    if (game.status === "finished") {
      wins.set(game.winnerId, (wins.get(game.winnerId) ?? 0) + 1);
    }
  }
  return (
    <section aria-label="Roster" className="panel space-y-2">
      <h2 className="text-lg font-semibold">Roster</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {competition.roster.map((player) => {
          const count = wins.get(player.id) ?? 0;
          return (
            <li className="flex min-w-0 items-center gap-2" key={player.id}>
              <Avatar player={player} />
              <div className="min-w-0 wrap-anywhere">
                <p>
                  {player.displayName}
                  {player.id === competition.organizer?.id && (
                    <span className="text-sm text-muted-foreground">
                      {" "}
                      · Organizer
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {count} {count === 1 ? "win" : "wins"}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function newestGameFirst(left: CompetitionGame, right: CompetitionGame) {
  return (
    right.createdAt.localeCompare(left.createdAt) ||
    right.id.localeCompare(left.id)
  );
}

export function CompetitionDetail({ playerId }: { playerId: string }) {
  return (
    <CompetitionView
      viewerId={playerId}
      backTo="/competitions"
      backLabel="Back to competitions"
      compactBack
    >
      {(competition) => (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 wrap-anywhere text-2xl font-semibold">
              {competition.name}
            </h1>
            <StatusBadge status={competition.status} />
          </div>
          {competition.status === "open" &&
            playerId === competition.organizer?.id && (
              <EndCompetition
                key={`end:${competition.id}`}
                competition={competition}
                playerId={playerId}
              />
            )}
          {competition.status === "open" &&
            competition.roster.some(({ id }) => id === playerId) && (
              <AddGameForm
                key={`add-game:${competition.id}`}
                competition={competition}
                playerId={playerId}
              />
            )}
          <CompetitionRoster competition={competition} />
          <section aria-label="Games" className="space-y-3">
            <h2 className="text-lg font-semibold">Games</h2>
            {competition.games.length === 0 ? (
              <p className="text-muted-foreground">No games yet.</p>
            ) : (
              <ul className="grid gap-2">
                {[...competition.games].sort(newestGameFirst).map((game) => (
                  <li key={game.id}>
                    <Link
                      to={competitionGameHref(competition.id, game.id)}
                      className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 hover:border-primary focus-visible:outline-2"
                    >
                      <span>
                        <span className="block wrap-anywhere font-semibold">
                          {game.players.map(({ id }) => {
                            const player = competition.roster.find(
                              (member) => member.id === id,
                            );
                            const name = displayName(competition, id);
                            return (
                              <span
                                key={id}
                                className="flex items-center gap-2 py-1"
                              >
                                <Avatar
                                  player={player ?? { displayName: name }}
                                />{" "}
                                {name}
                              </span>
                            );
                          })}
                        </span>
                        <span className="block wrap-anywhere text-sm text-muted-foreground">
                          <StatusBadge status={game.status} />{" "}
                          <span className="ml-1">To {game.target}</span>
                          {game.status === "finished" && (
                            <span className="block">
                              {gameResult(competition, game)}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">
                        {game.players.map(({ score }) => score).join("–")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </CompetitionView>
  );
}
