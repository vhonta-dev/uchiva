import type { IntlShape } from "react-intl";

export function formatMediumDate(
  intl: IntlShape,
  value: Date | string,
  timeZone?: string,
) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(intl.locale, {
    dateStyle: "medium",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function formatMediumDateTime(
  intl: IntlShape,
  value: Date | string,
  timeZone?: string,
) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(intl.locale, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function formatPercent(
  intl: IntlShape,
  value: number | null,
  empty?: string,
) {
  if (value === null) {
    return empty ?? intl.formatMessage({ id: "stats.notEnoughGames" });
  }
  return new Intl.NumberFormat(intl.locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatElapsedMs(intl: IntlShape, value: number | null) {
  if (value === null) {
    return intl.formatMessage({ id: "stats.noTimingData" });
  }
  const seconds = Math.round(Math.abs(value) / 100) / 10;
  const minutes = Math.floor(seconds / 60);
  const remaining = new Intl.NumberFormat(intl.locale, {
    maximumFractionDigits: 1,
  }).format(seconds % 60);
  const sign = value < 0 ? "−" : "";
  if (minutes > 0) {
    return `${sign}${intl.formatMessage(
      { id: "stats.durationMinutesSeconds" },
      { minutes, seconds: remaining },
    )}`;
  }
  return `${sign}${intl.formatMessage(
    { id: "stats.durationSeconds" },
    { seconds: remaining },
  )}`;
}

export function formatWeekday(intl: IntlShape, isoWeekday: number) {
  // 2024-01-01 was a Monday (ISO weekday 1).
  if (isoWeekday < 1 || isoWeekday > 7) return String(isoWeekday);
  const date = new Date(Date.UTC(2024, 0, isoWeekday));
  const label = new Intl.DateTimeFormat(intl.locale, {
    weekday: "long",
    timeZone: "UTC",
  }).format(date);
  const first = label[0];
  return first ? first.toUpperCase() + label.slice(1) : String(isoWeekday);
}

export function formatTrendPeriod(intl: IntlShape, period: string) {
  const week = /^(\d{4})-W(\d{2})$/.exec(period);
  if (week) {
    const monday = new Date(Date.UTC(Number(week[1]), 0, 4));
    monday.setUTCDate(
      monday.getUTCDate() -
        ((monday.getUTCDay() + 6) % 7) +
        (Number(week[2]) - 1) * 7,
    );
    return new Intl.DateTimeFormat(intl.locale, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(monday);
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    return new Intl.DateTimeFormat(intl.locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(new Date(`${period}-01T00:00:00Z`));
  }
  return period;
}

export function formatCorrectionTargetLabel(
  intl: IntlShape,
  target: {
    kind?: "award_point" | "abandon";
    playerName?: string;
    label: string;
  },
) {
  if (target.kind === "abandon") {
    return intl.formatMessage({ id: "scoreboard.target.abandon" });
  }
  if (target.kind === "award_point" && target.playerName) {
    return intl.formatMessage(
      { id: "scoreboard.target.pointFor" },
      { name: target.playerName },
    );
  }
  if (target.label === "Abandon game") {
    return intl.formatMessage({ id: "scoreboard.target.abandon" });
  }
  if (target.label.startsWith("Point for ")) {
    return intl.formatMessage(
      { id: "scoreboard.target.pointFor" },
      { name: target.label.slice("Point for ".length) },
    );
  }
  return target.label;
}
