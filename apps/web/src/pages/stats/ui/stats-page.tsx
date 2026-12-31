import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type IntlShape, useIntl } from "react-intl";
import { Link, useSearchParams } from "react-router";
import { competitionGameHref } from "@/entities/competition";
import { friendshipsQuery } from "@/entities/player";
import { formatElapsedMs, formatPercent, formatWeekday } from "@/shared/i18n";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { headToHeadQuery, opponentsQuery } from "../api/stats.queries";
import type { Best, Bucket, HeadToHead, Opponent, Pair } from "../model/stats";
import { GameList } from "./game-list";
import { MetricTable } from "./metric-table";
import { Trends } from "./trends";

const sides = ["v", "o"] as const;

function RecordPanel({
  data,
  names,
}: {
  data: HeadToHead;
  names: Pair<string>;
}) {
  const intl = useIntl();
  const { record, form } = data;
  return (
    <section className="panel space-y-4">
      <h2 className="text-lg font-semibold">
        {intl.formatMessage({ id: "stats.recordHeading" })}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {sides.map((side) => (
          <div
            key={side}
            className={`min-w-0 space-y-2 rounded-xl p-3 sm:p-5 ${side === "v" ? "bg-[var(--uchiva-player-0)]" : "bg-[var(--uchiva-player-1)]"}`}
          >
            <h3 className="wrap-anywhere font-semibold">
              {side === "v"
                ? intl.formatMessage(
                    { id: "stats.youSuffix" },
                    { name: names[side] },
                  )
                : names[side]}
            </h3>
            <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <strong
                className={`uchiva-score-num text-5xl leading-none sm:text-6xl ${side === "v" ? "text-[var(--uchiva-chart-first)]" : "text-[var(--uchiva-chart-second)]"}`}
              >
                {record.wins[side]}
              </strong>
              <span>
                {intl.formatMessage(
                  { id: "stats.winsLabel" },
                  { count: record.wins[side] },
                )}
              </span>
            </p>
            <div className="text-sm">
              <p>
                {intl.formatMessage(
                  { id: "stats.pointsAndShare" },
                  {
                    points: record.points[side],
                    share:
                      record.pointShare[side] === null
                        ? intl.formatMessage({ id: "stats.notEnoughGames" })
                        : intl.formatMessage(
                            { id: "stats.percentWon" },
                            {
                              percent: formatPercent(
                                intl,
                                record.pointShare[side],
                              ),
                            },
                          ),
                  },
                )}
              </p>
              <p>
                {intl.formatMessage(
                  { id: "stats.longestStreak" },
                  { count: record.longestStreak[side] },
                )}
              </p>
            </div>
          </div>
        ))}
      </div>
      {record.currentStreak && (
        <p className="text-sm">
          <strong>{intl.formatMessage({ id: "stats.currentStreak" })}</strong>{" "}
          {intl.formatMessage(
            { id: "stats.currentStreakBody" },
            {
              name: names[record.currentStreak.side],
              count: record.currentStreak.length,
            },
          )}
        </p>
      )}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">
          {intl.formatMessage({ id: "stats.recentForm" })}{" "}
          <span className="font-normal text-muted-foreground">
            {intl.formatMessage({ id: "stats.newestFirst" })}
          </span>
        </h3>
        <ol
          className="flex flex-wrap gap-1.5"
          aria-label={intl.formatMessage({ id: "stats.recentFormAria" })}
        >
          {form.map(({ gameId, winner }) => (
            <li
              key={gameId}
              className={`grid size-8 place-items-center rounded-lg text-sm font-semibold ${winner === "v" ? "bg-[var(--uchiva-open)] text-[var(--uchiva-open-text)]" : "bg-[var(--uchiva-abandoned)] text-[var(--uchiva-abandoned-text)]"}`}
            >
              <span className="sr-only">
                {intl.formatMessage({
                  id: winner === "v" ? "stats.win" : "stats.loss",
                })}
              </span>
              <span aria-hidden="true">
                {intl.formatMessage({
                  id: winner === "v" ? "stats.winInitial" : "stats.lossInitial",
                })}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function bestGame(best: Best | null, intl: IntlShape) {
  return best ? (
    <Link
      className="underline"
      to={competitionGameHref(best.competitionId, best.gameId)}
    >
      {intl.formatMessage({ id: "stats.pointsCount" }, { count: best.points })}
    </Link>
  ) : (
    "—"
  );
}

function DecisiveAndRuns({
  data,
  names,
}: {
  data: HeadToHead;
  names: Pair<string>;
}) {
  const intl = useIntl();
  const columns = [
    intl.formatMessage({ id: "stats.metric" }),
    names.v,
    names.o,
  ];
  const { deuceWins, gamePoints } = data.decisive;
  const notEnough = intl.formatMessage({ id: "stats.notEnoughGames" });
  const noOpportunities = intl.formatMessage({ id: "stats.noOpportunities" });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">
          {intl.formatMessage({ id: "stats.decisiveMoments" })}
        </h2>
        <MetricTable
          label={intl.formatMessage({ id: "stats.decisiveMoments" })}
          columns={columns}
          rows={[
            {
              label: intl.formatMessage({ id: "stats.deuceWins" }),
              cells: [deuceWins.v, deuceWins.o],
            },
            {
              label: intl.formatMessage({ id: "stats.gamePoints" }),
              cells: sides.map((side) => gamePoints[side].opportunities),
            },
            {
              label: intl.formatMessage({ id: "stats.converted" }),
              cells: sides.map((side) => gamePoints[side].converted),
            },
            {
              label: intl.formatMessage({ id: "stats.conversionRate" }),
              cells: sides.map((side) =>
                formatPercent(
                  intl,
                  gamePoints[side].conversionRate,
                  data.record.pointShare[side] === null
                    ? notEnough
                    : noOpportunities,
                ),
              ),
            },
            {
              label: intl.formatMessage({
                id: "stats.opponentGamePointsSaved",
              }),
              cells: sides.map((side) => gamePoints[side].saved),
            },
          ]}
        />
      </section>
      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">
          {intl.formatMessage({ id: "stats.runsAndComebacks" })}
        </h2>
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "stats.comebackDefinition" })}
        </p>
        <MetricTable
          label={intl.formatMessage({ id: "stats.runsAndComebacks" })}
          columns={columns}
          rows={[
            {
              label: intl.formatMessage({ id: "stats.longestRallyRun" }),
              cells: sides.map((side) =>
                bestGame(data.longestRuns[side], intl),
              ),
            },
            {
              label: intl.formatMessage({ id: "stats.comebackWins" }),
              cells: sides.map((side) => data.comebacks[side].count),
            },
            {
              label: intl.formatMessage({ id: "stats.biggestComebackDeficit" }),
              cells: sides.map((side) =>
                bestGame(data.comebacks[side].biggest, intl),
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}

function Tempo({ tempo }: { tempo: HeadToHead["tempo"] }) {
  const intl = useIntl();
  return (
    <section className="panel space-y-3">
      <h2 className="text-lg font-semibold">
        {intl.formatMessage({ id: "stats.tempoHeading" })}
      </h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <p className="rounded-lg bg-secondary p-3 text-sm">
          {intl.formatMessage({ id: "stats.medianInterval" })}{" "}
          <strong className="block text-lg">
            {formatElapsedMs(intl, tempo.medianIntervalMs)}
          </strong>
        </p>
        <p className="rounded-lg bg-secondary p-3 text-sm">
          {intl.formatMessage({ id: "stats.meanInterval" })}{" "}
          <strong className="block text-lg">
            {formatElapsedMs(intl, tempo.meanIntervalMs)}
          </strong>
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage({ id: "stats.tempoNote" })}
      </p>
      <h3 className="font-semibold">
        {intl.formatMessage({ id: "stats.sessionGamesHeading" })}
      </h3>
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage({ id: "stats.sessionGapNote" })}
      </p>
      <MetricTable
        label={intl.formatMessage({ id: "stats.sessionGamesHeading" })}
        columns={[
          intl.formatMessage({ id: "stats.col.game" }),
          intl.formatMessage({ id: "stats.col.played" }),
          intl.formatMessage({ id: "stats.col.yourWins" }),
          intl.formatMessage({ id: "stats.col.yourPointShare" }),
          intl.formatMessage({ id: "stats.medianInterval" }),
        ]}
        rows={tempo.sessions.map((session) => ({
          label: `${session.position}${session === tempo.sessions.at(-1) ? "+" : ""}`,
          cells: [
            session.games,
            session.wins,
            formatPercent(intl, session.pointShare),
            formatElapsedMs(intl, session.medianIntervalMs),
          ],
        }))}
      />
    </section>
  );
}

function CalendarTable({
  label,
  buckets,
  bucketName,
}: {
  label: string;
  buckets: Bucket[];
  bucketName: (index: number) => string;
}) {
  const intl = useIntl();
  return (
    <div className="min-w-0 space-y-1">
      <h3 className="font-semibold">{label}</h3>
      {buckets.length ? (
        <MetricTable
          label={label}
          columns={[
            label,
            intl.formatMessage({ id: "stats.col.games" }),
            intl.formatMessage({ id: "stats.col.yourWinShare" }),
          ]}
          rows={buckets.map(({ bucket, games, winShare }) => ({
            label: bucketName(bucket),
            cells: [games, formatPercent(intl, winShare)],
          }))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "stats.notEnoughGames" })}
        </p>
      )}
    </div>
  );
}

function PairStats({
  viewer,
  opponent,
}: {
  viewer: Opponent;
  opponent: Opponent;
}) {
  const intl = useIntl();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = useQuery(headToHeadQuery(viewer.id, opponent.id, timeZone));
  if (query.isPending)
    return <Loading>{intl.formatMessage({ id: "stats.loading" })}</Loading>;
  if (query.isError && !query.data)
    return (
      <RequestError error={query.error} retry={() => void query.refetch()} />
    );

  const data = query.data;
  const names = { v: viewer.displayName, o: opponent.displayName };
  const count = data.record.games;
  return (
    <>
      {query.isRefetchError && (
        <RequestError error={query.error} retry={() => void query.refetch()} />
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {intl.formatMessage(
          { id: "stats.gamesSummary" },
          { count, excluded: data.excludedGames },
        )}
      </p>
      {count === 0 ? (
        <p className="panel">
          {intl.formatMessage(
            { id: "stats.noFinishedWith" },
            { name: opponent.displayName },
          )}
        </p>
      ) : (
        <>
          <RecordPanel data={data} names={names} />
          <Trends trends={data.trends} names={names} />
          <GameList
            viewerId={viewer.id}
            opponentId={opponent.id}
            firstPage={data}
            names={names}
            timeZone={data.timeZone}
          />
          <details className="space-y-4">
            <summary className="panel cursor-pointer font-semibold">
              {intl.formatMessage({ id: "stats.detailedAnalytics" })}
            </summary>
            <DecisiveAndRuns data={data} names={names} />
            <Tempo tempo={data.tempo} />
            <section className="panel space-y-3">
              <h2 className="text-lg font-semibold">
                {intl.formatMessage({ id: "stats.calendarHeading" })}
              </h2>
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage(
                  { id: "stats.calendarNote" },
                  { timeZone: data.timeZone },
                )}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <CalendarTable
                  label={intl.formatMessage({ id: "stats.weekday" })}
                  buckets={data.calendar.weekdays}
                  bucketName={(index) => formatWeekday(intl, index)}
                />
                <CalendarTable
                  label={intl.formatMessage({ id: "stats.hour" })}
                  buckets={data.calendar.hours}
                  bucketName={(hour) => `${String(hour).padStart(2, "0")}:00`}
                />
              </div>
            </section>
          </details>
        </>
      )}
    </>
  );
}

export function StatsPage({ viewer }: { viewer: Opponent }) {
  const intl = useIntl();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get("opponent") ?? "";
  const query = useQuery(opponentsQuery(viewer.id));
  const friendships = useQuery({
    ...friendshipsQuery(viewer.id),
    enabled: Boolean(requestedId),
  });
  const [pickedId, setPickedId] = useState("");
  const opponents = query.data?.opponents ?? [];
  const activeId = pickedId || requestedId;
  const matchedOpponent = opponents.find(({ id }) => id === activeId);
  const requestedFriend =
    !matchedOpponent && activeId
      ? friendships.data?.relationships.find(
          ({ playerId, status }) =>
            playerId === activeId && status === "friends",
        )
      : undefined;
  const selected =
    matchedOpponent ?? (!requestedFriend ? opponents[0] : undefined);
  const pickerOptions = requestedFriend
    ? [
        {
          id: requestedFriend.playerId,
          displayName: requestedFriend.displayName,
        },
        ...opponents,
      ]
    : opponents;
  return (
    <div className="space-y-4">
      <header className="panel flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {intl.formatMessage({ id: "stats.heading" })}
        </h1>
        {pickerOptions.length > 0 && (
          <label className="field w-full sm:w-56">
            {intl.formatMessage({ id: "stats.opponent" })}
            <select
              value={selected?.id ?? requestedFriend?.playerId ?? ""}
              onChange={(event) => {
                const next = event.target.value;
                setPickedId(next);
                setSearchParams(next ? { opponent: next } : {}, {
                  replace: true,
                });
              }}
            >
              {pickerOptions.map(({ id, displayName }) => (
                <option key={id} value={id}>
                  {displayName}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {query.isPending ||
      (requestedId && !matchedOpponent && friendships.isPending) ? (
        <Loading>
          {intl.formatMessage({ id: "stats.loadingOpponents" })}
        </Loading>
      ) : query.isError && !query.data ? (
        <RequestError error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          {query.isRefetchError && (
            <RequestError
              error={query.error}
              retry={() => void query.refetch()}
            />
          )}
          {selected ? (
            <PairStats key={selected.id} viewer={viewer} opponent={selected} />
          ) : requestedFriend ? (
            <p className="panel">
              {intl.formatMessage(
                { id: "stats.noFinishedWith" },
                { name: requestedFriend.displayName },
              )}
            </p>
          ) : (
            <p className="panel">
              {intl.formatMessage({ id: "stats.noFinishedYet" })}
            </p>
          )}
        </>
      )}
    </div>
  );
}
