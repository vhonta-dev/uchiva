import { useId, useState } from "react";
import { useIntl } from "react-intl";
import { formatTrendPeriod } from "@/shared/i18n";
import { chartScale, useChartWidth } from "@/shared/ui/chart";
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
  const intl = useIntl();
  const title = useId();
  const description = useId();
  const [plot, width] = useChartWidth();
  const last = periods.at(-1);
  if (!last) return null;

  const winLabel = (count: number) =>
    intl.formatMessage({ id: "competitionDetail.winsCount" }, { count });

  const plotted = periods.slice(-CHART_PERIODS);
  const totals = plotted.reduce(
    (total, { games, wins }) => ({
      games: total.games + games,
      v: total.v + wins.v,
      o: total.o + wins.o,
    }),
    { games: 0, v: 0, o: 0 },
  );
  const { limit, ticks } = chartScale(
    Math.max(...plotted.flatMap(({ wins }) => [wins.v, wins.o])),
  );
  const left = 28;
  const right = width - 8;
  const top = 14;
  const bottom = 156;
  const y = (wins: number) => bottom - ((bottom - top) * wins) / limit;
  const step = (right - left) / plotted.length;
  const gap = Math.min(5, step * 0.1);
  const barWidth = Math.min(20, step * 0.31);
  const labelEvery = Math.max(1, Math.ceil(51 / step));

  return (
    <figure className="max-w-2xl space-y-3">
      <p className="text-sm text-muted-foreground">
        {intl.formatMessage(
          { id: "stats.trendsSummary" },
          { games: totals.games, periods: plotted.length },
        )}
      </p>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm font-medium">
        <span className="wrap-anywhere text-[var(--uchiva-chart-first)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block size-2.5 rounded-sm bg-current"
          />{" "}
          {names.v} {winLabel(totals.v)}
        </span>
        <span className="wrap-anywhere text-[var(--uchiva-chart-second)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block size-2.5 rounded-sm bg-current"
          />{" "}
          {names.o} {winLabel(totals.o)}
        </span>
      </figcaption>
      <div ref={plot}>
        <svg
          viewBox={`0 0 ${width} 205`}
          className="block w-full"
          role="img"
          aria-labelledby={title}
          aria-describedby={description}
        >
          <title id={title}>
            {intl.formatMessage({ id: "stats.trendsChartTitle" })}
          </title>
          <desc id={description}>
            {intl.formatMessage(
              { id: "stats.trendsChartDesc" },
              {
                period: last.period,
                firstName: names.v,
                firstWins: last.wins.v,
                secondName: names.o,
                secondWins: last.wins.o,
              },
            )}
          </desc>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={left}
                x2={right}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--uchiva-chart-grid)"
                strokeDasharray={tick === 0 ? undefined : "3 4"}
              />
              <text
                x={left - 7}
                y={y(tick) + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--uchiva-chart-axis)"
              >
                {tick}
              </text>
            </g>
          ))}
          {plotted.map(({ period, wins }, index) => {
            const center = left + (index + 0.5) * step;
            const lastPeriod = index === plotted.length - 1;
            const showLabel =
              lastPeriod ||
              (index % labelEvery === 0 &&
                (plotted.length - 1 - index) * step >= 51);
            return (
              <g key={period}>
                <rect
                  x={center - gap / 2 - barWidth}
                  y={y(wins.v)}
                  width={barWidth}
                  height={bottom - y(wins.v)}
                  rx={Math.min(3, barWidth / 2)}
                  fill="var(--uchiva-chart-first)"
                />
                <rect
                  x={center + gap / 2}
                  y={y(wins.o)}
                  width={barWidth}
                  height={bottom - y(wins.o)}
                  rx={Math.min(3, barWidth / 2)}
                  fill="var(--uchiva-chart-second)"
                />
                {lastPeriod && barWidth >= 13 && (
                  <g fontSize="12" fontWeight="600" textAnchor="middle">
                    <text
                      x={center - gap / 2 - barWidth / 2}
                      y={y(wins.v) - 5}
                      fill="var(--uchiva-chart-first)"
                    >
                      {wins.v}
                    </text>
                    <text
                      x={center + gap / 2 + barWidth / 2}
                      y={y(wins.o) - 5}
                      fill="var(--uchiva-chart-second)"
                    >
                      {wins.o}
                    </text>
                  </g>
                )}
                {showLabel && (
                  <text
                    x={center}
                    y="177"
                    textAnchor={lastPeriod && step < 54 ? "end" : "middle"}
                    fontSize="12"
                    fill="var(--uchiva-chart-axis)"
                  >
                    {formatTrendPeriod(intl, period)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p className="border-t pt-2 text-sm text-muted-foreground">
        <strong className="text-foreground">
          {formatTrendPeriod(intl, last.period)}
        </strong>{" "}
        · {names.v} {winLabel(last.wins.v)} · {names.o} {winLabel(last.wins.o)}
      </p>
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
  const intl = useIntl();
  const [period, setPeriod] = useState<"weeks" | "months">("weeks");
  const rows = trends[period];
  return (
    <section className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {intl.formatMessage({ id: "stats.trendsHeading" })}
        </h2>
        <fieldset
          className="flex gap-1 rounded-lg bg-secondary p-1"
          aria-label={intl.formatMessage({ id: "stats.trendPeriodAria" })}
        >
          {(["weeks", "months"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
              className="min-h-11 rounded-md px-3 text-sm font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
            >
              {intl.formatMessage({
                id: value === "weeks" ? "stats.byWeek" : "stats.byMonth",
              })}
            </button>
          ))}
        </fieldset>
      </div>
      <WinTrend periods={rows} names={names} />
      <MetricTable
        label={intl.formatMessage({
          id:
            period === "weeks"
              ? "stats.trendsWeekTable"
              : "stats.trendsMonthTable",
        })}
        columns={[
          intl.formatMessage({ id: "stats.col.period" }),
          intl.formatMessage({ id: "stats.col.games" }),
          intl.formatMessage({ id: "stats.col.playerWins" }, { name: names.v }),
          intl.formatMessage({ id: "stats.col.playerWins" }, { name: names.o }),
          intl.formatMessage(
            { id: "stats.col.playerPoints" },
            { name: names.v },
          ),
          intl.formatMessage(
            { id: "stats.col.playerPoints" },
            { name: names.o },
          ),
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
