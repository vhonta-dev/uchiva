import { type ColumnTable, from } from "arquero";
import { MIN_CALENDAR_GAMES, type Pair, type Side } from "./game-metrics.ts";
import { type ResultTotals, resultRollups } from "./metric-tables.ts";

export function analyticsTimeZone(value: string | undefined) {
  if (typeof value !== "string" || !value || /^[+-]/.test(value)) return "UTC";
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions()
      .timeZone;
  } catch {
    return "UTC";
  }
}

function isoWeek(year: number, month: number, day: number) {
  const thursday = new Date(Date.UTC(year, month - 1, day));
  thursday.setUTCDate(
    thursday.getUTCDate() + 3 - ((thursday.getUTCDay() + 6) % 7),
  );
  const weekYear = thursday.getUTCFullYear();
  const week =
    1 +
    Math.floor(
      (thursday.getTime() - Date.UTC(weekYear, 0, 1)) /
        (7 * 24 * 60 * 60 * 1000),
    );
  return `${weekYear}-W${String(week).padStart(2, "0")}`;
}

type GameResult = { createdAt: string; winner: Side; points: Pair<number> };

export function calendarMetrics(
  games: readonly GameResult[],
  timeZone: string,
) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const rows = games.map((game) => {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(game.createdAt))
        .map(({ type, value }) => [type, value]),
    );
    const year = Number(parts.year);
    const month = Number(parts.month);
    const day = Number(parts.day);
    // Construct a date from local calendar fields so DST cannot shift the ISO week.
    return {
      week: isoWeek(year, month, day),
      month: `${parts.year}-${parts.month}`,
      weekday:
        ((new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7) + 1,
      hour: Number(parts.hour),
      viewerWon: Number(game.winner === "v"),
      viewerPoints: game.points.v,
      opponentPoints: game.points.o,
    };
  });
  const table = from(rows, [
    "week",
    "month",
    "weekday",
    "hour",
    "viewerWon",
    "viewerPoints",
    "opponentPoints",
  ]);

  function summarize(key: "week" | "month" | "weekday" | "hour") {
    return table.groupby(key).rollup(resultRollups).orderby(key);
  }

  function trends(key: "week" | "month") {
    const rows = summarize(key).objects() as (ResultTotals &
      Record<typeof key, string>)[];
    return rows.map((bucket) => ({
      period: bucket[key],
      games: bucket.games,
      wins: { v: bucket.viewerWins, o: bucket.games - bucket.viewerWins },
      points: { v: bucket.viewerPoints, o: bucket.opponentPoints },
    }));
  }

  function calendar(key: "weekday" | "hour") {
    const summary = summarize(key).params({
      minGames: MIN_CALENDAR_GAMES,
    }) as ColumnTable;
    const rows = summary
      .filter((row, params) => row.games >= params.minGames)
      .derive({ winShare: (row) => row.viewerWins / row.games })
      .objects() as (ResultTotals &
      Record<typeof key, number> & { winShare: number })[];
    return rows.map((row) => ({
      bucket: row[key],
      games: row.games,
      winShare: row.winShare,
    }));
  }

  return {
    trends: { weeks: trends("week"), months: trends("month") },
    calendar: { weekdays: calendar("weekday"), hours: calendar("hour") },
  };
}
