export type Side = "v" | "o";
export type Pair<T> = Record<Side, T>;
export type Opponent = { id: string; displayName: string };
export type Totals = {
  games: number;
  wins: Pair<number>;
  points: Pair<number>;
};
export type Trend = Totals & { period: string };
export type Best = { gameId: string; competitionId: string; points: number };
export type Bucket = { bucket: number; games: number; winShare: number };
type GamePoints = {
  opportunities: number;
  converted: number;
  saved: number;
  conversionRate: number | null;
};
export type Session = {
  position: number;
  games: number;
  wins: number;
  pointShare: number | null;
  medianIntervalMs: number | null;
};
export type StatsGame = {
  id: string;
  competitionId: string;
  target: 11 | 21;
  createdAt: string;
  winner: Side;
  points: Pair<number>;
  progression: {
    index: number;
    vScore: number;
    oScore: number;
    diff: number;
    at: string;
  }[];
  leadChanges: number;
  biggestLead: Pair<number>;
  turningPoint: number | null;
  longestRun: Pair<number>;
  winnerDeficit: number;
  deuce: boolean;
  durationMs: number | null;
  medianIntervalMs: number | null;
  meanIntervalMs: number | null;
};
export type GamePage = {
  games: StatsGame[];
  nextGameCursor: string | null;
};
export type HeadToHead = GamePage & {
  timeZone: string;
  excludedGames: number;
  record: Totals & {
    pointShare: Pair<number | null>;
    currentStreak: { side: Side; length: number } | null;
    longestStreak: Pair<number>;
  };
  form: { gameId: string; winner: Side }[];
  trends: { weeks: Trend[]; months: Trend[] };
  calendar: { weekdays: Bucket[]; hours: Bucket[] };
  decisive: { deuceWins: Pair<number>; gamePoints: Pair<GamePoints> };
  longestRuns: Pair<Best | null>;
  comebacks: Pair<{ count: number; biggest: Best | null }>;
  tempo: {
    medianIntervalMs: number | null;
    meanIntervalMs: number | null;
    sessions: Session[];
  };
};
