import type { IntlShape } from "react-intl";
import type { Player } from "@/entities/player";

export const firstServeOptions = {
  alternate: {
    labelId: "competitions.firstServe.alternate.label",
    descriptionId: "competitions.firstServe.alternate.description",
  },
  "previous-winner": {
    labelId: "competitions.firstServe.previousWinner.label",
    descriptionId: "competitions.firstServe.previousWinner.description",
  },
  "random-each-game": {
    labelId: "competitions.firstServe.randomEachGame.label",
    descriptionId: "competitions.firstServe.randomEachGame.description",
  },
} as const;

export type FirstServeStrategy = keyof typeof firstServeOptions;
export type RosterRole = "player" | "operator" | "guest";
export type RosterMember = Player & { role?: RosterRole };
export type ScoringMode = "single" | "two-watch" | "courtside";
export type ScoringModeAction = {
  actionId: string;
  mode: ScoringMode;
  modeVersion: number;
};

export type CompetitionGame = {
  id: string;
  creatorId: string;
  competitionId: string;
  competitionRevision?: number;
  target: 11 | 21;
  createdAt: string;
  endedAt: string | null;
  rematchOfId?: string | null;
  createdRevision?: number | null;
  historyVersion?: number;
  scoringMode?: ScoringMode;
  modeVersion?: number;
  firstServerId?: string;
  nextServerId?: string;
  dismissalRevision?: number;
  history?: GameHistory;
  players: { id: string; score: number }[];
  tied: boolean;
  /** Saved score is at a switch-hands boundary; computed by the backend. */
  switchHands: boolean;
} & (
  | { status: "in_progress" | "abandoned"; winnerId: null }
  | { status: "finished"; winnerId: string }
);

export type CompetitionSummary = {
  id: string;
  name: string;
  type: "free-form";
  firstServeStrategy?: FirstServeStrategy;
  organizer: Player | null;
  roster: RosterMember[];
  createdAt: string;
} & ({ status: "open"; endedAt: null } | { status: "ended"; endedAt: string });

export function rosterRole(member: RosterMember | undefined): RosterRole {
  return member?.role ?? "player";
}

export function isCompetitor(member: RosterMember | undefined) {
  if (!member) return false;
  const role = rosterRole(member);
  return role === "player" || role === "operator" || role === "guest";
}

export type Competition = CompetitionSummary & {
  games: CompetitionGame[];
  revision?: number;
};

export type PointAction = {
  playerId: string;
  actionId: string;
  modeVersion?: number | undefined;
};

export type CorrectionDirection = "undo" | "redo";
export type CorrectionTarget = {
  targetId: string;
  kind?: "award_point" | "abandon";
  playerName?: string;
  label: string;
};
export type GameHistory = {
  version: number;
  undo: CorrectionTarget | null;
  redo: CorrectionTarget | null;
};
export type CorrectionAction = {
  actionId: string;
  expectedSequence: number;
  targetId: string;
  modeVersion?: number | undefined;
};

export function coversGame(
  incoming: CompetitionGame,
  previous: CompetitionGame,
) {
  if ((incoming.modeVersion ?? 0) < (previous.modeVersion ?? 0)) return false;
  if (
    incoming.historyVersion !== undefined ||
    previous.historyVersion !== undefined
  )
    return (incoming.historyVersion ?? -1) >= (previous.historyVersion ?? -1);
  return (
    previous.status === "in_progress" &&
    previous.players.every(
      ({ id, score }) =>
        (incoming.players.find((player) => player.id === id)?.score ?? -1) >=
        score,
    )
  );
}

export function displayName(
  competition: CompetitionSummary,
  playerId: string,
  intl?: IntlShape,
) {
  return (
    competition.roster.find((player) => player.id === playerId)?.displayName ??
    (intl
      ? intl.formatMessage({ id: "competitions.playerFallback" })
      : "Player")
  );
}

export function gameResult(
  competition: Competition,
  game: CompetitionGame,
  intl?: IntlShape,
) {
  if (!intl) {
    switch (game.status) {
      case "finished":
        return `${displayName(competition, game.winnerId)} won`;
      case "abandoned":
        return "Abandoned";
      case "in_progress":
        return game.tied ? "Tied" : "In progress";
    }
  }
  switch (game.status) {
    case "finished":
      return intl.formatMessage(
        { id: "game.result.won" },
        { name: displayName(competition, game.winnerId, intl) },
      );
    case "abandoned":
      return intl.formatMessage({ id: "game.result.abandoned" });
    case "in_progress":
      return intl.formatMessage({
        id: game.tied ? "game.result.tied" : "game.result.inProgress",
      });
  }
}
