import { useId } from "react";

type Score = { first: number; second: number };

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
  const title = useId();
  const description = useId();
  const final = scores.at(-1);
  if (!final) return null;

  const left = 32;
  const right = 436;
  const top = 14;
  const bottom = 132;
  const maxScore = Math.max(final.first, final.second);
  const x = (index: number) => left + ((right - left) * index) / scores.length;
  const y = (score: number) => bottom - ((bottom - top) * score) / maxScore;

  function path(side: keyof Score) {
    return scores.reduce(
      (line, score, index) => `${line} H ${x(index + 1)} V ${y(score[side])}`,
      `M ${left} ${bottom}`,
    );
  }

  return (
    <figure className="space-y-2">
      <svg
        viewBox="0 0 448 160"
        className="h-auto w-full max-w-2xl"
        role="img"
        aria-labelledby={title}
        aria-describedby={description}
      >
        <title id={title}>Score progression</title>
        <desc id={description}>
          {firstName} scored {final.first} and {secondName} scored{" "}
          {final.second} across {scores.length} rallies.
          {turningPoint &&
            ` The winner stayed ahead from rally ${turningPoint}.`}
        </desc>
        <path
          d={`M ${left} ${top} V ${bottom} H ${right}`}
          fill="none"
          stroke="var(--uchiva-muted-text)"
        />
        {turningPoint && (
          <line
            x1={x(turningPoint)}
            x2={x(turningPoint)}
            y1={top}
            y2={bottom}
            stroke="var(--uchiva-muted-text)"
            strokeDasharray="2 4"
          />
        )}
        <path
          d={path("first")}
          fill="none"
          stroke="var(--uchiva-action)"
          strokeWidth="2.5"
        />
        <path
          d={path("second")}
          fill="none"
          stroke="var(--uchiva-finished-text)"
          strokeWidth="2.5"
          strokeDasharray="5 3"
        />
        <g fill="var(--uchiva-muted-text)" fontSize="12">
          <text x="26" y={top + 4} textAnchor="end">
            {maxScore}
          </text>
          <text x="26" y={bottom + 4} textAnchor="end">
            0
          </text>
          <text x={right} y="151" textAnchor="end">
            {scores.length} rallies
          </text>
        </g>
      </svg>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span className="text-[var(--uchiva-action)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block w-4 align-middle border-t-2 border-current"
          />{" "}
          {firstName} {final.first}
        </span>
        <span className="text-[var(--uchiva-finished-text)]">
          <span
            aria-hidden="true"
            className="mr-1 inline-block w-4 align-middle border-t-2 border-dashed border-current"
          />{" "}
          {secondName} {final.second}
        </span>
      </figcaption>
    </figure>
  );
}
