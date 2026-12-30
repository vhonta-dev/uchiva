import { useId, useState } from "react";
import { type IntlShape, useIntl } from "react-intl";
import { chartScale, useChartWidth } from "@/shared/ui/chart";

type Score = { first: number; second: number };

// Rally indices are one-based, matching the saved history and Stats API.
function keyMoments(
  scores: readonly Score[],
  firstName: string,
  secondName: string,
  intl: IntlShape,
  turningPoint?: number | null,
) {
  const margins = scores.map(({ first, second }) => first - second);
  const last = margins.length;
  const finalMargin = margins.at(-1) ?? 0;
  const winner = finalMargin > 0 ? firstName : secondName;
  const winnerSign = Math.sign(finalMargin);
  const decisive =
    winnerSign === 0
      ? undefined
      : (turningPoint ??
        margins.reduce(
          (lastIndex, margin, index) =>
            Math.sign(margin) !== winnerSign ? index : lastIndex,
          -1,
        ) + 2);
  const firstLead = margins.reduce((lead, margin) => Math.max(lead, margin), 0);
  const secondLead = margins.reduce(
    (lead, margin) => Math.max(lead, -margin),
    0,
  );
  const moments = new Map<number, string>();
  if (firstLead > 0)
    moments.set(
      margins.indexOf(firstLead) + 1,
      intl.formatMessage(
        { id: "progression.moment.biggestLead" },
        { name: firstName },
      ),
    );
  if (secondLead > 0)
    moments.set(
      margins.indexOf(-secondLead) + 1,
      intl.formatMessage(
        { id: "progression.moment.biggestLead" },
        { name: secondName },
      ),
    );
  if (winnerSign !== 0) {
    const deficit = winnerSign > 0 ? -secondLead : firstLead;
    if (deficit !== 0) {
      const deficitIndex = margins.indexOf(deficit);
      const recovery = margins.findIndex(
        (margin, index) => index > deficitIndex && margin === 0,
      );
      if (recovery >= 0)
        moments.set(
          recovery + 1,
          intl.formatMessage({ id: "progression.moment.levelAgain" }),
        );
    }
  }
  const lastTie = margins.lastIndexOf(0) + 1;
  if (lastTie > 0)
    moments.set(
      lastTie,
      intl.formatMessage({ id: "progression.moment.lastTie" }),
    );
  if (decisive && decisive <= last)
    moments.set(
      decisive,
      intl.formatMessage(
        { id: "progression.moment.finalLead" },
        { name: winner },
      ),
    );
  moments.set(
    last,
    winnerSign === 0
      ? intl.formatMessage({ id: "progression.moment.finalScore" })
      : intl.formatMessage({ id: "progression.moment.won" }, { name: winner }),
  );
  return { margins, decisive, moments: [...moments].sort(([a], [b]) => a - b) };
}

export function ScoreProgression({
  firstName,
  secondName,
  scores,
  turningPoint,
}: {
  firstName: string;
  secondName: string;
  scores: readonly Score[];
  turningPoint?: number | null;
}) {
  const intl = useIntl();
  const title = useId();
  const description = useId();
  const slider = useId();
  const [plot, width] = useChartWidth();
  const [selection, setSelection] = useState<number>();
  if (scores.length === 0) return null;
  const { margins, decisive, moments } = keyMoments(
    scores,
    firstName,
    secondName,
    intl,
    turningPoint,
  );
  const selected = Math.min(
    scores.length,
    Math.max(1, selection ?? decisive ?? scores.length),
  );
  const score = scores[selected - 1];
  if (!score) return null;
  const prior = scores[selected - 2] ?? { first: 0, second: 0 };
  const scorer = score.first > prior.first ? firstName : secondName;
  const margin = score.first - score.second;
  const event =
    selected === decisive
      ? intl.formatMessage({ id: "progression.event.finalLead" })
      : selected === scores.length
        ? intl.formatMessage({ id: "progression.event.gameEnded" })
        : margin === 0
          ? intl.formatMessage({ id: "progression.event.tied" })
          : intl.formatMessage(
              { id: "progression.event.aheadBy" },
              {
                name: margin > 0 ? firstName : secondName,
                margin: Math.abs(margin),
              },
            );
  const { limit, ticks } = chartScale(
    margins.reduce(
      (maximum, difference) => Math.max(maximum, Math.abs(difference)),
      0,
    ),
  );
  const signedTicks = [
    ...ticks
      .slice(1)
      .reverse()
      .map((tick) => -tick),
    ...ticks,
  ];
  const left = 32;
  const right = width - 7;
  const top = 8;
  const bottom = 164;
  const middle = (top + bottom) / 2;
  const step = (right - left) / scores.length;
  const x = (rally: number) => left + (rally - 0.5) * step;
  const y = (difference: number) =>
    middle - (difference / limit) * (bottom - middle);
  const barWidth = Math.min(15, step * 0.68);
  const tickEvery = Math.max(1, Math.ceil(32 / step / 5) * 5);
  const rallyTicks = Array.from(
    { length: Math.floor((scores.length - 1) / tickEvery) },
    (_, index) => (index + 1) * tickEvery,
  ).filter((rally) => rally > 1 && (scores.length - rally) * step >= 22);
  const final = scores.at(-1);

  return (
    <section
      className="max-w-2xl space-y-3"
      aria-label={intl.formatMessage({ id: "progression.heading" })}
    >
      <h3 className="font-semibold">
        {intl.formatMessage({ id: "progression.heading" })}
      </h3>
      <div className="rounded-lg bg-secondary px-3 py-3">
        <p className="text-sm font-medium text-muted-foreground">
          {intl.formatMessage(
            { id: "progression.rallyOf" },
            { rally: selected, total: scores.length },
          )}
        </p>
        <div
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-semibold tabular-nums"
          aria-live="polite"
        >
          <span className="wrap-anywhere text-[var(--uchiva-chart-first)]">
            {firstName}{" "}
            <strong className="uchiva-score-num text-3xl">{score.first}</strong>
          </span>
          <span className="text-muted-foreground">–</span>
          <span className="wrap-anywhere text-[var(--uchiva-chart-second)]">
            <strong className="uchiva-score-num text-3xl">
              {score.second}
            </strong>{" "}
            {secondName}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {intl.formatMessage(
            { id: "progression.scorerEvent" },
            { scorer, event },
          )}
        </p>
      </div>
      <figure className="space-y-1">
        <p className="text-sm font-semibold text-[var(--uchiva-chart-first)]">
          {intl.formatMessage(
            { id: "progression.playerAhead" },
            { name: firstName },
          )}
        </p>
        <div ref={plot}>
          <svg
            viewBox={`0 0 ${width} 188`}
            className="block w-full"
            role="img"
            aria-labelledby={title}
            aria-describedby={description}
          >
            <title id={title}>
              {intl.formatMessage({ id: "progression.chartTitle" })}
            </title>
            <desc id={description}>
              {intl.formatMessage(
                { id: "progression.chartDesc" },
                {
                  firstName,
                  firstScore: final?.first ?? 0,
                  secondName,
                  secondScore: final?.second ?? 0,
                  total: scores.length,
                },
              )}
            </desc>
            <rect
              x={x(selected) - step / 2}
              y={top - 4}
              width={Math.max(2, step)}
              height={bottom - top + 8}
              rx="3"
              fill="var(--uchiva-chart-selection)"
            />
            {signedTicks.map((tick) => (
              <g key={tick}>
                <line
                  x1={left}
                  x2={right}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={
                    tick === 0
                      ? "var(--uchiva-chart-tie)"
                      : "var(--uchiva-chart-grid)"
                  }
                  strokeDasharray={tick === 0 ? undefined : "3 4"}
                />
                <text
                  x={left - 7}
                  y={y(tick) + 4}
                  textAnchor="end"
                  fontSize="12"
                  fill="var(--uchiva-chart-axis)"
                >
                  {tick > 0 ? `+${tick}` : tick}
                </text>
              </g>
            ))}
            {scores.map(({ first, second }, index) => {
              const difference = first - second;
              return (
                <g key={`${first}-${second}`}>
                  {difference === 0 ? (
                    <circle
                      cx={x(index + 1)}
                      cy={middle}
                      r={Math.min(2.5, barWidth / 3)}
                      fill="var(--uchiva-chart-tie)"
                    />
                  ) : (
                    <rect
                      x={x(index + 1) - barWidth / 2}
                      y={Math.min(middle, y(difference))}
                      width={barWidth}
                      height={Math.abs(y(difference) - middle)}
                      rx={Math.min(2, barWidth / 2)}
                      fill={
                        difference > 0
                          ? "var(--uchiva-chart-first)"
                          : "var(--uchiva-chart-second)"
                      }
                    />
                  )}
                </g>
              );
            })}
            <circle
              cx={x(selected)}
              cy={y(margin)}
              r="3"
              fill={
                margin > 0
                  ? "var(--uchiva-chart-first)"
                  : margin < 0
                    ? "var(--uchiva-chart-second)"
                    : "var(--uchiva-chart-tie)"
              }
            />
            {[
              1,
              ...rallyTicks,
              ...(scores.length > 1 ? [scores.length] : []),
            ].map((rally) => (
              <text
                key={rally}
                x={x(rally)}
                y="184"
                fontSize="12"
                textAnchor="middle"
                fill="var(--uchiva-chart-axis)"
              >
                {rally}
              </text>
            ))}
          </svg>
        </div>
        <figcaption className="flex flex-wrap justify-between gap-2 text-sm">
          <span className="font-semibold text-[var(--uchiva-chart-second)]">
            {intl.formatMessage(
              { id: "progression.playerAhead" },
              { name: secondName },
            )}
          </span>
          <span className="text-muted-foreground">
            {intl.formatMessage({ id: "progression.axisCaption" })}
          </span>
        </figcaption>
      </figure>
      {scores.length > 1 && (
        <div className="grid gap-1">
          <label
            htmlFor={slider}
            className="flex flex-wrap justify-between gap-1 text-sm font-medium"
          >
            <span>
              {intl.formatMessage({ id: "progression.inspectRally" })}
            </span>
            <span className="tabular-nums">
              {selected} / {scores.length}
            </span>
          </label>
          <input
            id={slider}
            type="range"
            min={1}
            max={scores.length}
            value={selected}
            onChange={(event) =>
              setSelection(event.currentTarget.valueAsNumber)
            }
            aria-valuetext={intl.formatMessage(
              { id: "progression.sliderValueText" },
              {
                rally: selected,
                firstName,
                firstScore: score.first,
                secondName,
                secondScore: score.second,
              },
            )}
            className="min-h-11 w-full accent-[var(--uchiva-chart-first)]"
          />
        </div>
      )}
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">
          {intl.formatMessage({ id: "progression.keyMoments" })}
        </h4>
        <ol className="divide-y rounded-lg border">
          {moments.map(([rally, label]) => {
            const result = scores[rally - 1];
            if (!result) return null;
            return (
              <li key={rally}>
                <button
                  type="button"
                  aria-pressed={rally === selected}
                  onClick={() => setSelection(rally)}
                  className="flex min-h-14 w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-secondary aria-pressed:bg-[var(--uchiva-chart-selection)]"
                >
                  <span className="min-w-0 wrap-anywhere">
                    <span className="block text-xs text-muted-foreground">
                      {intl.formatMessage(
                        { id: "progression.rallyIndex" },
                        { rally },
                      )}
                    </span>
                    <span className="text-sm font-medium">{label}</span>
                  </span>
                  <span className="flex shrink-0 gap-1 text-sm font-semibold tabular-nums">
                    <span className="rounded bg-[var(--uchiva-player-0)] px-2 py-1 text-[var(--uchiva-chart-first)]">
                      <span className="sr-only">{firstName} </span>
                      {result.first}
                    </span>
                    <span className="rounded bg-[var(--uchiva-player-1)] px-2 py-1 text-[var(--uchiva-chart-second)]">
                      <span className="sr-only">{secondName} </span>
                      {result.second}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
