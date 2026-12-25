import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { competitionGameHref } from "@/entities/competition";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { headToHeadQuery, opponentsQuery } from "../api/stats.queries";
import type { Best, Bucket, HeadToHead, Opponent, Pair } from "../model/stats";
import { elapsed, notEnoughGames, percent } from "./format";
import { GameList } from "./game-list";
import { MetricTable } from "./metric-table";
import { Trends } from "./trends";

const sides = ["v", "o"] as const;
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function RecordPanel({
  data,
  names,
}: {
  data: HeadToHead;
  names: Pair<string>;
}) {
  const { record, form } = data;
  return (
    <section className="panel space-y-4">
      <h2 className="text-lg font-semibold">Head-to-head record</h2>
      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {sides.map((side) => (
          <div
            key={side}
            className={`min-w-0 space-y-2 rounded-xl p-3 sm:p-5 ${side === "v" ? "bg-[var(--uchiva-player-0)]" : "bg-[var(--uchiva-player-1)]"}`}
          >
            <h3 className="wrap-anywhere font-semibold">
              {names[side]}
              {side === "v" && " (you)"}
            </h3>
            <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <strong
                className={`uchiva-score-num text-5xl leading-none sm:text-6xl ${side === "v" ? "text-[var(--uchiva-chart-first)]" : "text-[var(--uchiva-chart-second)]"}`}
              >
                {record.wins[side]}
              </strong>
              <span>{record.wins[side] === 1 ? "win" : "wins"}</span>
            </p>
            <div className="text-sm">
              <p>
                {record.points[side]} points ·{" "}
                {record.pointShare[side] === null
                  ? notEnoughGames
                  : `${percent(record.pointShare[side])} won`}
              </p>
              <p>Longest win streak {record.longestStreak[side]}</p>
            </div>
          </div>
        ))}
      </div>
      {record.currentStreak && (
        <p className="text-sm">
          <strong>Current streak</strong> {names[record.currentStreak.side]} won{" "}
          {record.currentStreak.length} in a row.
        </p>
      )}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">
          Recent form{" "}
          <span className="font-normal text-muted-foreground">
            · Newest first
          </span>
        </h3>
        <ol
          className="flex flex-wrap gap-1.5"
          aria-label="Your recent results, newest first"
        >
          {form.map(({ gameId, winner }) => (
            <li
              key={gameId}
              className={`grid size-8 place-items-center rounded-lg text-sm font-semibold ${winner === "v" ? "bg-[var(--uchiva-open)] text-[var(--uchiva-open-text)]" : "bg-[var(--uchiva-abandoned)] text-[var(--uchiva-abandoned-text)]"}`}
            >
              <span className="sr-only">{winner === "v" ? "Win" : "Loss"}</span>
              <span aria-hidden="true">{winner === "v" ? "W" : "L"}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function bestGame(best: Best | null) {
  return best ? (
    <Link
      className="underline"
      to={competitionGameHref(best.competitionId, best.gameId)}
    >
      {best.points} points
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
  const columns = ["Metric", names.v, names.o];
  const { deuceWins, gamePoints } = data.decisive;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Decisive moments</h2>
        <MetricTable
          label="Decisive moments"
          columns={columns}
          rows={[
            { label: "Deuce wins", cells: [deuceWins.v, deuceWins.o] },
            {
              label: "Game points",
              cells: sides.map((side) => gamePoints[side].opportunities),
            },
            {
              label: "Converted",
              cells: sides.map((side) => gamePoints[side].converted),
            },
            {
              label: "Conversion rate",
              cells: sides.map((side) =>
                percent(
                  gamePoints[side].conversionRate,
                  data.record.pointShare[side] === null
                    ? notEnoughGames
                    : "No opportunities yet",
                ),
              ),
            },
            {
              label: "Opponent’s game points saved",
              cells: sides.map((side) => gamePoints[side].saved),
            },
          ]}
        />
      </section>
      <section className="panel space-y-2">
        <h2 className="text-lg font-semibold">Runs and comebacks</h2>
        <p className="text-sm text-muted-foreground">
          A comeback is a win after trailing by at least four points.
        </p>
        <MetricTable
          label="Runs and comebacks"
          columns={columns}
          rows={[
            {
              label: "Longest rally run",
              cells: sides.map((side) => bestGame(data.longestRuns[side])),
            },
            {
              label: "Comeback wins",
              cells: sides.map((side) => data.comebacks[side].count),
            },
            {
              label: "Biggest comeback deficit",
              cells: sides.map((side) =>
                bestGame(data.comebacks[side].biggest),
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}

function Tempo({ tempo }: { tempo: HeadToHead["tempo"] }) {
  return (
    <section className="panel space-y-3">
      <h2 className="text-lg font-semibold">Tempo and fatigue</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <p className="rounded-lg bg-secondary p-3 text-sm">
          Median interval{" "}
          <strong className="block text-lg">
            {elapsed(tempo.medianIntervalMs)}
          </strong>
        </p>
        <p className="rounded-lg bg-secondary p-3 text-sm">
          Mean interval{" "}
          <strong className="block text-lg">
            {elapsed(tempo.meanIntervalMs)}
          </strong>
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        Intervals use server receipt times, which can include delays when a
        watch reconnects. Gaps over three minutes are left out of interval
        averages.
      </p>
      <h3 className="font-semibold">Games within a session</h3>
      <p className="text-sm text-muted-foreground">
        A new session starts after a gap longer than three hours.
      </p>
      <MetricTable
        label="Games within a session"
        columns={[
          "Game",
          "Played",
          "Your wins",
          "Your point share",
          "Median interval",
        ]}
        rows={tempo.sessions.map((session) => ({
          label: `${session.position}${session === tempo.sessions.at(-1) ? "+" : ""}`,
          cells: [
            session.games,
            session.wins,
            percent(session.pointShare),
            elapsed(session.medianIntervalMs),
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
  return (
    <div className="min-w-0 space-y-1">
      <h3 className="font-semibold">{label}</h3>
      {buckets.length ? (
        <MetricTable
          label={label}
          columns={[label, "Games", "Your win share"]}
          rows={buckets.map(({ bucket, games, winShare }) => ({
            label: bucketName(bucket),
            cells: [games, percent(winShare)],
          }))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{notEnoughGames}</p>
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
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = useQuery(headToHeadQuery(viewer.id, opponent.id, timeZone));
  if (query.isPending) return <Loading>Loading head-to-head stats…</Loading>;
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
        {count} finished {count === 1 ? "game" : "games"} · {data.excludedGames}{" "}
        excluded (active or abandoned)
      </p>
      {count === 0 ? (
        <p className="panel">
          No finished games with {opponent.displayName} yet.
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
              Detailed analytics
            </summary>
            <DecisiveAndRuns data={data} names={names} />
            <Tempo tempo={data.tempo} />
            <section className="panel space-y-3">
              <h2 className="text-lg font-semibold">Calendar</h2>
              <p className="text-sm text-muted-foreground">
                Game start times in {data.timeZone}. Each weekday or hour needs
                at least three games.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <CalendarTable
                  label="Weekday"
                  buckets={data.calendar.weekdays}
                  bucketName={(index) => weekdays[index - 1] ?? String(index)}
                />
                <CalendarTable
                  label="Hour"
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
  const query = useQuery(opponentsQuery(viewer.id));
  const [selectedId, setSelectedId] = useState("");
  const opponents = query.data?.opponents ?? [];
  const selected =
    opponents.find(({ id }) => id === selectedId) ?? opponents[0];
  return (
    <div className="space-y-4">
      <header className="panel flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Head-to-head stats
        </h1>
        {selected && (
          <label className="field w-full sm:w-56">
            Opponent
            <select
              value={selected.id}
              onChange={(event) => setSelectedId(event.target.value)}
            >
              {opponents.map(({ id, displayName }) => (
                <option key={id} value={id}>
                  {displayName}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {query.isPending ? (
        <Loading>Loading opponents…</Loading>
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
          ) : (
            <p className="panel">
              No finished games yet. Finish a game to see head-to-head stats
              here.
            </p>
          )}
        </>
      )}
    </div>
  );
}
