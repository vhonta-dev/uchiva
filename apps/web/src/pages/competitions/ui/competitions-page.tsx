import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  competitionHref,
  competitionQuery,
  competitionsQuery,
  createCompetition,
  type FirstServeStrategy,
  firstServeOptions,
} from "@/entities/competition";
import { friendshipsQuery, playersQuery } from "@/entities/player";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { StatusBadge } from "@/shared/ui/status-badge";

function CreateCompetitionForm({ organizerId }: { organizerId: string }) {
  const players = useQuery(playersQuery);
  const friendships = useQuery(friendshipsQuery(organizerId));
  const [name, setName] = useState("");
  const [firstServeStrategy, setFirstServeStrategy] =
    useState<FirstServeStrategy>("alternate");
  const [choices, setChoices] = useState(new Map<string, boolean>());
  const client = useQueryClient();
  const navigate = useNavigate();
  const roster = players.data?.players ?? [];
  const friendIds = new Set(
    friendships.data?.relationships
      .filter(({ status }) => status === "friends")
      .map(({ playerId }) => playerId),
  );
  const isSelected = (id: string) => choices.get(id) ?? friendIds.has(id);
  const selectedPlayers = roster.filter(
    ({ id }) => id === organizerId || isSelected(id),
  );
  const participants = roster.filter(({ id }) => id !== organizerId);
  const suggested = participants.filter(({ id }) => friendIds.has(id));
  const others = participants.filter(({ id }) => !friendIds.has(id));
  const selectedIds = selectedPlayers.map((player) => player.id);
  const [first, second] = selectedPlayers;
  const matchup =
    first &&
    second &&
    (selectedPlayers.length === 2
      ? `${first.displayName} vs ${second.displayName}`
      : `${first.displayName}, ${second.displayName} +${selectedPlayers.length - 2}`);
  const suggestion =
    matchup &&
    `${matchup} · ${new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
    }).format(new Date())}`;
  const create = useMutation({
    mutationFn: createCompetition,
    onSuccess: (competition) => {
      client.setQueryData(
        competitionQuery(competition.id, organizerId).queryKey,
        competition,
      );
      void client.invalidateQueries({ queryKey: competitionsQuery.queryKey });
      navigate(competitionHref(competition.id));
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (
      trimmedName &&
      selectedIds.length >= 2 &&
      !create.isPending &&
      !friendships.isPending
    ) {
      create.mutate({
        name: trimmedName,
        playerIds: selectedIds,
        firstServeStrategy,
      });
    }
  }

  return (
    <form className="panel grid gap-3" onSubmit={submit}>
      <h2 className="text-lg font-semibold">Create a competition</h2>
      {players.isPending ? (
        <Loading>Loading players…</Loading>
      ) : players.isError ? (
        <RequestError
          error={players.error}
          retry={() => void players.refetch()}
        />
      ) : roster.length < 2 ? (
        <p className="text-muted-foreground">
          At least two players must register to create a competition.
        </p>
      ) : (
        <>
          <label className="field">
            Competition name
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={create.isPending}
              required
            />
          </label>
          {suggestion && (
            <button
              type="button"
              className="min-h-11 max-w-full justify-self-start rounded-md border bg-secondary px-3 py-2 text-left text-sm font-medium wrap-anywhere hover:border-primary focus-visible:outline-2"
              disabled={create.isPending}
              onClick={() => setName(suggestion)}
            >
              {suggestion}
            </button>
          )}
          <label className="field">
            First serve
            <select
              value={firstServeStrategy}
              disabled={create.isPending}
              onChange={(event) => {
                const strategy = Object.keys(firstServeOptions).find(
                  (key) => key === event.target.value,
                );
                if (strategy)
                  setFirstServeStrategy(strategy as FirstServeStrategy);
              }}
            >
              {Object.entries(firstServeOptions).map(([strategy, option]) => (
                <option key={strategy} value={strategy}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="font-normal text-muted-foreground">
              {firstServeOptions[firstServeStrategy].description}
            </span>
          </label>
          <fieldset disabled={create.isPending || friendships.isPending}>
            <legend className="mb-1 text-sm font-medium">
              Choose other players
            </legend>
            {friendships.isPending && (
              <Loading>Loading roster suggestions…</Loading>
            )}
            {friendships.isError && (
              <p className="mb-2 text-sm text-muted-foreground">
                Friend suggestions are unavailable. Choose players below.
              </p>
            )}
            {[
              { label: "Suggested friends", players: suggested },
              { label: "Other players", players: others },
            ].map(
              (group) =>
                group.players.length > 0 && (
                  <fieldset
                    key={group.label}
                    className="mt-2 grid gap-1 sm:grid-cols-2"
                  >
                    {suggested.length > 0 && (
                      <legend className="mb-1 text-sm font-medium">
                        {group.label}
                      </legend>
                    )}
                    {group.players.map((player) => (
                      <label
                        key={player.id}
                        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 wrap-anywhere"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected(player.id)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setChoices((current) =>
                              new Map(current).set(player.id, checked),
                            );
                          }}
                        />
                        {player.displayName}
                      </label>
                    ))}
                  </fieldset>
                ),
            )}
          </fieldset>
          {create.error && <RequestError error={create.error} />}
          <button
            type="submit"
            className="action sm:justify-self-start"
            disabled={
              !name.trim() ||
              selectedIds.length < 2 ||
              create.isPending ||
              friendships.isPending
            }
          >
            {create.isPending ? "Creating…" : "Create competition"}
          </button>
        </>
      )}
    </form>
  );
}

export function CompetitionsPage({ organizerId }: { organizerId: string }) {
  const competitions = useQuery(competitionsQuery);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Competitions</h1>
      <details
        className="space-y-3"
        open={competitions.data?.competitions.length === 0 || undefined}
      >
        <summary className="action cursor-pointer w-fit list-none">
          New competition
        </summary>
        <CreateCompetitionForm key={organizerId} organizerId={organizerId} />
      </details>
      {competitions.isPending ? (
        <Loading>Loading competitions…</Loading>
      ) : competitions.isError ? (
        <RequestError
          error={competitions.error}
          retry={() => void competitions.refetch()}
        />
      ) : competitions.data.competitions.length === 0 ? (
        <p className="text-muted-foreground">
          Create a competition to invite players and start scoring games.
        </p>
      ) : (
        <ul className="grid gap-3">
          {[...competitions.data.competitions]
            .sort(
              (a, b) =>
                Number(b.status === "open") - Number(a.status === "open"),
            )
            .map((competition) => (
              <li key={competition.id}>
                <Link
                  to={competitionHref(competition.id)}
                  className="panel block space-y-2 hover:border-primary focus-visible:outline-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 wrap-anywhere font-semibold">
                      {competition.name}
                    </span>
                    <StatusBadge status={competition.status} />
                  </div>
                  <p className="wrap-anywhere text-sm text-muted-foreground">
                    {competition.roster
                      .map((player) => player.displayName)
                      .join(", ")}
                  </p>
                  <time
                    dateTime={competition.createdAt}
                    className="block text-sm text-muted-foreground"
                  >
                    {new Date(competition.createdAt).toLocaleString("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                </Link>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
