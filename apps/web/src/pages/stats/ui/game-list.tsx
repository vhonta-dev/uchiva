import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { competitionGameHref, ScoreProgression } from "@/entities/competition";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { olderGamesQuery } from "../api/stats.queries";
import type { GamePage, Pair, StatsGame } from "../model/stats";
import { elapsed } from "./format";
import { MetricTable } from "./metric-table";

function GameDetails({
  game,
  names,
  date,
  clock,
}: {
  game: StatsGame;
  names: Pair<string>;
  date: Intl.DateTimeFormat;
  clock: Intl.DateTimeFormat;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rounded-lg border bg-card px-3 sm:px-4"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer py-3 font-medium">
        <span className="ml-1 tabular-nums">
          {game.points.v}–{game.points.o}
        </span>
        <span className="ml-2 text-sm text-muted-foreground">
          {names[game.winner]} won · {date.format(new Date(game.createdAt))}
        </span>
      </summary>
      {open && (
        <div className="space-y-4 border-t py-4">
          <ScoreProgression
            firstName={names.v}
            secondName={names.o}
            scores={game.progression.map(({ vScore, oScore }) => ({
              first: vScore,
              second: oScore,
            }))}
            turningPoint={game.turningPoint}
          />
          <p className="text-sm">
            {game.turningPoint
              ? `${names[game.winner]} stayed ahead from rally ${game.turningPoint}.`
              : "No turning point recorded."}{" "}
            Lead changes {game.leadChanges} · Target {game.target}
            {game.deuce && " · Deuce"}
          </p>
          <MetricTable
            label="Game leads and runs"
            columns={["Metric", names.v, names.o]}
            rows={[
              {
                label: "Biggest lead",
                cells: [game.biggestLead.v, game.biggestLead.o],
              },
              {
                label: "Longest rally run",
                cells: [game.longestRun.v, game.longestRun.o],
              },
            ]}
          />
          <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4">
            {(
              [
                ["Winner’s biggest deficit", game.winnerDeficit],
                ["Duration", elapsed(game.durationMs)],
                ["Median interval", elapsed(game.medianIntervalMs)],
                ["Mean interval", elapsed(game.meanIntervalMs)],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
              Rally scores and times
            </summary>
            <MetricTable
              label="Rally scores and times"
              columns={["Rally", names.v, names.o, "Difference", "Time"]}
              rows={game.progression.map(
                ({ index, vScore, oScore, diff, at }) => ({
                  label: String(index),
                  cells: [
                    vScore,
                    oScore,
                    diff > 0 ? `+${diff}` : diff,
                    clock.format(new Date(at)),
                  ],
                }),
              )}
            />
          </details>
          <Link
            className="inline-flex min-h-11 items-center text-sm underline"
            to={competitionGameHref(game.competitionId, game.id)}
          >
            Open scoreboard
          </Link>
        </div>
      )}
    </details>
  );
}

export function GameList({
  viewerId,
  opponentId,
  firstPage,
  names,
  timeZone,
}: {
  viewerId: string;
  opponentId: string;
  firstPage: GamePage;
  names: Pair<string>;
  timeZone: string;
}) {
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors.at(-1);
  const query = useQuery(olderGamesQuery(viewerId, opponentId, before));
  const page = before ? query.data : firstPage;
  const next = page?.nextGameCursor;
  const date = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone,
  });
  const clock = new Intl.DateTimeFormat(undefined, {
    timeStyle: "medium",
    timeZone,
  });
  return (
    <section className="panel space-y-3" aria-labelledby="stats-games-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="stats-games-heading" className="text-lg font-semibold">
          Games
        </h2>
        {(before || next) && (
          <nav
            aria-label="Game pages"
            className="flex items-center gap-2 text-sm sm:gap-3"
          >
            <button
              type="button"
              className="min-h-11 rounded-lg border bg-card px-3 font-medium hover:bg-secondary focus-visible:outline-2 aria-disabled:opacity-50"
              aria-disabled={!before}
              onClick={() => {
                if (before) setCursors(cursors.slice(0, -1));
              }}
            >
              Previous
            </button>
            <span role="status" className="whitespace-nowrap tabular-nums">
              Page {cursors.length + 1}
            </span>
            <button
              type="button"
              className="min-h-11 rounded-lg border bg-card px-3 font-medium hover:bg-secondary focus-visible:outline-2 aria-disabled:opacity-50"
              aria-disabled={!next}
              onClick={() => {
                if (next) setCursors([...cursors, next]);
              }}
            >
              Next
            </button>
          </nav>
        )}
      </div>
      {before && query.isPending && <Loading>Loading games…</Loading>}
      {before && query.isError && (
        <RequestError error={query.error} retry={() => void query.refetch()} />
      )}
      {page?.games.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No finished games on this page.
        </p>
      )}
      <div className="space-y-2">
        {page?.games.map((game) => (
          <GameDetails
            key={game.id}
            game={game}
            names={names}
            date={date}
            clock={clock}
          />
        ))}
      </div>
    </section>
  );
}
