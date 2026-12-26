import { randomInt, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { publicPlayer } from "../players/player.view.ts";
import { PushService } from "../push/push.service.ts";
import { nowSeconds } from "../sessions/session-clock.ts";
import {
  applyCorrection,
  correctionTargets,
  correctionView,
  correctionViewFromTargets,
  rallyHistory,
} from "./game-corrections.ts";
import {
  type FirstServeStrategy,
  nextServerIsFirst,
  switchHands,
} from "./game-rules.ts";
import {
  type CompetitionGameHistoryRow,
  type CompetitionGameRow,
  type CompetitionRow,
  CompetitionsDao,
  type RosterRow,
} from "./persistence/competitions.dao.ts";
import {
  type CorrectionOperation,
  type PointOperation,
  pointRequest,
} from "./persistence/game-history.queries.ts";
import type { ScoringMode, ScoringModeAction } from "./scoring-mode.ts";

const watchReadinessSeconds = 15 * 60;

function competitionView(row: CompetitionRow, roster: RosterRow[]) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    firstServeStrategy: row.first_serve_strategy,
    organizer:
      row.organizer_id && row.organizer_name !== null
        ? publicPlayer({
            id: row.organizer_id,
            display_name: row.organizer_name,
            avatar_key: row.organizer_avatar_key,
          })
        : null,
    roster: roster.map((member) => ({
      ...publicPlayer(member),
      role: member.role,
    })),
    createdAt: row.created_at,
    endedAt: row.ended_at,
    status: row.ended_at === null ? "open" : "ended",
  };
}

function withCompetitionRevision<Game extends Record<string, unknown>>(
  body: Game,
  competitionRevision: number | undefined,
) {
  return competitionRevision === undefined
    ? body
    : { ...body, competitionRevision };
}

function gameView(game: CompetitionGameHistoryRow) {
  const tied =
    game.status === "in_progress" &&
    game.first_score > 0 &&
    game.first_score === game.second_score;
  const servingFirst =
    game.status === "in_progress" && game.first_server_id
      ? nextServerIsFirst(game.first_score, game.second_score, game.target)
      : null;
  const nextServerId =
    servingFirst === null
      ? null
      : servingFirst
        ? game.first_server_id
        : game.first_server_id === game.first_player_id
          ? game.second_player_id
          : game.first_player_id;
  return {
    id: game.id,
    ...(game.first_server_id && { firstServerId: game.first_server_id }),
    ...(nextServerId && { nextServerId }),
    competitionId: game.competition_id,
    creatorId: game.creator_id,
    createdAt: game.created_at,
    rematchOfId: game.rematch_of_id,
    createdRevision: game.created_revision,
    historyVersion: game.history_version,
    ...(game.scoring_mode_version > 0 && {
      scoringMode: game.scoring_mode,
      modeVersion: game.scoring_mode_version,
    }),
    ...(game.status === "finished" &&
      game.dismissed_history_version === game.history_version &&
      game.dismissal_revision !== null && {
        dismissalRevision: game.dismissal_revision,
      }),
    endedAt: game.ended_at,
    target: game.target,
    status: game.status,
    switchHands:
      game.status === "in_progress" &&
      switchHands(game.first_score, game.second_score, game.target),
    tied,
    winnerId: game.winner_id,
    players: [
      { id: game.first_player_id, score: game.first_score },
      { id: game.second_player_id, score: game.second_score },
    ],
  };
}

function requireCompetition(
  competition: CompetitionRow | undefined,
): CompetitionRow {
  if (!competition) {
    throw apiError(
      404,
      "COMPETITION_NOT_FOUND",
      "The competition does not exist.",
    );
  }
  return competition;
}

function requireGame<Game extends CompetitionGameRow>(game: Game | undefined) {
  if (!game) {
    throw apiError(
      404,
      "COMPETITION_GAME_NOT_FOUND",
      "The game does not exist in this competition.",
    );
  }
  return game;
}

function requireGameOrganizer(game: CompetitionGameRow, playerId: string) {
  if (game.creator_id !== playerId) {
    throw apiError(
      403,
      "NOT_GAME_ORGANIZER",
      "Only the game organizer can do this.",
    );
  }
}

function participates(game: CompetitionGameRow, playerId: string | null) {
  return (
    playerId === game.first_player_id || playerId === game.second_player_id
  );
}

function canCorrect(game: CompetitionGameRow, playerId: string | null) {
  return (
    game.creator_id === playerId ||
    (game.scoring_mode === "two-watch" && participates(game, playerId))
  );
}

function staleMode() {
  return apiError(
    409,
    "SCORING_MODE_CHANGED",
    "Scoring mode changed. Check the saved score.",
  );
}

function requireOrganizer(competition: CompetitionRow, playerId: string) {
  if (competition.organizer_id !== playerId) {
    throw apiError(
      403,
      "NOT_COMPETITION_ORGANIZER",
      "Only the organizer can do this.",
    );
  }
}

function requireMatchingCorrection(
  action: { actor_id: string | null; kind: string; request_json: string },
  operation: CorrectionOperation,
  request: string,
) {
  if (
    action.actor_id !== operation.actorId ||
    action.kind !== operation.kind ||
    action.request_json !== request
  ) {
    throw apiError(
      409,
      "CORRECTION_ACTION_CONFLICT",
      "This action ID was already used for a different request.",
    );
  }
}

function playerBusy() {
  return apiError(
    409,
    "PLAYER_ALREADY_IN_GAME",
    "A player already has a game in progress. Finish or abandon that game first.",
  );
}

function correctionLocked() {
  return apiError(
    409,
    "GAME_HISTORY_LOCKED",
    "This game is locked for corrections.",
  );
}

function staleCorrection() {
  return apiError(
    409,
    "STALE_GAME_HISTORY",
    "Refresh the game before correcting it.",
  );
}

@Injectable()
export class CompetitionsService {
  constructor(
    @Inject(CompetitionsDao) private readonly dao: CompetitionsDao,
    @Inject(PushService) private readonly push: PushService,
  ) {}

  async activeGames(actorId: string) {
    return { games: await this.dao.activeGames(actorId) };
  }

  async requireRevision(id: string) {
    const revision = await this.dao.revision(id);
    if (revision === undefined) {
      throw apiError(
        404,
        "COMPETITION_NOT_FOUND",
        "The competition does not exist.",
      );
    }
    return revision;
  }

  async detail(id: string, viewerId: string | null = null) {
    const { competition, roster, games, targets } = await this.dao.detail(
      id,
      viewerId,
    );
    const saved = requireCompetition(competition);
    const targetsByGame = new Map(targets.map((row) => [row.game_id, row]));
    return {
      ...competitionView(saved, roster),
      revision: saved.revision,
      games: games.map((game) => ({
        ...gameView(game),
        ...(viewerId &&
          canCorrect(game, viewerId) && {
            history: correctionViewFromTargets(
              game,
              targetsByGame.get(game.id),
              viewerId,
            ),
          }),
      })),
    };
  }

  async list() {
    const { competitions, roster } = await this.dao.list();
    const members = Map.groupBy(roster, (player) => player.competition_id);
    return {
      competitions: competitions.map((competition) =>
        competitionView(competition, members.get(competition.id) ?? []),
      ),
    };
  }

  async gameHistory(competitionId: string, gameId: string) {
    const { game, commands } = await this.dao.gameHistory(
      competitionId,
      gameId,
    );
    return rallyHistory(requireGame(game), commands);
  }

  async scoreboard(actorId: string, competitionId: string, gameId: string) {
    const detail = await this.dao.scoreboard(competitionId, gameId, actorId);
    const competition = requireCompetition(detail.competition);
    const game = requireGame(detail.game);
    const organizer = game.creator_id === actorId;
    const isParticipant = participates(game, actorId);
    const isRosterOperator = detail.memberRole === "operator";
    if (!organizer && !isParticipant && !isRosterOperator) {
      throw apiError(
        403,
        "NOT_GAME_PARTICIPANT",
        "Only the players or competition operators can open this scoreboard on a watch.",
      );
    }

    const saved = gameView(game);
    const players = saved.players.map(({ id, score }) => {
      const info = detail.players.find((player) => player.id === id);
      return {
        id,
        score,
        name: info?.display_name ?? "",
        isGuest: info?.is_guest === true,
      };
    });
    const viewerRole = isParticipant
      ? ("player" as const)
      : ("operator" as const);
    const hasGuest = players.some((player) => player.isGuest);
    const competitionOpen = competition.ended_at === null;
    const history = canCorrect(game, actorId)
      ? correctionView(game, detail.commands, actorId)
      : undefined;
    const winner = players.find((player) => player.id === game.winner_id);
    const result = {
      in_progress: null,
      abandoned: "Game abandoned",
      finished: winner ? `${winner.name} wins` : "Game finished",
    }[game.status];
    const inProgress = competitionOpen && game.status === "in_progress";
    const isCourtside = game.scoring_mode === "courtside";
    return {
      game: { accountId: actorId, competitionId, gameId },
      revision: competition.revision,
      competitionOpen,
      target: game.target,
      players,
      viewerRole,
      result,
      winnerId: game.winner_id,
      organizer,
      organizerId: game.creator_id,
      organizerName:
        detail.players.find((player) => player.id === game.creator_id)
          ?.display_name ?? "",
      canScore:
        inProgress &&
        !isCourtside &&
        (organizer || game.scoring_mode === "two-watch"),
      canAbandon:
        inProgress &&
        (isParticipant || organizer || competition.organizer_id === actorId),
      canTakeOver:
        !organizer &&
        inProgress &&
        game.scoring_mode === "single" &&
        (isParticipant || isRosterOperator),
      canChangeScoringMode:
        organizer &&
        inProgress &&
        !isCourtside &&
        viewerRole === "player" &&
        !hasGuest,
      scoringMode: game.scoring_mode,
      modeVersion: game.scoring_mode_version,
      recentActionIds: detail.recentActions.map(({ command_id }) => command_id),
      historyVersion: game.history_version,
      undo: history?.undo,
      redo: history?.redo,
      dismissalRevision: saved.dismissalRevision,
      canFinish:
        organizer &&
        game.status === "finished" &&
        game.winner_id !== null &&
        saved.dismissalRevision === undefined &&
        detail.flags?.rematched === false,
      canRematch:
        organizer &&
        (isParticipant || isRosterOperator) &&
        competitionOpen &&
        game.status === "finished" &&
        game.winner_id !== null &&
        !detail.successor,
      rematch: detail.successor
        ? {
            gameId: detail.successor.id,
            createdRevision: detail.successor.created_revision,
          }
        : undefined,
      switchHands: saved.switchHands,
      firstServerId: saved.firstServerId,
    };
  }

  async create(
    organizerId: string,
    input: {
      name: string;
      playerIds?: string[];
      operatorIds?: string[];
      guests?: { name: string }[];
      firstServeStrategy?: FirstServeStrategy;
    },
  ) {
    const playerIds = (input.playerIds ?? []).map((id) => id.toLowerCase());
    const operatorIds = (input.operatorIds ?? []).map((id) => id.toLowerCase());
    const guests = (input.guests ?? []).map((guest) => ({
      id: randomUUID(),
      name: guest.name.trim(),
    }));
    const competitorCount =
      playerIds.length + operatorIds.length + guests.length;
    if (competitorCount < 2) {
      throw apiError(
        400,
        "INVALID_ROSTER",
        "Choose at least two competitors for the roster.",
      );
    }
    const allRegisteredIds = [...playerIds, ...operatorIds];
    if (new Set(allRegisteredIds).size !== allRegisteredIds.length) {
      throw apiError(
        400,
        "INVALID_ROSTER",
        "Choose distinct players for the roster.",
      );
    }
    if (
      (operatorIds.length > 0 || guests.length > 0) &&
      !allRegisteredIds.includes(organizerId)
    ) {
      throw apiError(
        400,
        "INVALID_ROSTER",
        "Include yourself on the roster as a player or operator.",
      );
    }
    const guestNames = new Set<string>();
    for (const guest of guests) {
      const normalized = guest.name.toLowerCase();
      if (!guest.name || guestNames.has(normalized)) {
        throw apiError(
          400,
          "INVALID_ROSTER",
          "Guest names must be non-blank and unique within a competition.",
        );
      }
      guestNames.add(normalized);
    }

    const id = randomUUID();
    const created = await this.dao.create(
      id,
      input.name,
      organizerId,
      new Date().toISOString(),
      playerIds,
      operatorIds,
      guests,
      input.firstServeStrategy ?? "alternate",
    );
    if (!created) {
      throw apiError(
        400,
        "INVALID_ROSTER",
        "Choose registered players for the roster.",
      );
    }
    const { revision: _, ...body } = await this.detail(id);
    return body;
  }

  async joinAsOperator(actorId: string, competitionId: string) {
    const result = await this.dao.joinAsOperator(competitionId, actorId);
    const competition = requireCompetition(result.competition);
    if (competition.ended_at !== null) {
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
    if (result.existingRole) {
      throw apiError(
        409,
        "ALREADY_ON_ROSTER",
        "You are already an operator on this competition's roster.",
      );
    }
    if (!result.joined) {
      throw apiError(
        403,
        "REGISTRATION_REQUIRED",
        "An approved player account is required to join as an operator.",
      );
    }
    return this.detail(competitionId, actorId);
  }

  async leaveOperator(actorId: string, competitionId: string) {
    const result = await this.dao.leaveOperator(competitionId, actorId);
    const competition = requireCompetition(result.competition);
    if (competition.ended_at !== null) {
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
    if (result.existingRole !== "operator") {
      throw apiError(
        404,
        "NOT_COMPETITION_OPERATOR",
        "You are not an operator on this competition's roster.",
      );
    }
    if (result.hasActiveGame) {
      throw apiError(
        409,
        "OPERATOR_ACTIVE_GAME",
        "Finish, abandon, or hand off your live game before leaving the operator role.",
      );
    }
    return this.detail(competitionId, actorId);
  }

  async addGuest(organizerId: string, competitionId: string, rawName: string) {
    const name = rawName.trim();
    const result = await this.dao.addGuest(
      competitionId,
      organizerId,
      randomUUID(),
      name,
    );
    const competition = requireCompetition(result.competition);
    requireOrganizer(competition, organizerId);
    if (competition.ended_at !== null) {
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
    if (result.duplicate) {
      throw apiError(
        409,
        "DUPLICATE_GUEST_NAME",
        "A guest with this name is already on the roster.",
      );
    }
    return this.detail(competitionId, organizerId);
  }

  async createGame(
    creatorId: string,
    id: string,
    input: {
      firstPlayerId: string;
      secondPlayerId: string;
      target: number;
      scoringMode?: ScoringMode;
    },
  ) {
    const { firstId, secondId, canUseTwoWatch } = await this.gamePair(
      creatorId,
      id,
      input,
    );
    const scoringMode = input.scoringMode ?? "single";
    if (scoringMode === "two-watch" && !canUseTwoWatch) {
      throw apiError(
        400,
        "SCORING_MODE_UNAVAILABLE",
        "Two-watch scoring requires two registered players scoring their own game.",
      );
    }
    return this.insertGame(
      id,
      creatorId,
      firstId,
      secondId,
      input.target,
      scoringMode,
    );
  }

  async reportWatchReadiness(sessionId: string, ready: boolean) {
    const now = nowSeconds();
    await this.dao.reportWatchReadiness(
      sessionId,
      now,
      now + watchReadinessSeconds,
      ready,
    );
    return { ready };
  }

  async watchReadiness(
    actorId: string,
    id: string,
    input: { firstPlayerId: string; secondPlayerId: string },
  ) {
    const { firstId, secondId, canUseTwoWatch } = await this.gamePair(
      actorId,
      id,
      input,
    );
    if (!canUseTwoWatch) {
      return { bothReady: false };
    }
    return {
      bothReady: await this.dao.pairWatchReadiness(
        firstId,
        secondId,
        nowSeconds(),
      ),
    };
  }

  private async gamePair(
    creatorId: string,
    id: string,
    input: { firstPlayerId: string; secondPlayerId: string },
  ) {
    const { competition, roster } = await this.dao.findWithRoster(id);
    requireCompetition(competition);
    const firstId = input.firstPlayerId.toLowerCase();
    const secondId = input.secondPlayerId.toLowerCase();
    const byId = new Map(roster.map((member) => [member.id, member]));
    const first = byId.get(firstId);
    const second = byId.get(secondId);
    const creator = byId.get(creatorId);
    const isCompetitor = (member: RosterRow | undefined) =>
      member?.role === "player" ||
      member?.role === "operator" ||
      member?.role === "guest";
    const isRegistered = (member: RosterRow | undefined) =>
      member?.role === "player" || member?.role === "operator";
    const allowedStarter =
      creator?.role === "operator" ||
      (creator?.role === "player" &&
        (creatorId === firstId || creatorId === secondId));
    if (
      firstId === secondId ||
      !isCompetitor(first) ||
      !isCompetitor(second) ||
      !allowedStarter
    ) {
      throw apiError(
        400,
        "INVALID_GAME_PLAYERS",
        creator?.role === "operator"
          ? "Choose two distinct competitors from the roster."
          : "Choose yourself and one distinct competitor from the roster.",
      );
    }

    const canUseTwoWatch =
      (creatorId === firstId || creatorId === secondId) &&
      isRegistered(first) &&
      isRegistered(second);

    return { firstId, secondId, canUseTwoWatch };
  }

  async rematch(
    playerId: string,
    id: string,
    gameId: string,
    input: { actionId?: string; expectedHistoryVersion?: number },
  ) {
    const actionId = input.actionId?.toLowerCase();
    const expected = input.expectedHistoryVersion ?? undefined;
    const resolve = async () => {
      const detail = await this.dao.rematchDetail(
        id,
        gameId,
        actionId,
        playerId,
      );
      const competition = requireCompetition(detail.competition);
      const game = requireGame(detail.game);
      requireGameOrganizer(game, playerId);
      if (!participates(game, playerId) && detail.memberRole !== "operator") {
        throw apiError(
          409,
          "GAME_NOT_ELIGIBLE_FOR_REMATCH",
          "The game organizer must be a player or competition operator.",
        );
      }
      const { command, successor } = detail;
      if (command) {
        const payload = JSON.parse(command.request_json);
        if (
          command.kind !== "rematch" ||
          command.actor_id !== playerId ||
          payload.expectedHistoryVersion !== (expected ?? null) ||
          !successor ||
          payload.rematchId !== successor.id
        ) {
          throw apiError(
            409,
            "ACTION_ID_CONFLICT",
            "This action ID belongs to another request.",
          );
        }
        return { competition, game, successor };
      }
      if (
        competition.ended_at !== null &&
        !(
          successor &&
          expected !== undefined &&
          expected === successor.source_version
        )
      ) {
        throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
      }
      if (game.status !== "finished" || game.winner_id === null) {
        if (expected !== undefined)
          throw apiError(
            409,
            "STALE_GAME_HISTORY",
            "The result changed. Check the game before starting a rematch.",
          );
        throw apiError(
          409,
          "GAME_NOT_FINISHED",
          "Finish the game before starting a rematch.",
        );
      }
      if (
        expected !== undefined &&
        expected !==
          (successor ? successor.source_version : game.history_version)
      ) {
        throw apiError(
          409,
          "STALE_GAME_HISTORY",
          "The result changed. Check the game before starting a rematch.",
        );
      }
      return { competition, game, successor };
    };
    const { competition, game, successor } = await resolve();
    if (successor)
      return {
        body: withCompetitionRevision(
          gameView(successor),
          competition.revision,
        ),
        revision: undefined,
      };
    const created = await this.dao.createGame({
      id: randomUUID(),
      competitionId: id,
      creatorId: playerId,
      firstId: game.first_player_id,
      secondId: game.second_player_id,
      target: game.target,
      scoringMode: game.scoring_mode,
      createdAt: new Date().toISOString(),
      rematchOfId: game.id,
      randomFirstServerId:
        randomInt(2) === 0 ? game.first_player_id : game.second_player_id,
      rematchActionId: actionId,
      expectedHistoryVersion: expected,
    });
    if (created.game)
      return {
        body: withCompetitionRevision(gameView(created.game), created.revision),
        revision: created.revision,
      };
    const latest = await resolve();
    if (latest.successor)
      return {
        body: withCompetitionRevision(
          gameView(latest.successor),
          latest.competition.revision,
        ),
        revision: undefined,
      };
    if (created.conflict) throw playerBusy();
    throw apiError(
      409,
      "GAME_NOT_ELIGIBLE_FOR_REMATCH",
      "The game is no longer available for a rematch.",
    );
  }

  private async insertGame(
    competitionId: string,
    creatorId: string,
    firstId: string,
    secondId: string,
    target: number,
    scoringMode: ScoringMode,
  ) {
    const { game, conflict, revision } = await this.dao.createGame({
      id: randomUUID(),
      competitionId,
      creatorId,
      firstId,
      secondId,
      target,
      scoringMode,
      createdAt: new Date().toISOString(),
      rematchOfId: null,
      randomFirstServerId: randomInt(2) === 0 ? firstId : secondId,
    });
    if (!game) {
      if (conflict) throw playerBusy();
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
    return {
      body: withCompetitionRevision(gameView(game), revision),
      revision,
    };
  }

  async dismissGame(
    organizerId: string,
    competitionId: string,
    gameId: string,
    expectedHistoryVersion: number,
  ) {
    const result = await this.dao.dismissGame(
      competitionId,
      gameId,
      organizerId,
      expectedHistoryVersion,
    );
    requireCompetition(result.competition);
    const game = requireGame(result.game);
    requireGameOrganizer(game, organizerId);
    const saved = gameView(game);
    if (
      saved.historyVersion !== expectedHistoryVersion ||
      saved.dismissalRevision === undefined
    ) {
      throw apiError(
        409,
        "FINISH_UNAVAILABLE",
        "Refresh the game before finishing it.",
      );
    }
    return {
      body: withCompetitionRevision(
        saved,
        result.revision ?? result.competition?.revision,
      ),
      revision: result.revision,
    };
  }

  async awardPoint(
    callerId: string,
    id: string,
    gameId: string,
    input: {
      playerId: string;
      actionId: string;
      modeVersion?: number;
      expectedSequence?: number;
    },
  ) {
    const playerId = input.playerId.toLowerCase();
    const actionId = input.actionId.toLowerCase();
    // A former scorer may resend a point whose first delivery committed
    // before another player took over. The saved action still counts.
    const point: Omit<PointOperation, "occurredAt"> = {
      competitionId: id,
      gameId,
      actorId: callerId,
      playerId,
      actionId,
      modeVersion: input.modeVersion ?? undefined,
      expectedSequence: input.expectedSequence ?? undefined,
    };
    const {
      competition,
      action,
      updated,
      registeredCompetitorIds,
      applied,
      revision,
    } = await this.dao.recordPoint(point);
    if (applied) {
      const saved = gameView(updated);
      if (saved.switchHands) {
        for (const recipientId of registeredCompetitorIds) {
          if (recipientId !== callerId) {
            this.push.notify(recipientId, {
              kind: "switch_hands",
              competitionId: id,
              gameId,
            });
          }
        }
      }
      return { body: withCompetitionRevision(saved, revision), revision };
    }
    requireCompetition(competition);
    const current = requireGame(updated);
    const organizer = current.creator_id === callerId;
    if (
      !organizer &&
      callerId !== current.first_player_id &&
      callerId !== current.second_player_id
    ) {
      requireGameOrganizer(current, callerId);
    }
    if (
      playerId !== current.first_player_id &&
      playerId !== current.second_player_id
    ) {
      throw apiError(
        400,
        "INVALID_SCORING_PLAYER",
        "Choose a player in this game.",
      );
    }
    if (!action) {
      if (current.scoring_mode_version !== (point.modeVersion ?? 0))
        throw staleMode();
      if (
        current.scoring_mode === "single" ||
        current.scoring_mode === "courtside"
      )
        requireGameOrganizer(current, callerId);
      else if (callerId !== playerId) {
        throw apiError(
          403,
          "WATCH_OWN_POINT_ONLY",
          "You can only score your own points in this mode.",
        );
      } else if (current.history_version !== point.expectedSequence) {
        throw apiError(
          409,
          "RALLY_ALREADY_RECORDED",
          "The score changed. Check whether the rally was already recorded.",
        );
      }
      throw apiError(
        409,
        "GAME_NOT_IN_PROGRESS",
        "This game is no longer in progress.",
      );
    }
    if (
      action.kind !== "award_point" ||
      action.actor_id !== callerId ||
      action.request_json !== pointRequest(point)
    ) {
      throw apiError(
        409,
        "POINT_ACTION_CONFLICT",
        "This point action was already used for a different player.",
      );
    }
    return {
      body: withCompetitionRevision(gameView(current), competition?.revision),
      revision: undefined,
    };
  }

  async changeScoringMode(input: ScoringModeAction) {
    const result = await this.dao.changeScoringMode(input);
    requireCompetition(result.competition);
    const game = requireGame(result.game);
    if (!result.action) {
      requireGameOrganizer(game, input.actorId);
      if (
        input.mode === "two-watch" &&
        game.scoring_mode_version === input.modeVersion &&
        game.status === "in_progress" &&
        result.competition?.ended_at === null &&
        (result.registeredCompetitorIds.length < 2 ||
          !participates(game, game.creator_id))
      ) {
        throw apiError(
          400,
          "SCORING_MODE_UNAVAILABLE",
          "Two-watch scoring requires two registered players scoring their own game.",
        );
      }
      throw staleMode();
    }
    if (
      result.action.actor_id !== input.actorId ||
      result.action.mode !== input.mode ||
      result.action.expected_version !== input.modeVersion
    ) {
      throw apiError(
        409,
        "SCORING_MODE_ACTION_CONFLICT",
        "This action ID was already used for a different request.",
      );
    }
    return {
      body: withCompetitionRevision(
        gameView(game),
        result.revision ?? result.competition?.revision,
      ),
      revision: result.revision,
    };
  }

  async takeOverScoring(
    callerId: string,
    id: string,
    gameId: string,
    modeVersion = 0,
  ) {
    const {
      competition,
      game,
      players,
      memberRole,
      previousCreatorId,
      revision,
    } = await this.dao.takeOverScoring(id, gameId, callerId, modeVersion);
    const savedCompetition = requireCompetition(competition);
    const saved = requireGame(game);
    if (!participates(saved, callerId) && memberRole !== "operator") {
      throw apiError(
        403,
        "NOT_GAME_PARTICIPANT",
        "Only the players or competition operators can score this game.",
      );
    }
    if (savedCompetition.ended_at !== null) {
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
    if (
      (saved.scoring_mode !== "single" && saved.scoring_mode !== "courtside") ||
      (saved.creator_id !== callerId &&
        saved.scoring_mode_version !== modeVersion)
    )
      throw staleMode();
    if (
      saved.creator_id !== callerId ||
      (revision === undefined && saved.status !== "in_progress")
    ) {
      throw apiError(
        409,
        "GAME_NOT_IN_PROGRESS",
        "This game is no longer in progress.",
      );
    }
    if (revision !== undefined && previousCreatorId) {
      this.push.notify(previousCreatorId, {
        kind: "takeover",
        competitionId: id,
        gameId,
        scorerName:
          players.find((player) => player.id === callerId)?.display_name ?? "",
      });
    }
    return {
      body: withCompetitionRevision(
        gameView(saved),
        revision ?? savedCompetition.revision,
      ),
      revision,
    };
  }

  async correct(
    actorId: string,
    competitionId: string,
    gameId: string,
    kind: CorrectionOperation["kind"],
    input: {
      actionId: string;
      expectedSequence: number;
      targetId: string;
      modeVersion?: number;
    },
  ) {
    const operation = {
      actorId,
      competitionId,
      gameId,
      kind,
      actionId: input.actionId.toLowerCase(),
      targetId: input.targetId.toLowerCase(),
      expectedSequence: input.expectedSequence,
      modeVersion: input.modeVersion ?? undefined,
      occurredAt: new Date().toISOString(),
    };
    const request = JSON.stringify({
      expectedSequence: operation.expectedSequence,
      targetId: operation.targetId,
      modeVersion: operation.modeVersion,
    });
    const saved = await this.dao.findCorrection(operation);
    requireCompetition(saved.competition);
    const game = requireGame(saved.game);
    if (saved.action) {
      requireMatchingCorrection(saved.action, operation, request);
      return {
        body: withCompetitionRevision(
          {
            ...gameView(game),
            ...(canCorrect(game, actorId) && {
              history: correctionView(game, saved.commands, actorId),
            }),
          },
          saved.competition?.revision,
        ),
        revision: undefined,
      };
    }
    if (game.scoring_mode_version !== (operation.modeVersion ?? 0))
      throw staleMode();
    if (!canCorrect(game, actorId)) requireGameOrganizer(game, actorId);
    if (game.corrections_locked) {
      throw correctionLocked();
    }
    const target = correctionTargets(game, saved.commands, actorId)[kind];
    if (
      game.history_version !== operation.expectedSequence ||
      target?.command_id !== operation.targetId
    ) {
      throw staleCorrection();
    }

    const { projection, outcome } = applyCorrection(game, target, kind);
    const result = await this.dao.correctGame(
      operation,
      request,
      projection,
      outcome,
      [game.first_player_id, game.second_player_id],
    );
    const updated = requireGame(result.game);
    if (!result.action) {
      if (updated.scoring_mode_version !== (operation.modeVersion ?? 0))
        throw staleMode();
      if (updated.corrections_locked) throw correctionLocked();
      if (result.conflict) throw playerBusy();
      throw staleCorrection();
    }
    requireMatchingCorrection(result.action, operation, request);
    const view = gameView(updated);
    // A redo restores a point, so it can reach a boundary again. An undo only
    // returns to a score the players have already acted on.
    if (kind === "redo" && result.revision !== undefined && view.switchHands) {
      for (const recipientId of result.registeredCompetitorIds) {
        if (recipientId !== actorId) {
          this.push.notify(recipientId, {
            kind: "switch_hands",
            competitionId,
            gameId,
          });
        }
      }
    }
    return {
      body: withCompetitionRevision(
        {
          ...view,
          history: correctionView(updated, result.commands, actorId),
        },
        result.revision ?? result.currentRevision,
      ),
      revision: result.revision,
    };
  }

  async abandon(organizerId: string, id: string, gameId: string) {
    const competition = requireCompetition(await this.dao.find(id));
    const { abandoned, current, revision } = await this.dao.abandonGame(
      id,
      gameId,
      organizerId,
      new Date().toISOString(),
    );
    if (!current) {
      throw apiError(
        404,
        "COMPETITION_GAME_NOT_FOUND",
        "The game does not exist in this competition.",
      );
    }
    if (
      competition.organizer_id !== organizerId &&
      !participates(current, organizerId) &&
      current.creator_id !== organizerId
    ) {
      throw apiError(
        403,
        "NOT_GAME_PARTICIPANT",
        "Only the players, active scorer, or competition organizer can abandon this game.",
      );
    }
    if (abandoned || current.status === "abandoned") {
      return {
        body: withCompetitionRevision(
          gameView(current),
          revision ?? competition.revision,
        ),
        revision: abandoned ? revision : undefined,
      };
    }
    throw apiError(
      409,
      "GAME_NOT_IN_PROGRESS",
      "This game is no longer in progress.",
    );
  }

  async end(organizerId: string, id: string) {
    const competition = await this.dao.find(id);
    requireOrganizer(requireCompetition(competition), organizerId);
    const revision = await this.dao.closeCompetition(id, organizerId);
    const { revision: _, ...body } = await this.detail(id);
    return { body, revision };
  }
}
