export const scoringModes = ["single", "two-watch", "courtside"] as const;
export type ScoringMode = (typeof scoringModes)[number];

export type ScoringModeAction = {
  competitionId: string;
  gameId: string;
  actorId: string;
  actionId: string;
  mode: ScoringMode;
  modeVersion: number;
};
