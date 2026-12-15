// Keep in sync with GameRules.kt; deploy/fixtures/switch-hands.json covers both.
export const firstServeStrategies = [
  "alternate",
  "previous-winner",
  "random-each-game",
] as const;
export type FirstServeStrategy = (typeof firstServeStrategies)[number];

export function gameOutcome(first: number, second: number, target: number) {
  return Math.max(first, second) >= target && Math.abs(first - second) >= 2
    ? "finished"
    : "in_progress";
}

export function nextServerIsFirst(
  first: number,
  second: number,
  target: number,
) {
  if (gameOutcome(first, second, target) === "finished") return null;
  const interval = target === 11 ? 2 : 5;
  const total = first + second;
  const deuceTotal = 2 * (target - 1);
  const rotations =
    Math.min(first, second) >= target - 1
      ? Math.floor(deuceTotal / interval) + total - deuceTotal
      : Math.floor(total / interval);
  return rotations % 2 === 0;
}

// Players switch hands with serve rotation: every 2 points to 11, every 5 to
// 21, and every point from deuce.
export function switchHands(first: number, second: number, target: number) {
  const total = first + second;
  return (
    gameOutcome(first, second, target) === "in_progress" &&
    total > 0 &&
    (Math.min(first, second) >= target - 1 ||
      total % (target === 11 ? 2 : 5) === 0)
  );
}
