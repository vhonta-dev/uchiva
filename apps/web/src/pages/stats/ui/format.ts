const percentFormat = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});
const secondsFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

export const notEnoughGames = "Not enough games yet";
export const percent = (value: number | null, empty = notEnoughGames) =>
  value === null ? empty : percentFormat.format(value);

export function elapsed(value: number | null) {
  if (value === null) return "No timing data yet";
  const seconds = Math.round(Math.abs(value) / 100) / 10;
  const minutes = Math.floor(seconds / 60);
  const remaining = secondsFormat.format(seconds % 60);
  return `${value < 0 ? "−" : ""}${minutes ? `${minutes}m ` : ""}${remaining}s`;
}
