import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { Database } from "../../infrastructure/database/database.ts";
import { queries } from "../../infrastructure/database/schema.ts";
import {
  deleteGameMetrics,
  upsertGameMetrics,
} from "../../stats/game-metrics-persistence.ts";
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
  corrections_locked: boolean;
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
  AND least(previous.first_player_id, previous.second_player_id) = least(${first}::text, ${second}::text)
  AND greatest(previous.first_player_id, previous.second_player_id) = greatest(${first}::text, ${second}::text)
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
        AND payload_json::jsonb ->> 'rematchId' = g.id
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
    sql<{ rematched: boolean }>`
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
      SELECT 1 FROM jsonb_array_elements_text(${roster}::jsonb) AS member(value)
      WHERE NOT EXISTS (SELECT 1 FROM active_players WHERE id = member.value AND approval_status='approved')
    )
    RETURNING id`,
  addRoster: (id: string, roster: string) => sql`
    INSERT INTO competition_roster (competition_id, player_id)
    SELECT s.id, member.value
    FROM competitions AS s CROSS JOIN jsonb_array_elements_text(${roster}::jsonb) AS member(value)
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
           CASE WHEN ${game.rematchOfId}::text IS NOT NULL THEN c.revision + 1 END,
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
        ${game.rematchOfId}::text IS NULL OR EXISTS (
          SELECT 1 FROM available_competition_games AS source
          WHERE source.id = ${game.rematchOfId}
            AND source.competition_id = ${game.competitionId}
            AND source.creator_id = ${game.creatorId}
            AND source.status = 'finished' AND source.winner_id IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM available_competition_games AS child
              WHERE child.competition_id = source.competition_id AND child.rematch_of_id = source.id
            )
            AND (${game.expectedHistoryVersion ?? null}::bigint IS NULL OR ${game.expectedHistoryVersion ?? null} =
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
      AND game.dismissed_history_version IS DISTINCT FROM ${expectedHistoryVersion}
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
      scoring_mode_version = scoring_mode_version + (scoring_mode_version > 0)::int
    WHERE id = ${gameId} AND competition_id = ${competitionId}
      AND status = 'in_progress' AND creator_id <> ${playerId}
      AND scoring_mode = 'single' AND scoring_mode_version = ${modeVersion}
      AND ${playerId} IN (first_player_id, second_player_id)
      AND EXISTS (SELECT 1 FROM competitions WHERE id = ${competitionId} AND ended_at IS NULL)
    RETURNING id`,
  advanceRevision: (competitionId: string) => sql`
    UPDATE competitions SET revision = revision + 1
    WHERE id = ${competitionId}`,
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
  applyPoint: (point: PointOperation) => sql<CompetitionGameRow>`
    WITH scores AS (
      SELECT target, first_score + (first_player_id = ${point.playerId})::int AS first,
             second_score + (second_player_id = ${point.playerId})::int AS second
      FROM available_competition_games WHERE id = ${point.gameId}
    ), outcome AS (
      SELECT first, second, greatest(first, second) >= target AND abs(first - second) >= 2 AS won
      FROM scores
    )
    UPDATE competition_games
    SET first_score = outcome.first, second_score = outcome.second,
        status = CASE WHEN outcome.won THEN 'finished' ELSE 'in_progress' END,
        winner_id = CASE WHEN outcome.won THEN ${point.playerId} END,
        ended_at = CASE WHEN outcome.won THEN ${point.occurredAt} END
    FROM outcome
    WHERE id = ${point.gameId}
    RETURNING competition_games.*`,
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
  applyCorrection: (
    gameId: string,
    projection: GameProjection,
  ) => sql<CompetitionGameRow>`
    UPDATE competition_games SET first_score = ${projection.first_score},
      second_score = ${projection.second_score}, status = ${projection.status},
      winner_id = ${projection.winner_id}, ended_at = ${projection.ended_at}
    WHERE id = ${gameId}
    RETURNING *`,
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

  async revision(id: string) {
    const [row] = await this.database.query(
      competitionQueries.revision(id).compile(queries),
    );
    return row?.revision;
  }

  async detail(id: string, viewerId: string | null) {
    const [[competition], roster, games, targets] = await this.database.batch([
      competitionQueries.find(id).compile(queries),
      competitionQueries.roster(id).compile(queries),
      competitionQueries.games(id).compile(queries),
      historyQueries.correctionTargets(id, viewerId).compile(queries),
    ]);
    return { competition, roster, games, targets };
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
    const [[created]] = await this.database.transactionBatch([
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
    await this.database.transactionBatch([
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
    return this.database.writeCompetition(
      input.competitionId,
      async (transaction) => {
        const recorded = await scoringModeQueries
          .recordChange(input)
          .execute(transaction);
        let applied = false;
        if (recorded.numAffectedRows === 1n) {
          const result = await scoringModeQueries
            .applyChange(input)
            .execute(transaction);
          applied = result.rows.length === 1;
          if (applied)
            await orderedWrites
              .advanceRevision(input.competitionId)
              .execute(transaction);
        }
        const {
          rows: [action],
        } = await scoringModeQueries.action(input).execute(transaction);
        const {
          rows: [competition],
        } = await competitionQueries
          .find(input.competitionId)
          .execute(transaction);
        const {
          rows: [game],
        } = await competitionQueries
          .gameWithHistory(input.competitionId, input.gameId)
          .execute(transaction);
        return {
          action,
          competition,
          game,
          revision: applied ? competition?.revision : undefined,
        };
      },
    );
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
    return this.database.writeCompetitionWithPlayers(
      input.competitionId,
      [input.firstId, input.secondId],
      async (transaction) => {
        const {
          rows: [created],
        } = await competitionQueries.createGame(input).execute(transaction);
        if (created) {
          await orderedWrites.inviteGamePlayers(input.id).execute(transaction);
          await historyWrites
            .create(operation, input.rematchOfId ? "rematch" : "create")
            .execute(transaction);
          await historyWrites.created(operation).execute(transaction);
          if (input.rematchOfId) {
            const source = {
              ...operation,
              gameId: input.rematchOfId,
              actionId: input.rematchActionId ?? operation.actionId,
            };
            const started = await historyWrites
              .startRematch(
                source,
                input.id,
                input.expectedHistoryVersion ?? null,
              )
              .execute(transaction);
            if (started.numAffectedRows === 1n) {
              await historyWrites
                .rematchStarted(source, input.id)
                .execute(transaction);
            }
          }
        }
        const {
          rows: [version],
        } = await competitionQueries
          .revision(input.competitionId)
          .execute(transaction);
        const {
          rows: [game],
        } = await competitionQueries
          .gameWithHistory(input.competitionId, input.id)
          .execute(transaction);
        const {
          rows: [availability],
        } = await sql<{
          conflict: boolean;
        }>`SELECT ${activeGameConflict(input.firstId, input.secondId, input.id)} AS conflict`.execute(
          transaction,
        );
        return {
          game,
          conflict: availability?.conflict === true,
          revision: version?.revision,
        };
      },
    );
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
    return this.database.writeCompetition(id, async (transaction) => {
      const {
        rows: [abandoned],
      } = await competitionQueries
        .abandonGame(id, gameId, organizerId, endedAt)
        .execute(transaction);
      if (abandoned) {
        await historyWrites.abandon(operation).execute(transaction);
        await historyWrites.abandoned(operation).execute(transaction);
      }
      const {
        rows: [current],
      } = await competitionQueries
        .gameWithHistory(id, gameId)
        .execute(transaction);
      const {
        rows: [version],
      } = await competitionQueries.revision(id).execute(transaction);
      return { abandoned, current, revision: version?.revision };
    });
  }

  async recordPoint(input: Omit<PointOperation, "occurredAt">) {
    const point = { ...input, occurredAt: new Date().toISOString() };
    return this.database.writeCompetition(
      point.competitionId,
      async (transaction) => {
        const command = await historyWrites.award(point).execute(transaction);
        if (command.numAffectedRows === 1n) {
          const {
            rows: [updatedGame],
          } = await orderedWrites.applyPoint(point).execute(transaction);
          if (!updatedGame) throw new Error("A new point must update its game");
          const {
            rows: [awarded],
          } = await historyWrites
            .pointAwardedWithRevision(point)
            .execute(transaction);
          if (!awarded)
            throw new Error("A new point must append its point_awarded event");
          let historyVersion = awarded.history_version;
          if (updatedGame.status === "finished") {
            const {
              rows: [finished],
            } = await historyWrites.finished(point).execute(transaction);
            if (finished) historyVersion = finished.sequence;
            await upsertGameMetrics(transaction, updatedGame);
          }
          const updated: CompetitionGameHistoryRow = {
            ...updatedGame,
            history_version: historyVersion,
            corrections_locked: false,
          };
          return {
            competition: undefined as CompetitionRow | undefined,
            action: undefined,
            updated,
            applied: true as const,
            revision: awarded.revision,
          };
        }
        const {
          rows: [competition],
        } = await competitionQueries
          .find(point.competitionId)
          .execute(transaction);
        const {
          rows: [action],
        } = await historyQueries
          .command(point.gameId, point.actionId)
          .execute(transaction);
        const {
          rows: [updated],
        } = await competitionQueries
          .gameWithHistory(point.competitionId, point.gameId)
          .execute(transaction);
        return {
          competition,
          action,
          updated,
          applied: false as const,
          revision: undefined,
        };
      },
    );
  }

  async takeOverScoring(
    competitionId: string,
    gameId: string,
    playerId: string,
    modeVersion: number,
  ) {
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [applied],
        } = await orderedWrites
          .takeOverScoring(competitionId, gameId, playerId, modeVersion)
          .execute(transaction);
        if (applied)
          await orderedWrites
            .advanceRevision(competitionId)
            .execute(transaction);
        const {
          rows: [competition],
        } = await competitionQueries.find(competitionId).execute(transaction);
        const {
          rows: [game],
        } = await competitionQueries
          .gameWithHistory(competitionId, gameId)
          .execute(transaction);
        const { rows: players } = await competitionQueries
          .gamePlayers(competitionId, gameId)
          .execute(transaction);
        return {
          competition,
          game,
          players,
          revision: applied ? competition?.revision : undefined,
        };
      },
    );
  }

  async dismissGame(
    competitionId: string,
    gameId: string,
    organizerId: string,
    expectedHistoryVersion: number,
  ) {
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [applied],
        } = await orderedWrites
          .dismissGame(
            competitionId,
            gameId,
            organizerId,
            expectedHistoryVersion,
          )
          .execute(transaction);
        if (applied)
          await orderedWrites
            .advanceRevision(competitionId)
            .execute(transaction);
        const {
          rows: [competition],
        } = await competitionQueries.find(competitionId).execute(transaction);
        const {
          rows: [game],
        } = await competitionQueries
          .gameWithHistory(competitionId, gameId)
          .execute(transaction);
        return { competition, game, revision: applied?.dismissal_revision };
      },
    );
  }

  async closeCompetition(id: string, organizerId: string) {
    const operation = {
      actionId: randomUUID(),
      actorId: organizerId,
      occurredAt: new Date().toISOString(),
    };
    return this.database.writeCompetition(id, async (transaction) => {
      const {
        rows: [closed],
      } = await orderedWrites
        .end(id, organizerId, operation.occurredAt)
        .execute(transaction);
      if (!closed) return undefined;
      await historyWrites.endCompetition(id, operation).execute(transaction);
      await orderedWrites
        .abandonGames(id, operation.actionId, operation.occurredAt)
        .execute(transaction);
      await historyWrites.competitionEnded(id, operation).execute(transaction);
      const {
        rows: [version],
      } = await competitionQueries.revision(id).execute(transaction);
      return version?.revision;
    });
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
    playerIds: readonly [string, string],
  ) {
    const { competitionId, gameId, actorId, actionId } = operation;
    const run = async (
      transaction: Parameters<Parameters<Database["transaction"]>[0]>[0],
    ) => {
      const recorded = await historyWrites
        .correct(operation, request, outcome === "reopened")
        .execute(transaction);
      let applied = false;
      if (recorded.numAffectedRows === 1n) {
        const {
          rows: [updatedGame],
        } = await orderedWrites
          .applyCorrection(gameId, projection)
          .execute(transaction);
        if (!updatedGame)
          throw new Error("A new correction must update its game");
        applied = true;
        await historyWrites.corrected(operation).execute(transaction);
        if (outcome)
          await historyWrites[outcome](operation).execute(transaction);
        if (updatedGame.status === "finished") {
          await upsertGameMetrics(transaction, updatedGame);
        } else {
          await deleteGameMetrics(transaction, gameId);
        }
      }
      const {
        rows: [game],
      } = await competitionQueries
        .gameWithHistory(competitionId, gameId)
        .execute(transaction);
      const {
        rows: [version],
      } = await competitionQueries.revision(competitionId).execute(transaction);
      const {
        rows: [action],
      } = await historyQueries.command(gameId, actionId).execute(transaction);
      const { rows: commands } = await historyQueries
        .corrections(competitionId, actorId, gameId)
        .execute(transaction);
      const {
        rows: [availability],
      } = await sql<{
        conflict: boolean;
      }>`SELECT ${activeGameConflict(sql`g.first_player_id`, sql`g.second_player_id`, gameId)} AS conflict FROM available_competition_games AS g WHERE g.id = ${gameId}`.execute(
        transaction,
      );
      return {
        game,
        action,
        commands,
        conflict: outcome === "reopened" && availability?.conflict === true,
        revision: applied ? version?.revision : undefined,
        currentRevision: version?.revision,
      };
    };
    return outcome === "reopened"
      ? this.database.writeCompetitionWithPlayers(competitionId, playerIds, run)
      : this.database.writeCompetition(competitionId, run);
  }
}
