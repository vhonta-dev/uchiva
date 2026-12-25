import { request } from "@/shared/api/request";
import type {
  Competition,
  CompetitionGame,
  CompetitionSummary,
  CorrectionAction,
  CorrectionDirection,
  FirstServeStrategy,
  PointAction,
  ScoringMode,
  ScoringModeAction,
} from "../model/competition";

export function fetchCompetitions(signal: AbortSignal) {
  return request<{ competitions: CompetitionSummary[] }>("competitions", {
    signal,
  });
}

export function fetchCompetition(id: string, signal: AbortSignal) {
  return request<Competition>(competitionPath(id), { signal });
}

export const competitionHref = (id: string) =>
  `/competitions/${encodeURIComponent(id)}`;

const competitionPath = (id: string) => competitionHref(id).slice(1);

export const competitionGameHref = (id: string, gameId: string) =>
  `${competitionHref(id)}/games/${encodeURIComponent(gameId)}`;

export function createCompetition(body: {
  name: string;
  playerIds: string[];
  operatorIds?: string[];
  guests?: { name: string }[];
  firstServeStrategy: FirstServeStrategy;
}) {
  return request<Competition>("competitions", { body });
}

export function joinAsOperator(id: string) {
  return request<Competition>(`${competitionPath(id)}/operators/join`, {
    body: {},
  });
}

export function leaveOperator(id: string) {
  return request<Competition>(`${competitionPath(id)}/operators/me`, {
    method: "DELETE",
  });
}

export function addCompetitionGuest(id: string, name: string) {
  return request<Competition>(`${competitionPath(id)}/guests`, {
    body: { name },
  });
}

export function createCompetitionGame(
  id: string,
  body: {
    firstPlayerId: string;
    secondPlayerId: string;
    target: 11 | 21;
    scoringMode: ScoringMode;
  },
) {
  return request<CompetitionGame>(`${competitionPath(id)}/games`, { body });
}

export function createRematch(
  id: string,
  gameId: string,
  body: { actionId: string; expectedHistoryVersion?: number | undefined },
) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/rematch`,
    { body },
  );
}

export function awardPoint(id: string, gameId: string, body: PointAction) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/points`,
    { body },
  );
}

export function correctGame(
  id: string,
  gameId: string,
  direction: CorrectionDirection,
  body: CorrectionAction,
) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/${direction}`,
    { body },
  );
}

export function endCompetition(id: string) {
  return request<Competition>(`${competitionPath(id)}/end`, { body: {} });
}

export function abandonGame(id: string, gameId: string) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/abandon`,
    { body: {} },
  );
}

export function takeOverScoring(
  id: string,
  gameId: string,
  modeVersion?: number,
) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/scorer`,
    { body: { modeVersion } },
  );
}

export function changeScoringMode(
  id: string,
  gameId: string,
  body: ScoringModeAction,
) {
  return request<CompetitionGame>(
    `${competitionGameHref(id, gameId).slice(1)}/scoring-mode`,
    { body },
  );
}
