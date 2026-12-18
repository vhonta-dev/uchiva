import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";
import type { FirstServeStrategy } from "../game-rules.ts";
import type { ScoringMode, ScoringModeAction } from "../scoring-mode.ts";
import {
  activeGameConflict,
  activeGameQueries,
} from "./active-games.queries.ts";
import {
  type CorrectionOperation,
  gameHistoryColumns,
  historyQueries,
  historyWrites,
  type PointOperation,
} from "./game-history.queries.ts";
import { scoringModeQueries } from "./scoring-mode.queries.ts";

type CompetitionRow = {
  id: string;
  name: string;
  revision: number;
  type: "free-form";
  first_serve_strategy: FirstServeStrategy;
  organizer_id: string | null;
  organizer_name: string | null;
  organizer_avatar_key: string | null;
  created_at: string;
  ended_at: string | null;
};

type RosterRow = {
  competition_id: string;
  id: string;
  display_name: string;
  avatar_key: string | null;
};

export type CompetitionGameRow = {
  id: string;
  competition_id: string;
  creator_id: string;
  first_player_id: string;
  second_player_id: string;
  target: 11 | 21;
  created_at: string;
  first_score: number;
  rematch_of_id: string | null;
  created_revision: number | null;
  first_server_id: string | null;
  serve_revision: number | null;
  second_score: number;
  status: "in_progress" | "finished" | "abandoned";
  winner_id: string | null;
  ended_at: string | null;
  dismissal_revision: number | null;
  dismissed_history_version: number | null;
  scoring_mode: ScoringMode;
  scoring_mode_version: number;
};

export type CompetitionGameHistoryRow = CompetitionGameRow & {
  history_version: number;
  corrections_locked: 0 | 1;
};

export type GameProjection = Pick<
  CompetitionGameRow,
  "first_score" | "second_score" | "status" | "winner_id" | "ended_at"
>;

const competitionView = sql`
  SELECT s.*, p.display_name AS organizer_name, p.avatar_key AS organizer_avatar_key
  FROM competitions AS s LEFT JOIN active_players AS p ON p.id = s.organizer_id`;

const rosterView = sql`
  SELECT r.competition_id, p.id, p.display_name, p.avatar_key
  FROM competition_roster AS r JOIN active_players AS p ON p.id = r.player_id`;

const rosterOrder = sql`ORDER BY p.display_name, p.id`;

const pairHistory = (first: string, second: string) => sql`
  previous.competition_id = c.id
  AND min(previous.first_player_id, previous.second_player_id) = min(${first}, ${second})
  AND max(previous.first_player_id, previous.second_player_id) = max(${first}, ${second})
`;

const competitionQueries = {
  list: () =>
    sql<CompetitionRow>`${competitionView} ORDER BY s.created_at DESC, s.id`,
  find: (id: string) =>
    sql<CompetitionRow>`${competitionView} WHERE s.id = ${id}`,
  listRoster: () => sql<RosterRow>`${rosterView} ${rosterOrder}`,
  revision: (id: string) => sql<{ revision: number }>`
    SELECT revision FROM competitions WHERE id = ${id}`,
  roster: (id: string) =>
    sql<RosterRow>`${rosterView} WHERE r.competition_id = ${id} ${rosterOrder}`,
  games: (id: string) => sql<CompetitionGameHistoryRow>`
    SELECT g.*, ${gameHistoryColumns} FROM available_competition_games AS g
    WHERE g.competition_id = ${id} ORDER BY g.created_at DESC, g.id DESC`,
  game: (competitionId: string, gameId: string) => sql<CompetitionGameRow>`
    SELECT * FROM available_competition_games WHERE competition_id = ${competitionId} AND id = ${gameId}`,
  gameWithHistory: (
    competitionId: string,
    gameId: string,
  ) => sql<CompetitionGameHistoryRow>`
    SELECT g.*, ${gameHistoryColumns} FROM available_competition_games AS g
    WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}`,
  gamePlayers: (competitionId: string, gameId: string) =>
    sql<{ id: string; display_name: string }>`
      SELECT p.id, p.display_name
      FROM available_competition_games AS g
      JOIN players AS p ON p.id IN (g.first_player_id, g.second_player_id)
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      ORDER BY p.display_name, p.id`,
  successor: (competitionId: string, sourceId: string) => sql<
    CompetitionGameHistoryRow & { source_version: number | null }
  >`
    SELECT g.*, ${gameHistoryColumns}, (
      SELECT sequence - 1 FROM game_events
      WHERE game_id = ${sourceId} AND kind = 'rematch_started'
        AND json_extract(payload_json, '$.rematchId') = g.id
      ORDER BY sequence LIMIT 1
    ) AS source_version
    FROM available_competition_games AS g WHERE g.competition_id = ${competitionId} AND g.rematch_of_id = ${sourceId}
    ORDER BY g.created_revision, g.id LIMIT 1`,
  rematchCommand: (gameId: string, actionId: string | null) => sql<{
    kind: string;
    actor_id: string | null;
    request_json: string;
  }>`
    SELECT kind, actor_id, request_json FROM game_commands WHERE game_id = ${gameId} AND command_id = ${actionId}`,
  scoreboardFlags: (competitionId: string, gameId: string) =>
    sql<{ rematched: 0 | 1 }>`
      SELECT
        EXISTS (SELECT 1 FROM available_competition_games WHERE competition_id = g.competition_id AND rematch_of_id = g.id) AS rematched
      FROM available_competition_games AS g WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}`,
  create: (
    id: string,
    name: string,
    organizerId: string,
    createdAt: string,
    roster: string,
    firstServeStrategy: FirstServeStrategy,
  ) => sql<{ id: string }>`
    INSERT INTO competitions (id, name, organizer_id, created_at, first_serve_strategy)
    SELECT ${id}, ${name}, ${organizerId}, ${createdAt}, ${firstServeStrategy}
    WHERE NOT EXISTS (
      SELECT 1 FROM json_each(${roster}) AS member
      WHERE NOT EXISTS (SELECT 1 FROM active_players WHERE id = member.value)
    )
    RETURNING id`,
  addRoster: (id: string, roster: string) => sql`
    INSERT INTO competition_roster (competition_id, player_id)
    SELECT s.id, member.value
    FROM competitions AS s CROSS JOIN json_each(${roster}) AS member
    WHERE s.id = ${id}`,
  createGame: (game: {
    id: string;
    competitionId: string;
    creatorId: string;
    firstId: string;
    secondId: string;
    target: number;
    createdAt: string;
    rematchOfId: string | null;
    randomFirstServerId: string;
    scoringMode: ScoringMode;
    rematchActionId?: string | undefined;
    expectedHistoryVersion?: number | undefined;
  }) => sql<CompetitionGameRow>`
    INSERT INTO competition_games (
      id, competition_id, creator_id, first_player_id, second_player_id, target, created_at,
      rematch_of_id, created_revision, first_server_id, serve_revision, scoring_mode, scoring_mode_version
    )
    SELECT ${game.id}, c.id, ${game.creatorId}, ${game.firstId}, ${game.secondId},
           ${game.target}, ${game.createdAt}, ${game.rematchOfId},
           CASE WHEN ${game.rematchOfId} IS NOT NULL THEN c.revision + 1 END,
           coalesce(CASE c.first_serve_strategy
             WHEN 'alternate' THEN (
               SELECT CASE previous.first_server_id WHEN ${game.firstId} THEN ${game.secondId} ELSE ${game.firstId} END
               FROM available_competition_games AS previous WHERE ${pairHistory(game.firstId, game.secondId)}
                 AND previous.first_server_id IS NOT NULL
               ORDER BY previous.serve_revision DESC LIMIT 1
             )
             WHEN 'previous-winner' THEN (
               SELECT previous.winner_id
               FROM available_competition_games AS previous WHERE ${pairHistory(game.firstId, game.secondId)}
                 AND previous.status = 'finished' AND previous.winner_id IS NOT NULL
               ORDER BY previous.ended_at DESC, previous.id DESC LIMIT 1
             )
           END, ${game.randomFirstServerId}),
           c.revision + 1, ${game.scoringMode},
           CASE WHEN ${game.scoringMode} = 'two-watch' THEN 1 ELSE 0 END
    FROM competitions AS c
    WHERE c.id = ${game.competitionId} AND c.ended_at IS NULL
      AND EXISTS (
        SELECT 1 FROM competition_roster
        WHERE competition_id = ${game.competitionId} AND player_id = ${game.creatorId}
      )
      AND ${game.creatorId} IN (${game.firstId}, ${game.secondId})
      AND NOT ${activeGameConflict(game.firstId, game.secondId)}
      AND (
        ${game.rematchOfId} IS NULL OR EXISTS (
          SELECT 1 FROM available_competition_games AS source
          WHERE source.id = ${game.rematchOfId}
            AND source.competition_id = ${game.competitionId}
            AND source.creator_id = ${game.creatorId}
            AND source.status = 'finished' AND source.winner_id IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM available_competition_games AS child
              WHERE child.competition_id = source.competition_id AND child.rematch_of_id = source.id
            )
            AND (${game.expectedHistoryVersion ?? null} IS NULL OR ${game.expectedHistoryVersion ?? null} =
              (SELECT coalesce(max(sequence), 0) FROM game_events WHERE game_id = source.id))
            AND NOT EXISTS (
              SELECT 1 FROM game_commands WHERE game_id = source.id AND command_id = ${game.rematchActionId ?? game.id}
            )
            AND ${game.creatorId} IN (source.first_player_id, source.second_player_id)
            AND source.first_player_id = ${game.firstId}
            AND source.second_player_id = ${game.secondId}
            AND source.target = ${game.target}
            AND source.scoring_mode = ${game.scoringMode}
        )
      )
    RETURNING *`,
  abandonGame: (
    id: string,
    gameId: string,
    organizerId: string,
    endedAt: string,
  ) => sql<CompetitionGameRow>`
    UPDATE competition_games SET status = 'abandoned', ended_at = ${endedAt}
    WHERE id = ${gameId} AND competition_id = ${id} AND status = 'in_progress'
      AND EXISTS (
        SELECT 1 FROM competitions WHERE id = ${id}
          AND ended_at IS NULL
          AND (organizer_id = ${organizerId} OR ${organizerId} IN (competition_games.first_player_id, competition_games.second_player_id))
          AND EXISTS (SELECT 1 FROM active_players WHERE id = ${organizerId})
      )
    RETURNING *`,
};

const orderedWrites = {
  dismissGame: (
    competitionId: string,
    gameId: string,
    organizerId: string,
    expectedHistoryVersion: number,
  ) => sql<{ dismissal_revision: number }>`
    UPDATE competition_games AS game
    SET dismissed_history_version = ${expectedHistoryVersion},
        dismissal_revision = (SELECT revision + 1 FROM competitions WHERE id = ${competitionId})
    WHERE game.id = ${gameId} AND game.competition_id = ${competitionId}
      AND game.creator_id = ${organizerId} AND game.status = 'finished' AND game.winner_id IS NOT NULL
      AND game.dismissed_history_version IS NOT ${expectedHistoryVersion}
      AND (SELECT max(sequence) FROM game_events WHERE game_id = game.id) = ${expectedHistoryVersion}
      AND NOT EXISTS (
        SELECT 1 FROM available_competition_games WHERE competition_id = ${competitionId} AND rematch_of_id = game.id
      )
    RETURNING dismissal_revision`,
  // Not a game-history command, so undo targets and game_commands kinds stay
  // as they are. Corrections, finish and rematch follow the new scorer.
  takeOverScoring: (
    competitionId: string,
    gameId: string,
    playerId: string,
    modeVersion: number,
  ) =>
    sql<{ id: string }>`
    UPDATE competition_games SET creator_id = ${playerId},
      scoring_mode_version = scoring_mode_version + (scoring_mode_version > 0)
    WHERE id = ${gameId} AND competition_id = ${competitionId}
      AND status = 'in_progress' AND creator_id <> ${playerId}
      AND scoring_mode = 'single' AND scoring_mode_version = ${modeVersion}
      AND ${playerId} IN (first_player_id, second_player_id)
      AND EXISTS (SELECT 1 FROM competitions WHERE id = ${competitionId} AND ended_at IS NULL)
    RETURNING id`,
  advanceRevision: (competitionId: string) => sql`
    UPDATE competitions SET revision = revision + 1
    WHERE id = ${competitionId} AND changes() = 1`,
  inviteGamePlayers: (gameId: string) => sql`
    INSERT INTO game_invitations (id, game_id, recipient_id, created_at)
    SELECT ${randomUUID()}, id, first_player_id, created_at
    FROM available_competition_games WHERE id = ${gameId}
      AND first_player_id <> creator_id
    UNION ALL
    SELECT ${randomUUID()}, id, second_player_id, created_at
    FROM available_competition_games WHERE id = ${gameId}
      AND second_player_id <> creator_id`,
  // The command insert is adjacent to the projection update so only a new
  // command may increment the score, even when identical requests race.
  applyPoint: (point: PointOperation) => sql<{ id: string }>`
    WITH scores AS (
      SELECT target, first_score + (first_player_id = ${point.playerId}) AS first,
             second_score + (second_player_id = ${point.playerId}) AS second
      FROM available_competition_games WHERE id = ${point.gameId}
    ), outcome AS (
      SELECT first, second, max(first, second) >= target AND abs(first - second) >= 2 AS won
      FROM scores
    )
    UPDATE competition_games
    SET first_score = outcome.first, second_score = outcome.second,
        status = CASE WHEN outcome.won THEN 'finished' ELSE 'in_progress' END,
        winner_id = CASE WHEN outcome.won THEN ${point.playerId} END,
        ended_at = CASE WHEN outcome.won THEN ${point.occurredAt} END
    FROM outcome
    WHERE id = ${point.gameId} AND changes() = 1
    RETURNING id`,
  end: (id: string, organizerId: string, endedAt: string) => sql`
    UPDATE competitions SET ended_at = ${endedAt}
    WHERE id = ${id} AND organizer_id = ${organizerId} AND ended_at IS NULL
          AND EXISTS (SELECT 1 FROM active_players WHERE id = ${organizerId})
    RETURNING id`,
  abandonGames: (id: string, actionId: string, endedAt: string) => sql`
    UPDATE competition_games SET status = 'abandoned', ended_at = ${endedAt}
    WHERE competition_id = ${id} AND EXISTS (
      SELECT 1 FROM game_commands
      WHERE game_id = competition_games.id AND command_id = ${actionId} AND kind = 'end_competition'
    )`,
  applyCorrection: (gameId: string, projection: GameProjection) => sql<{
    id: string;
  }>`
    UPDATE competition_games SET first_score = ${projection.first_score},
      second_score = ${projection.second_score}, status = ${projection.status},
      winner_id = ${projection.winner_id}, ended_at = ${projection.ended_at}
    WHERE id = ${gameId} AND changes() = 1
    RETURNING id`,
};

export type { CompetitionRow, RosterRow };

@Injectable()
export class CompetitionsDao {
  constructor(@Inject(Database) private readonly database: Database) {}

  async find(id: string) {
    const [competition] = await this.database.query(
      competitionQueries.find(id).compile(queries),
    );
    return competition;
  }

  async detail(id: string, viewerId: string | null) {
    const [[competition], roster, games, commands] = await this.database.batch([
      competitionQueries.find(id).compile(queries),
      competitionQueries.roster(id).compile(queries),
      competitionQueries.games(id).compile(queries),
      historyQueries.corrections(id, viewerId).compile(queries),
    ]);
    return { competition, roster, games, commands };
  }

  activeGames(playerId: string) {
    return this.database.query(
      activeGameQueries.forPlayer(playerId).compile(queries),
    );
  }

  async scoreboard(competitionId: string, gameId: string, actorId: string) {
    const [
      [competition],
      [game],
      players,
      commands,
      [flags],
      recentActions,
      [successor],
    ] = await this.database.batch([
      competitionQueries.find(competitionId).compile(queries),
      competitionQueries
        .gameWithHistory(competitionId, gameId)
        .compile(queries),
      competitionQueries.gamePlayers(competitionId, gameId).compile(queries),
      historyQueries
        .corrections(competitionId, actorId, gameId)
        .compile(queries),
      competitionQueries
        .scoreboardFlags(competitionId, gameId)
        .compile(queries),
      historyQueries.recentPoints(gameId).compile(queries),
      competitionQueries.successor(competitionId, gameId).compile(queries),
    ]);
    return {
      competition,
      game,
      players,
      commands,
      flags,
      recentActions,
      successor,
    };
  }

  async gameHistory(competitionId: string, gameId: string) {
    const [[game], commands] = await this.database.batch([
      competitionQueries
        .gameWithHistory(competitionId, gameId)
        .compile(queries),
      historyQueries.rallyCommands(competitionId, gameId).compile(queries),
    ]);
    return { game, commands };
  }

  async list() {
    const [competitions, roster] = await this.database.batch([
      competitionQueries.list().compile(queries),
      competitionQueries.listRoster().compile(queries),
    ]);
    return { competitions, roster };
  }

  async create(
    id: string,
    name: string,
    organizerId: string,
    createdAt: string,
    playerIds: string[],
    firstServeStrategy: FirstServeStrategy,
  ) {
    const roster = JSON.stringify(playerIds);
    const [[created]] = await this.database.batch([
      competitionQueries
        .create(id, name, organizerId, createdAt, roster, firstServeStrategy)
        .compile(queries),
      competitionQueries.addRoster(id, roster).compile(queries),
    ]);
    return created;
  }

  async findWithRoster(id: string) {
    const [[competition], roster] = await this.database.batch([
      competitionQueries.find(id).compile(queries),
      competitionQueries.roster(id).compile(queries),
    ]);
    return { competition, roster };
  }

  async reportWatchReadiness(
    sessionId: string,
    now: number,
    expiresAt: number,
    ready: boolean,
  ) {
    await this.database.batch([
      scoringModeQueries.clearExpiredReadiness(now).compile(queries),
      (ready
        ? scoringModeQueries.reportReadiness(sessionId, now, expiresAt)
        : scoringModeQueries.clearReadiness(sessionId)
      ).compile(queries),
    ]);
  }

  async pairWatchReadiness(first: string, second: string, now: number) {
    const [row] = await this.database.query(
      scoringModeQueries.readyPlayers(first, second, now).compile(queries),
    );
    return row?.count === 2;
  }

  async changeScoringMode(input: ScoringModeAction) {
    const [, [applied], , [action], [competition], [game]] =
      await this.database.batch([
        scoringModeQueries.recordChange(input).compile(queries),
        scoringModeQueries.applyChange(input).compile(queries),
        orderedWrites.advanceRevision(input.competitionId).compile(queries),
        scoringModeQueries.action(input).compile(queries),
        competitionQueries.find(input.competitionId).compile(queries),
        competitionQueries
          .gameWithHistory(input.competitionId, input.gameId)
          .compile(queries),
      ]);
    return {
      action,
      competition,
      game,
      revision: applied ? competition?.revision : undefined,
    };
  }

  async findWithGame(id: string, gameId: string) {
    const [[competition], [game]] = await this.database.batch([
      competitionQueries.find(id).compile(queries),
      competitionQueries.game(id, gameId).compile(queries),
    ]);
    return { competition, game };
  }

  async rematchDetail(id: string, gameId: string, actionId?: string) {
    const [[competition], [game], [successor], [command]] =
      await this.database.batch([
        competitionQueries.find(id).compile(queries),
        competitionQueries.gameWithHistory(id, gameId).compile(queries),
        competitionQueries.successor(id, gameId).compile(queries),
        competitionQueries
          .rematchCommand(gameId, actionId ?? null)
          .compile(queries),
      ]);
    return { competition, game, successor, command };
  }

  async createGame(input: Parameters<typeof competitionQueries.createGame>[0]) {
    const operation = {
      gameId: input.id,
      actionId: input.id,
      actorId: input.creatorId,
      occurredAt: input.createdAt,
    };
    const source = input.rematchOfId
      ? {
          ...operation,
          gameId: input.rematchOfId,
          actionId: input.rematchActionId ?? operation.actionId,
        }
      : null;
    const [, , , , [version], [game], [availability]] =
      await this.database.batch([
        competitionQueries.createGame(input).compile(queries),
        orderedWrites.inviteGamePlayers(input.id).compile(queries),
        historyWrites
          .create(operation, source ? "rematch" : "create")
          .compile(queries),
        historyWrites.created(operation).compile(queries),
        competitionQueries.revision(input.competitionId).compile(queries),
        competitionQueries
          .gameWithHistory(input.competitionId, input.id)
          .compile(queries),
        sql<{
          conflict: number;
        }>`SELECT ${activeGameConflict(input.firstId, input.secondId, input.id)} AS conflict`.compile(
          queries,
        ),
        ...(source
          ? [
              historyWrites
                .startRematch(
                  source,
                  input.id,
                  input.expectedHistoryVersion ?? null,
                )
                .compile(queries),
              historyWrites.rematchStarted(source, input.id).compile(queries),
            ]
          : []),
      ]);
    return {
      game,
      conflict: availability?.conflict === 1,
      revision: version?.revision,
    };
  }

  async abandonGame(
    id: string,
    gameId: string,
    organizerId: string,
    endedAt: string,
  ) {
    const operation = {
      gameId,
      actionId: randomUUID(),
      actorId: organizerId,
      occurredAt: endedAt,
    };
    const [[abandoned], , , [current], [version]] = await this.database.batch([
      competitionQueries
        .abandonGame(id, gameId, organizerId, endedAt)
        .compile(queries),
      historyWrites.abandon(operation).compile(queries),
      historyWrites.abandoned(operation).compile(queries),
      competitionQueries.gameWithHistory(id, gameId).compile(queries),
      competitionQueries.revision(id).compile(queries),
    ]);
    return { abandoned, current, revision: version?.revision };
  }

  async recordPoint(input: Omit<PointOperation, "occurredAt">) {
    const point = { ...input, occurredAt: new Date().toISOString() };
    const [, [applied], , , [action], [updated], [version]] =
      await this.database.batch([
        historyWrites.award(point).compile(queries),
        orderedWrites.applyPoint(point).compile(queries),
        historyWrites.pointAwarded(point).compile(queries),
        historyWrites.finished(point).compile(queries),
        historyQueries.command(point.gameId, point.actionId).compile(queries),
        competitionQueries
          .gameWithHistory(point.competitionId, point.gameId)
          .compile(queries),
        competitionQueries.revision(point.competitionId).compile(queries),
      ]);
    return {
      action,
      updated,
      applied: applied !== undefined,
      revision: applied ? version?.revision : undefined,
    };
  }

  async takeOverScoring(
    competitionId: string,
    gameId: string,
    playerId: string,
    modeVersion: number,
  ) {
    const [[applied], , [competition], [game], players] =
      await this.database.batch([
        orderedWrites
          .takeOverScoring(competitionId, gameId, playerId, modeVersion)
          .compile(queries),
        orderedWrites.advanceRevision(competitionId).compile(queries),
        competitionQueries.find(competitionId).compile(queries),
        competitionQueries
          .gameWithHistory(competitionId, gameId)
          .compile(queries),
        competitionQueries.gamePlayers(competitionId, gameId).compile(queries),
      ]);
    return {
      competition,
      game,
      players,
      revision: applied ? competition?.revision : undefined,
    };
  }

  async dismissGame(
    competitionId: string,
    gameId: string,
    organizerId: string,
    expectedHistoryVersion: number,
  ) {
    const [[applied], , [competition], [game]] = await this.database.batch([
      orderedWrites
        .dismissGame(competitionId, gameId, organizerId, expectedHistoryVersion)
        .compile(queries),
      orderedWrites.advanceRevision(competitionId).compile(queries),
      competitionQueries.find(competitionId).compile(queries),
      competitionQueries
        .gameWithHistory(competitionId, gameId)
        .compile(queries),
    ]);
    return { competition, game, revision: applied?.dismissal_revision };
  }

  async closeCompetition(id: string, organizerId: string) {
    const operation = {
      actionId: randomUUID(),
      actorId: organizerId,
      occurredAt: new Date().toISOString(),
    };
    const [[closed], , , , [version]] = await this.database.batch([
      orderedWrites.end(id, organizerId, operation.occurredAt).compile(queries),
      historyWrites.endCompetition(id, operation).compile(queries),
      orderedWrites
        .abandonGames(id, operation.actionId, operation.occurredAt)
        .compile(queries),
      historyWrites.competitionEnded(id, operation).compile(queries),
      competitionQueries.revision(id).compile(queries),
    ]);
    return closed ? version?.revision : undefined;
  }

  async findCorrection(operation: CorrectionOperation) {
    const { competitionId, gameId, actorId, actionId } = operation;
    const [[competition], [game], [action], commands] =
      await this.database.batch([
        competitionQueries.find(competitionId).compile(queries),
        competitionQueries
          .gameWithHistory(competitionId, gameId)
          .compile(queries),
        historyQueries.command(gameId, actionId).compile(queries),
        historyQueries
          .corrections(competitionId, actorId, gameId)
          .compile(queries),
      ]);
    return { competition, game, action, commands };
  }

  async correctGame(
    operation: CorrectionOperation,
    request: string,
    projection: GameProjection,
    outcome: "reopened" | "finished" | "abandoned" | null,
  ) {
    const { competitionId, gameId, actorId, actionId } = operation;
    const [
      ,
      [applied],
      ,
      ,
      [game],
      [version],
      [action],
      commands,
      [availability],
    ] = await this.database.batch([
      historyWrites
        .correct(operation, request, outcome === "reopened")
        .compile(queries),
      orderedWrites.applyCorrection(gameId, projection).compile(queries),
      historyWrites.corrected(operation).compile(queries),
      (outcome ? historyWrites[outcome](operation) : sql`SELECT 1`).compile(
        queries,
      ),
      competitionQueries
        .gameWithHistory(competitionId, gameId)
        .compile(queries),
      competitionQueries.revision(competitionId).compile(queries),
      historyQueries.command(gameId, actionId).compile(queries),
      historyQueries
        .corrections(competitionId, actorId, gameId)
        .compile(queries),
      sql<{
        conflict: number;
      }>`SELECT ${activeGameConflict(sql`g.first_player_id`, sql`g.second_player_id`, gameId)} AS conflict FROM available_competition_games AS g WHERE g.id = ${gameId}`.compile(
        queries,
      ),
    ]);
    return {
      game,
      action,
      commands,
      conflict: outcome === "reopened" && availability?.conflict === 1,
      revision: applied ? version?.revision : undefined,
    };
  }
}
