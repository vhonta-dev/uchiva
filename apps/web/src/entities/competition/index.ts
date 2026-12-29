export {
  abandonGame,
  addCompetitionGuest,
  awardPoint,
  changeScoringMode,
  competitionGameHref,
  competitionHref,
  correctGame,
  createCompetition,
  createCompetitionGame,
  createRematch,
  endCompetition,
  joinAsOperator,
  leaveOperator,
  takeOverScoring,
} from "./api/competition.client";
export {
  CompetitionSnapshotPending,
  competitionDetailKey,
  competitionQuery,
  competitionsQuery,
  noteCompetitionRevision,
} from "./api/competition.queries";
export { dismissGame } from "./api/game-dismissal.client";
export { gameHistoryQuery } from "./api/game-history.queries";
export { rosterSuggestionsQuery } from "./api/roster-suggestions.queries";
export { watchReadinessQuery } from "./api/watch-readiness.queries";
export {
  type Competition,
  type CompetitionGame,
  type CorrectionAction,
  type CorrectionDirection,
  type CorrectionTarget,
  displayName,
  type FirstServeStrategy,
  firstServeOptions,
  gameResult,
  isCompetitor,
  type PointAction,
  type RosterMember,
  type RosterRole,
  rosterRole,
  type ScoringMode,
  type ScoringModeAction,
} from "./model/competition";
export {
  applyCompetitionWrite,
  refreshCompetition,
  scheduleCompetitionRefresh,
} from "./model/refresh";
export { ScoreProgression } from "./ui/score-progression";
