import { useId, useState } from "react";
import type { HeadToHead, Pair, Trend } from "../model/stats";
import { MetricTable } from "./metric-table";

const CHART_PERIODS = 12;

function WinTrend({
  periods,
  names,
}: {
  periods: Trend[];
  names: Pair<string>;
}) {
  const title = useId();
  const description = useId();
  const last = periods.at(-1);
  if (!last) return null;

  const plotted = periods.slice(-CHART_PERIODS);
  const maxGames = Math.max(...plotted.map(({ games }) => games));
  const bottom = 98;
  const height = (wins: number) => (wins / maxGames) * 80;
  const step = 374 / plotted.length;
  const width = Math.min(42, step * 0.72);

  return (
    <figure className="space-y-2">
      <svg
        viewBox="0 0 400 126"
        className="w-full max-w-2xl"
        role="img"
        aria-labelledby={title}
        aria-describedby={description}
      >
        <title id={title}>Game wins by period</title>
        <desc id={description}>
          Latest period {last.period}. {names.v} won {last.wins.v} and {names.o}{" "}
          won {last.wins.o}. The table contains every period.
        </desc>
        <path
          d="M 24 18 V 98 H 398"
          fill="none"
          stroke="var(--uchiva-muted-text)"
        />
        {plotted.map(({ period, wins }, index) => {
          const x = 24 + index * step + (step - width) / 2;
          return (
            <g key={period}>
              <rect
                x={x}
                y={bottom - height(wins.v)}
                width={width}
                height={height(wins.v)}
                fill="var(--uchiva-action)"
              />
              <rect
                x={x}
                y={bottom - height(wins.v + wins.o)}
                width={width}
                height={height(wins.o)}
                fill="var(--uchiva-finished-text)"
              />
            </g>
          );
        })}
        <g fill="var(--uchiva-muted-text)" fontSize="12">
          <text x="20" y="22" textAnchor="end">
            {maxGames}
          </text>
          <text x="20" y="102" textAnchor="end">
            0
          </text>
          <text x="25" y="117">
            {plotted[0]?.period}
          </text>
          {plotted.length > 1 && (
            <text x="398" y="117" textAnchor="end">
              {last.period}
            </text>
          )}
        </g>
      </svg>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="text-[var(--uchiva-action)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block size-2.5 rounded-sm bg-current"
          />{" "}
          {names.v} wins
        </span>
        <span className="text-[var(--uchiva-finished-text)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block size-2.5 rounded-sm bg-current"
          />{" "}
          {names.o} wins
        </span>
      </figcaption>
    </figure>
  );
}

export function Trends({
  trends,
  names,
}: {
  trends: HeadToHead["trends"];
  names: Pair<string>;
}) {
  const [period, setPeriod] = useState<"weeks" | "months">("weeks");
  const rows = trends[period];
  return (
    <section className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Trends</h2>
        <fieldset
          className="flex gap-1 rounded-lg bg-secondary p-1"
          aria-label="Trend period"
        >
          {(["weeks", "months"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
              className="min-h-11 rounded-md px-3 text-sm font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
            >
              {value === "weeks" ? "By week" : "By month"}
            </button>
          ))}
        </fieldset>
      </div>
      <WinTrend periods={rows} names={names} />
      <MetricTable
        label={
          period === "weeks" ? "ISO week results" : "Calendar month results"
        }
        columns={[
          "Period",
          "Games",
          `${names.v} wins`,
          `${names.o} wins`,
          `${names.v} points`,
          `${names.o} points`,
        ]}
        rows={[...rows].reverse().map((row) => ({
          label: row.period,
          cells: [
            row.games,
            row.wins.v,
            row.wins.o,
            row.points.v,
            row.points.o,
          ],
        }))}
      />
    </section>
  );
}
