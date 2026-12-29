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
  rosterSuggestionsQuery,
} from "@/entities/competition";
import {
  friendshipsQuery,
  type Player,
  PlayerSearch,
  usePlayerSearch,
} from "@/entities/player";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { StatusBadge } from "@/shared/ui/status-badge";

type RegisteredRole = "player" | "operator";

function CreateCompetitionForm({ organizer }: { organizer: Player }) {
  const organizerId = organizer.id;
  const search = usePlayerSearch(organizerId);
  const frequent = useQuery(rosterSuggestionsQuery(organizerId));
  const friendships = useQuery(friendshipsQuery(organizerId));
  const [name, setName] = useState("");
  const [firstServeStrategy, setFirstServeStrategy] =
    useState<FirstServeStrategy>("alternate");
  const [organizerRole, setOrganizerRole] = useState<RegisteredRole>("player");
  const [choices, setChoices] = useState(
    new Map<string, { player: Player; role: RegisteredRole | null }>(),
  );
  const [guestDraft, setGuestDraft] = useState("");
  const [guests, setGuests] = useState<string[]>([]);
  const [guestError, setGuestError] = useState<string>();
  const client = useQueryClient();
  const navigate = useNavigate();
  const friends = (friendships.data?.relationships ?? [])
    .filter(({ status }) => status === "friends")
    .map(({ playerId, displayName }) => ({ id: playerId, displayName }))
    .sort(
      (a, b) =>
        a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id),
    );
  const friendIds = new Set(friends.map(({ id }) => id));
  const opponents = (frequent.data?.players ?? []).filter(
    ({ id }) => !friendIds.has(id),
  );
  const suggestionIds = new Set([
    ...friendIds,
    ...opponents.map(({ id }) => id),
  ]);
  const results = search.players.filter(({ id }) => !suggestionIds.has(id));
  const resultsIds = new Set(results.map(({ id }) => id));
  const selected = [...choices.values()]
    .filter(
      ({ player, role }) =>
        role && !suggestionIds.has(player.id) && !resultsIds.has(player.id),
    )
    .map(({ player }) => player);
  const roster = new Map([
    ...[...choices.values()].map(({ player }) => [player.id, player] as const),
    ...[...friends, ...opponents, ...results, organizer].map(
      (player) => [player.id, player] as const,
    ),
  ]);
  const selectedRole = (id: string): RegisteredRole | null => {
    if (id === organizerId) return organizerRole;
    const choice = choices.get(id);
    return choice ? choice.role : friendIds.has(id) ? "player" : null;
  };
  const members = [...roster.values()];
  const selectedPlayerIds = members
    .filter(({ id }) => selectedRole(id) === "player")
    .map(({ id }) => id);
  const selectedOperatorIds = members
    .filter(({ id }) => selectedRole(id) === "operator")
    .map(({ id }) => id);
  const competitorNames = [
    ...members
      .filter(({ id }) => selectedRole(id) !== null)
      .map(({ displayName }) => displayName),
    ...guests,
  ];
  const [first, second] = competitorNames;
  const matchup =
    first &&
    second &&
    (competitorNames.length === 2
      ? `${first} vs ${second}`
      : `${first}, ${second} +${competitorNames.length - 2}`);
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

  function addDraftGuest() {
    const trimmed = guestDraft.trim();
    if (!trimmed) {
      setGuestError("Enter a guest display name.");
      return;
    }
    if (trimmed.length > 160) {
      setGuestError("Enter a guest display name of up to 160 characters.");
      return;
    }
    if (
      guests.some(
        (existing) => existing.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setGuestError("A guest with this name is already added.");
      return;
    }
    setGuests((current) => [...current, trimmed]);
    setGuestDraft("");
    setGuestError(undefined);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (
      trimmedName &&
      competitorNames.length >= 2 &&
      !create.isPending &&
      !friendships.isPending
    ) {
      create.mutate({
        name: trimmedName,
        playerIds: selectedPlayerIds,
        operatorIds: selectedOperatorIds,
        guests: guests.map((guestName) => ({ name: guestName })),
        firstServeStrategy,
      });
    }
  }

  return (
    <form className="panel grid gap-3" onSubmit={submit}>
      <h2 className="text-lg font-semibold">Create a competition</h2>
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
      <fieldset className="space-y-1" disabled={create.isPending}>
        <legend className="text-sm font-medium">Your role</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              {
                value: "player",
                label: "Player",
                hint: "Play and keep score",
              },
              {
                value: "operator",
                label: "Operator",
                hint: "Play and score for others",
              },
            ] as const
          ).map((option) => (
            <label
              key={option.value}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                organizerRole === option.value
                  ? "border-primary bg-secondary font-medium"
                  : ""
              }`}
            >
              <input
                type="radio"
                name="organizerRole"
                value={option.value}
                checked={organizerRole === option.value}
                onChange={() => setOrganizerRole(option.value)}
              />
              <span>
                <span className="block">{option.label}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {option.hint}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        First serve
        <select
          value={firstServeStrategy}
          disabled={create.isPending}
          onChange={(event) => {
            const strategy = Object.keys(firstServeOptions).find(
              (key) => key === event.target.value,
            );
            if (strategy) setFirstServeStrategy(strategy as FirstServeStrategy);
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
      <fieldset disabled={create.isPending}>
        <legend className="mb-1 text-sm font-medium">Registered members</legend>
        {friendships.isPending && (
          <Loading>Loading friend suggestions…</Loading>
        )}
        {friendships.isError && (
          <p className="mb-2 text-sm text-muted-foreground">
            Friend suggestions are unavailable.
          </p>
        )}
        {frequent.isError && (
          <p className="mb-2 text-sm text-muted-foreground">
            Frequent opponents are unavailable.
          </p>
        )}
        <PlayerSearch search={search} />
        {search.players.length > 0 && results.length === 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            Matching players are in your suggestions.
          </p>
        )}
        {[
          { label: "Suggested friends", players: friends },
          { label: "Frequent opponents", players: opponents },
          { label: "Selected players", players: selected },
          { label: "Search results", players: results },
        ].map(
          (group) =>
            group.players.length > 0 && (
              <fieldset
                key={group.label}
                className="mt-2 grid gap-2 sm:grid-cols-2"
              >
                <legend className="mb-1 text-sm font-medium">
                  {group.label}
                </legend>
                {group.players.map((player) => {
                  const role = selectedRole(player.id);
                  return (
                    <div
                      key={player.id}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3 py-2"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 wrap-anywhere">
                        <input
                          type="checkbox"
                          checked={role !== null}
                          onChange={(event) => {
                            const nextRole = event.target.checked
                              ? "player"
                              : null;
                            setChoices((current) =>
                              new Map(current).set(player.id, {
                                player,
                                role: nextRole,
                              }),
                            );
                          }}
                        />
                        <span className="min-w-0 wrap-anywhere">
                          {player.displayName}
                        </span>
                      </label>
                      {role !== null && (
                        <select
                          aria-label={`Role for ${player.displayName}`}
                          className="rounded border bg-background px-2 py-1 text-xs"
                          value={role}
                          onChange={(event) => {
                            const next: RegisteredRole =
                              event.target.value === "operator"
                                ? "operator"
                                : "player";
                            setChoices((current) =>
                              new Map(current).set(player.id, {
                                player,
                                role: next,
                              }),
                            );
                          }}
                        >
                          <option value="player">Player</option>
                          <option value="operator">Operator</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </fieldset>
            ),
        )}
      </fieldset>
      <fieldset className="space-y-2" disabled={create.isPending}>
        <legend className="text-sm font-medium">
          Guests (no Uchiva account needed)
        </legend>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label="Guest display name"
            placeholder="Guest display name"
            value={guestDraft}
            onChange={(event) => {
              setGuestDraft(event.target.value);
              if (guestError) setGuestError(undefined);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addDraftGuest();
              }
            }}
            className="min-h-11 flex-1 rounded-md border px-3 py-2"
          />
          <button
            type="button"
            className="min-h-11 rounded-md border px-3 text-sm font-medium hover:bg-secondary"
            onClick={addDraftGuest}
          >
            + Add guest
          </button>
        </div>
        {guestError && (
          <p className="text-sm text-destructive" role="alert">
            {guestError}
          </p>
        )}
        {guests.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {guests.map((guestName) => (
              <li
                key={guestName}
                className="inline-flex items-center gap-2 rounded-full border border-dashed px-3 py-1 text-sm"
              >
                <span>{guestName}</span>
                <span className="text-xs text-muted-foreground">Guest</span>
                <button
                  type="button"
                  aria-label={`Remove guest ${guestName}`}
                  className="rounded-full px-1 text-muted-foreground hover:text-foreground"
                  onClick={() =>
                    setGuests((current) =>
                      current.filter((item) => item !== guestName),
                    )
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        {competitorNames.length}{" "}
        {competitorNames.length === 1 ? "competitor" : "competitors"} (
        {selectedPlayerIds.length}{" "}
        {selectedPlayerIds.length === 1 ? "player" : "players"},{" "}
        {selectedOperatorIds.length}{" "}
        {selectedOperatorIds.length === 1 ? "operator" : "operators"},{" "}
        {guests.length} {guests.length === 1 ? "guest" : "guests"})
      </p>
      {create.error && <RequestError error={create.error} />}
      <button
        type="submit"
        className="action sm:justify-self-start"
        disabled={
          !name.trim() ||
          competitorNames.length < 2 ||
          create.isPending ||
          friendships.isPending
        }
      >
        {create.isPending ? "Creating…" : "Create competition"}
      </button>
    </form>
  );
}

export function CompetitionsPage({ organizer }: { organizer: Player }) {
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
        <CreateCompetitionForm key={organizer.id} organizer={organizer} />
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
                      .map((player) =>
                        player.role === "guest"
                          ? `${player.displayName} (Guest)`
                          : player.role === "operator"
                            ? `${player.displayName} (Operator)`
                            : player.displayName,
                      )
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
