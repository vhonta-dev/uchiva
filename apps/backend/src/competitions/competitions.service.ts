import { randomInt, randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { publicPlayer } from "../players/player.view.ts";
import { PushService } from "../push/push.service.ts";
import {
  applyCorrection,
  correctionTargets,
  correctionView,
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
import type {
  CorrectionCommandRow,
  CorrectionOperation,
} from "./persistence/game-history.queries.ts";

function competitionView(row: CompetitionRow, roster: RosterRow[]) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    firstServeStrategy: row.first_serve_strategy,
    organizer: publicPlayer({
      id: row.organizer_id,
      display_name: row.organizer_name,
      avatar_key: row.organizer_avatar_key,
    }),
    roster: roster.map(publicPlayer),
    createdAt: row.created_at,
    endedAt: row.ended_at,
    status: row.ended_at === null ? "open" : "ended",
  };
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
  action: { kind: string; request_json: string },
  kind: CorrectionOperation["kind"],
  request: string,
) {
  if (action.kind !== kind || action.request_json !== request) {
    throw apiError(
      409,
      "CORRECTION_ACTION_CONFLICT",
      "This action ID was already used for a different request.",
    );
  }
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

  async detail(id: string, viewerId: string | null = null) {
    const { competition, roster, games, commands } = await this.dao.detail(
      id,
      viewerId,
    );
    const saved = requireCompetition(competition);
    const commandsByGame = Map.groupBy(commands, (command) => command.game_id);
    return {
      ...competitionView(saved, roster),
      revision: saved.revision,
      games: games.map((game) => ({
        ...gameView(game),
        ...(game.creator_id === viewerId && {
          history: correctionView(game, commandsByGame.get(game.id) ?? []),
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

  async scoreboard(
    actorId: string,
    competitionId: string,
    gameId: string,
    actionId?: string,
  ) {
    const detail = await this.dao.scoreboard(
      competitionId,
      gameId,
      actorId,
      actionId?.toLowerCase() ?? null,
    );
    const competition = requireCompetition(detail.competition);
    const game = requireGame(detail.game);
    const organizer = game.creator_id === actorId;
    if (
      !organizer &&
      actorId !== game.first_player_id &&
      actorId !== game.second_player_id
    ) {
      throw apiError(
        403,
        "NOT_GAME_PARTICIPANT",
        "Only the players can open this scoreboard on a watch.",
      );
    }

    const saved = gameView(game);
    const players = saved.players.map(({ id, score }) => ({
      id,
      score,
      name:
        detail.players.find((player) => player.id === id)?.display_name ?? "",
    }));
    const competitionOpen = competition.ended_at === null;
    const history = organizer
      ? correctionView(game, detail.commands)
      : undefined;
    const winner = players.find((player) => player.id === game.winner_id);
    const result = {
      in_progress: null,
      abandoned: "Game abandoned",
      finished: winner ? `${winner.name} wins` : "Game finished",
    }[game.status];
    const inProgress = competitionOpen && game.status === "in_progress";
    return {
      game: { accountId: actorId, competitionId, gameId },
      revision: competition.revision,
      competitionOpen,
      target: game.target,
      players,
      result,
      organizer,
      organizerId: game.creator_id,
      organizerName:
        detail.players.find((player) => player.id === game.creator_id)
          ?.display_name ?? "",
      canScore: organizer && inProgress,
      canTakeOver: !organizer && inProgress,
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
        detail.flags?.rematched === 0,
      canRematch:
        organizer &&
        (actorId === game.first_player_id ||
          actorId === game.second_player_id) &&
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
      ...(organizer &&
        detail.flags?.confirmed && {
          confirmedActionId: actionId?.toLowerCase(),
        }),
    };
  }

  async voiceGame(actorId: string, competitionId: string, gameId: string) {
    const detail = await this.dao.voiceDetail(competitionId, gameId, actorId);
    const active = requireCompetition(detail.competition);
    const game = requireGame(detail.game);
    requireGameOrganizer(game, actorId);
    const targets = game.corrections_locked
      ? undefined
      : correctionTargets(detail.commands);
    const pointTarget = (target: CorrectionCommandRow | undefined) =>
      target?.kind === "award_point" ? target.command_id : null;
    const undo = pointTarget(targets?.undo);
    const canScore = active.ended_at === null && game.status === "in_progress";
    if (active.ended_at !== null || (!canScore && !undo))
      throw apiError(
        409,
        "VOICE_GAME_UNAVAILABLE",
        "Voice scoring is unavailable for this game.",
      );
    return {
      canScore,
      historyVersion: game.history_version,
      players: detail.players.map(({ id, display_name, aliases }) => ({
        id,
        name: display_name,
        aliases: JSON.parse(aliases) as string[],
      })),
      undo,
    };
  }

  async create(
    organizerId: string,
    input: {
      name: string;
      playerIds: string[];
      firstServeStrategy?: FirstServeStrategy;
    },
  ) {
    const playerIds = input.playerIds.map((id) => id.toLowerCase());
    if (new Set(playerIds).size !== playerIds.length) {
      throw apiError(
        400,
        "INVALID_ROSTER",
        "Choose distinct players for the roster.",
      );
    }

    const id = randomUUID();
    const created = await this.dao.create(
      id,
      input.name,
      organizerId,
      new Date().toISOString(),
      playerIds,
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

  async createGame(
    creatorId: string,
    id: string,
    input: { firstPlayerId: string; secondPlayerId: string; target: number },
  ) {
    const { competition, roster } = await this.dao.findWithRoster(id);
    requireCompetition(competition);
    const firstId = input.firstPlayerId.toLowerCase();
    const secondId = input.secondPlayerId.toLowerCase();
    const rosterIds = new Set(roster.map((player) => player.id));
    if (
      firstId === secondId ||
      !rosterIds.has(firstId) ||
      !rosterIds.has(secondId) ||
      !rosterIds.has(creatorId) ||
      (creatorId !== firstId && creatorId !== secondId)
    ) {
      throw apiError(
        400,
        "INVALID_GAME_PLAYERS",
        "Choose yourself and one distinct player from the roster.",
      );
    }

    return this.insertGame(id, creatorId, firstId, secondId, input.target);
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
      const detail = await this.dao.rematchDetail(id, gameId, actionId);
      const competition = requireCompetition(detail.competition);
      const game = requireGame(detail.game);
      requireGameOrganizer(game, playerId);
      if (
        game.creator_id !== game.first_player_id &&
        game.creator_id !== game.second_player_id
      ) {
        throw apiError(
          409,
          "GAME_NOT_ELIGIBLE_FOR_REMATCH",
          "The game organizer must be a player in the game.",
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
        return { game, successor };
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
      return { game, successor };
    };
    const { game, successor } = await resolve();
    if (successor) return { body: gameView(successor), revision: undefined };
    const created = await this.dao.createGame({
      id: randomUUID(),
      competitionId: id,
      creatorId: playerId,
      firstId: game.first_player_id,
      secondId: game.second_player_id,
      target: game.target,
      createdAt: new Date().toISOString(),
      rematchOfId: game.id,
      randomFirstServerId:
        randomInt(2) === 0 ? game.first_player_id : game.second_player_id,
      rematchActionId: actionId,
      expectedHistoryVersion: expected,
    });
    if (created.game)
      return { body: gameView(created.game), revision: created.revision };
    const latest = await resolve();
    if (latest.successor)
      return { body: gameView(latest.successor), revision: undefined };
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
  ) {
    const { game, revision } = await this.dao.createGame({
      id: randomUUID(),
      competitionId,
      creatorId,
      firstId,
      secondId,
      target,
      createdAt: new Date().toISOString(),
      rematchOfId: null,
      randomFirstServerId: randomInt(2) === 0 ? firstId : secondId,
    });
    if (!game)
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    return { body: gameView(game), revision };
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
    return { body: saved, revision: result.revision };
  }

  async awardPoint(
    callerId: string,
    id: string,
    gameId: string,
    input: { playerId: string; actionId: string },
  ) {
    const { competition, game: found } = await this.dao.findWithGame(
      id,
      gameId,
    );
    requireCompetition(competition);
    const game = requireGame(found);
    const organizer = game.creator_id === callerId;
    if (
      !organizer &&
      callerId !== game.first_player_id &&
      callerId !== game.second_player_id
    ) {
      requireGameOrganizer(game, callerId);
    }
    const playerId = input.playerId.toLowerCase();
    const actionId = input.actionId.toLowerCase();
    if (
      playerId !== game.first_player_id &&
      playerId !== game.second_player_id
    ) {
      throw apiError(
        400,
        "INVALID_SCORING_PLAYER",
        "Choose a player in this game.",
      );
    }

    // A former scorer may resend a point whose first delivery committed
    // before another player took over. The saved action still counts.
    const { action, updated, applied, revision } = await this.dao.recordPoint({
      competitionId: id,
      gameId,
      actorId: callerId,
      playerId,
      actionId,
    });
    if (action?.actor_id !== callerId) {
      requireGameOrganizer(updated ?? game, callerId);
    }
    if (!action || !updated) {
      throw apiError(
        409,
        "GAME_NOT_IN_PROGRESS",
        "This game is no longer in progress.",
      );
    }
    if (
      action.kind !== "award_point" ||
      action.actor_id !== callerId ||
      action.request_json !== JSON.stringify({ playerId })
    ) {
      throw apiError(
        409,
        "POINT_ACTION_CONFLICT",
        "This point action was already used for a different player.",
      );
    }
    const saved = gameView(updated);
    if (applied && saved.switchHands) {
      this.push.notify(
        callerId === updated.first_player_id
          ? updated.second_player_id
          : updated.first_player_id,
        { kind: "switch_hands", competitionId: id, gameId },
      );
    }
    return { body: saved, revision };
  }

  async takeOverScoring(callerId: string, id: string, gameId: string) {
    const { competition, game, players, revision } =
      await this.dao.takeOverScoring(id, gameId, callerId);
    const savedCompetition = requireCompetition(competition);
    const saved = requireGame(game);
    if (
      callerId !== saved.first_player_id &&
      callerId !== saved.second_player_id
    ) {
      throw apiError(
        403,
        "NOT_GAME_PARTICIPANT",
        "Only the players can score this game.",
      );
    }
    if (savedCompetition.ended_at !== null) {
      throw apiError(409, "COMPETITION_ENDED", "The competition has ended.");
    }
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
    if (revision !== undefined) {
      const former =
        callerId === saved.first_player_id
          ? saved.second_player_id
          : saved.first_player_id;
      this.push.notify(former, {
        kind: "takeover",
        competitionId: id,
        gameId,
        scorerName:
          players.find((player) => player.id === callerId)?.display_name ?? "",
      });
    }
    return { body: gameView(saved), revision };
  }

  async correct(
    actorId: string,
    competitionId: string,
    gameId: string,
    kind: CorrectionOperation["kind"],
    input: { actionId: string; expectedSequence: number; targetId: string },
  ) {
    const operation = {
      actorId,
      competitionId,
      gameId,
      kind,
      actionId: input.actionId.toLowerCase(),
      targetId: input.targetId.toLowerCase(),
      expectedSequence: input.expectedSequence,
      occurredAt: new Date().toISOString(),
    };
    const request = JSON.stringify({
      expectedSequence: operation.expectedSequence,
      targetId: operation.targetId,
    });
    const saved = await this.dao.findCorrection(operation);
    requireCompetition(saved.competition);
    const game = requireGame(saved.game);
    requireGameOrganizer(game, actorId);
    if (saved.action) {
      requireMatchingCorrection(saved.action, kind, request);
      return {
        body: {
          ...gameView(game),
          history: correctionView(game, saved.commands),
        },
        revision: undefined,
      };
    }
    if (game.corrections_locked) {
      throw correctionLocked();
    }
    const target = correctionTargets(saved.commands)[kind];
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
    );
    const updated = requireGame(result.game);
    if (!result.action) {
      if (updated.corrections_locked) throw correctionLocked();
      throw staleCorrection();
    }
    requireMatchingCorrection(result.action, kind, request);
    const view = gameView(updated);
    // A redo restores a point, so it can reach a boundary again. An undo only
    // returns to a score the players have already acted on.
    if (kind === "redo" && result.revision !== undefined && view.switchHands) {
      this.push.notify(
        actorId === updated.first_player_id
          ? updated.second_player_id
          : updated.first_player_id,
        { kind: "switch_hands", competitionId, gameId },
      );
    }
    return {
      body: { ...view, history: correctionView(updated, result.commands) },
      revision: result.revision,
    };
  }

  async abandon(organizerId: string, id: string, gameId: string) {
    const competition = await this.dao.find(id);
    requireOrganizer(requireCompetition(competition), organizerId);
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
    if (abandoned || current.status === "abandoned") {
      return {
        body: gameView(current),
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
