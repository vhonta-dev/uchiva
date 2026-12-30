import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import { Link } from "react-router";
import { competitionGameHref, ScoreProgression } from "@/entities/competition";
import { formatElapsedMs } from "@/shared/i18n";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { olderGamesQuery } from "../api/stats.queries";
import type { GamePage, Pair, StatsGame } from "../model/stats";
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
  const intl = useIntl();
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
          {intl.formatMessage(
            { id: "stats.gameSummary" },
            {
              winner: names[game.winner],
              date: date.format(new Date(game.createdAt)),
            },
          )}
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
            {game.progression.length === 0 &&
              `${intl.formatMessage({ id: "stats.noRallyHistory" })} `}
            {intl.formatMessage(
              { id: "stats.leadChangesAndTarget" },
              { leadChanges: game.leadChanges, target: game.target },
            )}
            {game.deuce &&
              ` ${intl.formatMessage({ id: "stats.deuceSuffix" })}`}
          </p>
          <MetricTable
            label={intl.formatMessage({ id: "stats.gameLeadsAndRuns" })}
            columns={[
              intl.formatMessage({ id: "stats.metric" }),
              names.v,
              names.o,
            ]}
            rows={[
              {
                label: intl.formatMessage({ id: "stats.biggestLead" }),
                cells: [game.biggestLead.v, game.biggestLead.o],
              },
              {
                label: intl.formatMessage({ id: "stats.longestRallyRun" }),
                cells: [game.longestRun.v, game.longestRun.o],
              },
            ]}
          />
          <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4">
            {(
              [
                [
                  intl.formatMessage({ id: "stats.winnerBiggestDeficit" }),
                  game.winnerDeficit,
                ],
                [
                  intl.formatMessage({ id: "stats.duration" }),
                  formatElapsedMs(intl, game.durationMs),
                ],
                [
                  intl.formatMessage({ id: "stats.medianInterval" }),
                  formatElapsedMs(intl, game.medianIntervalMs),
                ],
                [
                  intl.formatMessage({ id: "stats.meanInterval" }),
                  formatElapsedMs(intl, game.meanIntervalMs),
                ],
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
              {intl.formatMessage({ id: "stats.rallyScoresAndTimes" })}
            </summary>
            <MetricTable
              label={intl.formatMessage({ id: "stats.rallyScoresAndTimes" })}
              columns={[
                intl.formatMessage({ id: "stats.col.rally" }),
                names.v,
                names.o,
                intl.formatMessage({ id: "stats.col.difference" }),
                intl.formatMessage({ id: "stats.col.time" }),
              ]}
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
            {intl.formatMessage({ id: "stats.openScoreboard" })}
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
  const intl = useIntl();
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors.at(-1);
  const query = useQuery(olderGamesQuery(viewerId, opponentId, before));
  const page = before ? query.data : firstPage;
  const next = page?.nextGameCursor;
  const date = new Intl.DateTimeFormat(intl.locale, {
    dateStyle: "medium",
    timeZone,
  });
  const clock = new Intl.DateTimeFormat(intl.locale, {
    timeStyle: "medium",
    timeZone,
  });
  return (
    <section className="panel space-y-3" aria-labelledby="stats-games-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="stats-games-heading" className="text-lg font-semibold">
          {intl.formatMessage({ id: "stats.gamesHeading" })}
        </h2>
        {(before || next) && (
          <nav
            aria-label={intl.formatMessage({ id: "stats.gamePagesAria" })}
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
              {intl.formatMessage({ id: "stats.previous" })}
            </button>
            <span role="status" className="whitespace-nowrap tabular-nums">
              {intl.formatMessage(
                { id: "stats.pageNumber" },
                { page: cursors.length + 1 },
              )}
            </span>
            <button
              type="button"
              className="min-h-11 rounded-lg border bg-card px-3 font-medium hover:bg-secondary focus-visible:outline-2 aria-disabled:opacity-50"
              aria-disabled={!next}
              onClick={() => {
                if (next) setCursors([...cursors, next]);
              }}
            >
              {intl.formatMessage({ id: "stats.next" })}
            </button>
          </nav>
        )}
      </div>
      {before && query.isPending && (
        <Loading>{intl.formatMessage({ id: "stats.loadingGames" })}</Loading>
      )}
      {before && query.isError && (
        <RequestError error={query.error} retry={() => void query.refetch()} />
      )}
      {page?.games.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "stats.noGamesOnPage" })}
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
