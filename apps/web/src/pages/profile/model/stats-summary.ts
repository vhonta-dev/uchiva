export interface PlayerStatsSummary {
  wins: number;
  losses: number;
  totalGames: number;
  winRate: number | null;
  currentStreak: { outcome: "win" | "loss"; count: number } | null;
  recentForm: ("W" | "L")[];
}
