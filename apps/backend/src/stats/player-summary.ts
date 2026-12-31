export const PROFILE_FORM_SIZE = 5;

export type StreakOutcome = "win" | "loss";
export type RecentFormOutcome = "W" | "L";

export interface PlayerSummaryGame {
  id: string;
  createdAt: string;
  winnerId: string | null;
}

export interface PlayerStatsSummary {
  wins: number;
  losses: number;
  totalGames: number;
  winRate: number | null;
  currentStreak: { outcome: StreakOutcome; count: number } | null;
  recentForm: RecentFormOutcome[];
}

export function playerStatsSummary(
  games: readonly PlayerSummaryGame[],
  viewerId: string,
): PlayerStatsSummary {
  const ordered = games
    .filter((game) => game.winnerId !== null)
    .toSorted(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
  const totalGames = ordered.length;
  if (totalGames === 0) {
    return {
      wins: 0,
      losses: 0,
      totalGames: 0,
      winRate: null,
      currentStreak: null,
      recentForm: [],
    };
  }

  let wins = 0;
  for (const game of ordered) {
    if (game.winnerId === viewerId) wins++;
  }
  const losses = totalGames - wins;

  const firstWon = ordered[0]?.winnerId === viewerId;
  let streakCount = 0;
  for (const game of ordered) {
    if ((game.winnerId === viewerId) !== firstWon) break;
    streakCount++;
  }

  return {
    wins,
    losses,
    totalGames,
    winRate: wins / totalGames,
    currentStreak: {
      outcome: firstWon ? "win" : "loss",
      count: streakCount,
    },
    recentForm: ordered
      .slice(0, PROFILE_FORM_SIZE)
      .map((game) => (game.winnerId === viewerId ? "W" : "L")),
  };
}
