import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  addCompetitionGuest,
  applyCompetitionWrite,
  type Competition,
  type CompetitionGame,
  competitionGameHref,
  competitionsQuery,
  createCompetitionGame,
  displayName,
  endCompetition,
  gameResult,
  isCompetitor,
  joinAsOperator,
  leaveOperator,
  rosterRole,
  type ScoringMode,
  scheduleCompetitionRefresh,
  watchReadinessQuery,
} from "@/entities/competition";
import { Avatar } from "@/entities/player";
import { Icon } from "@/shared/ui/icon";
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
  const viewerMember = competition.roster.find(({ id }) => id === playerId);
  const viewerIsOperator = rosterRole(viewerMember) === "operator";
  const competitors = competition.roster.filter(isCompetitor);
  const [selectedFirstId, setFirstPlayer] = useState("");
  const [selectedSecondId, setSecondPlayer] = useState("");

  const fixedPair = competitors.length === 2;
  const firstPlayer = fixedPair
    ? viewerIsOperator
      ? competitors[0]
      : (competitors.find(({ id }) => id === playerId) ?? competitors[0])
    : viewerIsOperator
      ? competitors.find(({ id }) => id === selectedFirstId)
      : competitors.find(({ id }) => id === playerId);
  const secondPlayer = fixedPair
    ? competitors.find(({ id }) => id !== firstPlayer?.id)
    : competitors.find(({ id }) => id === selectedSecondId);

  const firstPlayerId = firstPlayer?.id ?? "";
  const secondPlayerId = secondPlayer?.id ?? "";
  const viewerInPair =
    firstPlayerId === playerId || secondPlayerId === playerId;
  const involvesGuest =
    rosterRole(firstPlayer) === "guest" || rosterRole(secondPlayer) === "guest";
  const twoWatchAllowed = viewerInPair && !involvesGuest;
  const viewerPlayingLive = competition.games.some(
    (game) =>
      game.status === "in_progress" &&
      game.players.some(({ id }) => id === playerId),
  );
  const preferCourtside =
    viewerIsOperator && !viewerInPair && viewerPlayingLive;

  const [pickedMode, setMode] = useState<ScoringMode>();
  const readiness = useQuery(
    watchReadinessQuery(
      competition.id,
      firstPlayerId,
      secondPlayerId,
      twoWatchAllowed,
    ),
  );
  const effectivePicked =
    pickedMode === "two-watch" && !twoWatchAllowed ? undefined : pickedMode;
  const scoringMode: ScoringMode =
    effectivePicked ??
    (twoWatchAllowed && readiness.data?.bothReady && !readiness.isError
      ? "two-watch"
      : preferCourtside
        ? "courtside"
        : "single");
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

  function optionLabel(member: (typeof competitors)[number]) {
    if (member.role === "guest") return `${member.displayName} (Guest)`;
    if (member.role === "operator") return `${member.displayName} (Operator)`;
    return member.displayName;
  }

  return (
    <form className="panel space-y-3" onSubmit={submit}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Start a game</h2>
        {viewerIsOperator && (
          <span className="rounded-full border border-primary/40 bg-secondary px-3 py-1 text-xs font-semibold text-primary">
            Operating · You keep score
          </span>
        )}
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-3" disabled={add.isPending}>
        {fixedPair && firstPlayer && secondPlayer ? (
          <div className="field sm:col-span-2">
            Players
            <p className="flex min-h-11 flex-wrap items-center gap-2 wrap-anywhere text-base font-normal">
              <span>{optionLabel(firstPlayer)}</span>
              <span className="text-muted-foreground">vs</span>
              <span>{optionLabel(secondPlayer)}</span>
            </p>
          </div>
        ) : viewerIsOperator ? (
          <>
            <label className="field">
              Player A
              <select
                required
                value={firstPlayerId}
                onChange={(event) => setFirstPlayer(event.target.value)}
              >
                <option value="">Choose Player A</option>
                {competitors
                  .filter(({ id }) => id !== secondPlayerId)
                  .map((player) => (
                    <option key={player.id} value={player.id}>
                      {optionLabel(player)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Player B
              <select
                required
                value={secondPlayerId}
                onChange={(event) => setSecondPlayer(event.target.value)}
              >
                <option value="">Choose Player B</option>
                {competitors
                  .filter(({ id }) => id !== firstPlayerId)
                  .map((player) => (
                    <option key={player.id} value={player.id}>
                      {optionLabel(player)}
                    </option>
                  ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="field">
              You
              <p className="flex min-h-11 items-center gap-2 wrap-anywhere text-base font-normal">
                {firstPlayer && <Avatar player={firstPlayer} />}
                {firstPlayer?.displayName ??
                  "Your profile is not on this roster"}
              </p>
            </div>
            <label className="field">
              Opponent
              <select
                required
                value={secondPlayerId}
                onChange={(event) => setSecondPlayer(event.target.value)}
              >
                <option value="">Choose a player</option>
                {competitors
                  .filter(({ id }) => id !== playerId)
                  .map((player) => (
                    <option key={player.id} value={player.id}>
                      {optionLabel(player)}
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
          onChange={(event) => {
            const value = event.target.value;
            setMode(
              value === "two-watch" || value === "courtside" ? value : "single",
            );
          }}
        >
          <option value="single">One scorer</option>
          {twoWatchAllowed && (
            <option value="two-watch">
              Each player scores their own points
            </option>
          )}
          <option value="courtside">
            Courtside device (stays off your watch)
          </option>
        </select>
        {scoringMode === "courtside" && (
          <span className="font-normal text-muted-foreground">
            Opens a full-screen split scoreboard on this device so someone else
            can score while your watch stays dedicated to your own match.
          </span>
        )}
        {!twoWatchAllowed && scoringMode !== "courtside" && (
          <span className="font-normal text-muted-foreground">
            {involvesGuest
              ? "Two-watch scoring is unavailable for guest players."
              : "Two-watch scoring is unavailable when operating for other players."}
          </span>
        )}
      </label>
      {add.error && <RequestError error={add.error} />}
      <button
        type="submit"
        className="action"
        disabled={
          add.isPending ||
          !firstPlayerId ||
          !secondPlayerId ||
          firstPlayerId === secondPlayerId
        }
      >
        {add.isPending
          ? "Starting…"
          : scoringMode === "courtside"
            ? "Start courtside game"
            : "Start game"}
      </button>
    </form>
  );
}

function JoinOperatorBanner({
  competition,
  playerId,
}: {
  competition: Competition;
  playerId: string;
}) {
  const client = useQueryClient();
  const join = useMutation({
    mutationFn: () => joinAsOperator(competition.id),
    onSuccess: (saved) => {
      applyCompetitionWrite(client, competition.id, playerId, saved);
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
    },
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });
  return (
    <section className="panel flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <p className="font-semibold">Watching courtside?</p>
        <p className="text-sm text-muted-foreground">
          Join the roster as an operator to start and score matches for players.
        </p>
        {join.error && <RequestError error={join.error} />}
      </div>
      <button
        type="button"
        className="action"
        disabled={join.isPending}
        onClick={() => join.mutate()}
      >
        {join.isPending ? "Joining…" : "Join as operator"}
      </button>
    </section>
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
        className="min-h-11 rounded-md px-2 text-sm font-medium text-destructive hover:bg-[var(--uchiva-abandoned)] w-fit"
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
              className="action bg-destructive"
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

function CompetitionRoster({
  competition,
  playerId,
}: {
  competition: Competition;
  playerId: string;
}) {
  const client = useQueryClient();
  const [guestName, setGuestName] = useState("");
  const wins = new Map<string, number>();
  for (const game of competition.games) {
    if (game.status === "finished") {
      wins.set(game.winnerId, (wins.get(game.winnerId) ?? 0) + 1);
    }
  }
  const competitors = competition.roster.filter(isCompetitor);
  const viewerMember = competition.roster.find(({ id }) => id === playerId);
  const viewerRole = viewerMember ? rosterRole(viewerMember) : null;
  const isOrganizer = playerId === competition.organizer?.id;
  const hasLiveOperatedForOthers = competition.games.some(
    (game) =>
      game.status === "in_progress" &&
      game.creatorId === playerId &&
      !game.players.some(({ id }) => id === playerId),
  );

  const addGuest = useMutation({
    mutationFn: (name: string) => addCompetitionGuest(competition.id, name),
    onSuccess: (saved) => {
      setGuestName("");
      applyCompetitionWrite(client, competition.id, playerId, saved);
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
    },
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });

  const promoteOperator = useMutation({
    mutationFn: () => joinAsOperator(competition.id),
    onSuccess: (saved) => {
      applyCompetitionWrite(client, competition.id, playerId, saved);
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
    },
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });

  const leave = useMutation({
    mutationFn: () => leaveOperator(competition.id),
    onSuccess: (saved) => {
      applyCompetitionWrite(client, competition.id, playerId, saved);
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
    },
    onError: () => scheduleCompetitionRefresh(client, competition.id, playerId),
  });

  function submitGuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = guestName.trim();
    if (trimmed && !addGuest.isPending) {
      addGuest.mutate(trimmed);
    }
  }

  return (
    <section aria-label="Roster" className="panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Roster</h2>
        <div className="flex flex-wrap items-center gap-2">
          {competition.status === "open" && viewerRole === "player" && (
            <button
              type="button"
              className="min-h-10 rounded-md border px-3 text-sm font-medium hover:bg-secondary disabled:opacity-50"
              disabled={promoteOperator.isPending}
              onClick={() => promoteOperator.mutate()}
            >
              {promoteOperator.isPending ? "Enabling…" : "Enable operator"}
            </button>
          )}
          {competition.status === "open" && isOrganizer && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={submitGuest}
            >
              <input
                type="text"
                aria-label="Add guest display name"
                placeholder="Guest name"
                value={guestName}
                disabled={addGuest.isPending}
                onChange={(event) => setGuestName(event.target.value)}
                className="min-h-10 rounded-md border px-3 py-1 text-sm"
              />
              <button
                type="submit"
                className="min-h-10 rounded-md border px-3 text-sm font-medium hover:bg-secondary disabled:opacity-50"
                disabled={addGuest.isPending || !guestName.trim()}
              >
                {addGuest.isPending ? "Adding…" : "+ Add guest"}
              </button>
            </form>
          )}
        </div>
      </div>
      {addGuest.error && <RequestError error={addGuest.error} />}
      {promoteOperator.error && <RequestError error={promoteOperator.error} />}
      {leave.error && <RequestError error={leave.error} />}
      <ul className="grid gap-3 sm:grid-cols-2">
        {competitors.map((player) => {
          const count = wins.get(player.id) ?? 0;
          const guest = player.role === "guest";
          const operator = player.role === "operator";
          return (
            <li
              className="flex min-w-0 items-center justify-between gap-2"
              key={player.id}
            >
              <div className="flex min-w-0 items-center gap-2">
                <Avatar player={player} guest={guest} />
                <div className="min-w-0 wrap-anywhere">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span>{player.displayName}</span>
                    {operator && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-primary">
                        Operator
                      </span>
                    )}
                    {guest && (
                      <span className="rounded-full border border-dashed px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        Guest
                      </span>
                    )}
                    {player.id === competition.organizer?.id && (
                      <span className="text-sm text-muted-foreground">
                        · Organizer
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {count} {count === 1 ? "win" : "wins"}
                  </p>
                </div>
              </div>
              {competition.status === "open" &&
                operator &&
                player.id === playerId && (
                  <button
                    type="button"
                    className="min-h-9 shrink-0 rounded-md border px-2.5 text-xs font-medium hover:bg-secondary disabled:opacity-50"
                    disabled={leave.isPending || hasLiveOperatedForOthers}
                    title={
                      hasLiveOperatedForOthers
                        ? "Finish or hand off the match you are operating first"
                        : undefined
                    }
                    onClick={() => leave.mutate()}
                  >
                    {leave.isPending ? "Leaving…" : "Leave operator"}
                  </button>
                )}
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
      {(competition) => {
        const games = [...competition.games].sort(newestGameFirst);
        const live = games.filter((game) => game.status === "in_progress");
        const history = games.filter((game) => game.status !== "in_progress");
        const onRoster = competition.roster.some(({ id }) => id === playerId);
        return (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 wrap-anywhere text-2xl font-semibold">
                {competition.name}
              </h1>
              <StatusBadge status={competition.status} />
            </div>
            {competition.status === "open" && !onRoster && (
              <JoinOperatorBanner
                competition={competition}
                playerId={playerId}
              />
            )}
            {live.length > 0 && (
              <GameListSection
                title="Live games"
                games={live}
                competition={competition}
              />
            )}
            {competition.status === "open" && onRoster && (
              <AddGameForm
                key={`add-game:${competition.id}`}
                competition={competition}
                playerId={playerId}
              />
            )}
            <CompetitionRoster competition={competition} playerId={playerId} />
            <GameListSection
              title="Game history"
              games={history}
              competition={competition}
              empty={
                games.length === 0
                  ? "No games yet."
                  : "No finished or abandoned games yet."
              }
            />
            {competition.status === "open" &&
              playerId === competition.organizer?.id && (
                <EndCompetition
                  key={`end:${competition.id}`}
                  competition={competition}
                  playerId={playerId}
                />
              )}
          </>
        );
      }}
    </CompetitionView>
  );
}

function GameListSection({
  title,
  games,
  competition,
  empty,
}: {
  title: string;
  games: CompetitionGame[];
  competition: Competition;
  empty?: string;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {games.length === 0 ? (
        <p className="text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-2">
          {games.map((game) => {
            const operatorScoring = !game.players.some(
              ({ id }) => id === game.creatorId,
            );
            return (
              <li key={game.id}>
                <Link
                  to={competitionGameHref(competition.id, game.id)}
                  className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 hover:border-primary focus-visible:outline-2"
                >
                  <span className="min-w-0">
                    <span className="block wrap-anywhere font-semibold">
                      {game.players.map(({ id }) => {
                        const player = competition.roster.find(
                          (member) => member.id === id,
                        );
                        const name = displayName(competition, id);
                        const guest = player?.role === "guest";
                        return (
                          <span
                            key={id}
                            className="flex min-w-0 items-center gap-2 py-1"
                          >
                            <Avatar
                              player={player ?? { displayName: name }}
                              guest={guest}
                            />
                            <span>{name}</span>
                            {guest && (
                              <span className="rounded-full border border-dashed px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                                Guest
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <StatusBadge status={game.status} />
                      <span>To {game.target}</span>
                      {game.scoringMode === "courtside" && (
                        <span>· Courtside</span>
                      )}
                      {operatorScoring && (
                        <span>
                          · Op: {displayName(competition, game.creatorId)}
                        </span>
                      )}
                      {game.status === "finished" && (
                        <span>{gameResult(competition, game)}</span>
                      )}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 text-xl font-bold tabular-nums">
                    {game.players.map(({ score }) => score).join("–")}
                    <Icon
                      name="chevron"
                      className="size-4 text-muted-foreground"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
