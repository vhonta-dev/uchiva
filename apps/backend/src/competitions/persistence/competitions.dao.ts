import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { sql } from "kysely";
import { enqueueAchievementRecalculation } from "../../achievements/persistence/achievements.dao.ts";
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
  type CompetitionViewer,
  visibleCompetition,
  visibleGame,
} from "./competition-visibility.queries.ts";
import { completedOpponents } from "./completed-opponents.queries.ts";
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
  created_at: string;
  ended_at: string | null;
};

export type RosterRole = "player" | "operator" | "guest";

type RosterRow = {
  competition_id: string;
  id: string;
  role: RosterRole;
  display_name: string;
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
  visible_rematch_of_id?: string | null;
};

export type GameProjection = Pick<
  CompetitionGameRow,
  "first_score" | "second_score" | "status" | "winner_id" | "ended_at"
>;

const competitionView = sql`
  SELECT s.*, p.display_name AS organizer_name
  FROM competitions AS s LEFT JOIN active_players AS p ON p.id = s.organizer_id`;

const rosterView = sql`
  SELECT r.competition_id, r.member_id AS id, r.role,
    coalesce(p.display_name, r.guest_name) AS display_name
  FROM competition_roster AS r LEFT JOIN active_players AS p ON p.id = r.player_id`;

const rosterVisible = sql`(r.role = 'guest' OR p.id IS NOT NULL)`;

const rosterOrder = sql`ORDER BY coalesce(p.display_name, r.guest_name), r.member_id`;

const pairHistory = (first: string, second: string) => sql`
  previous.competition_id = c.id
  AND least(previous.first_player_id, previous.second_player_id) = least(${first}::uuid, ${second}::uuid)
  AND greatest(previous.first_player_id, previous.second_player_id) = greatest(${first}::uuid, ${second}::uuid)
`;

const competitionQueries = {
  list: (viewer: CompetitionViewer) =>
    sql<CompetitionRow>`${competitionView} WHERE ${visibleCompetition(viewer)} ORDER BY s.created_at DESC, s.id`,
  find: (id: string, viewer?: CompetitionViewer) =>
    sql<CompetitionRow>`${competitionView} WHERE s.id = ${id}
      ${viewer ? sql`AND ${visibleCompetition(viewer)}` : sql``}`,
  listRoster: (viewer: CompetitionViewer) =>
    sql<RosterRow>`${rosterView} JOIN competitions AS s ON s.id = r.competition_id
      WHERE ${rosterVisible} AND ${visibleCompetition(viewer)} ${rosterOrder}`,
  revision: (id: string) => sql<{ revision: number }>`
    SELECT revision FROM competitions WHERE id = ${id}`,
  roster: (id: string) =>
    sql<RosterRow>`${rosterView} WHERE r.competition_id = ${id} AND ${rosterVisible} ${rosterOrder}`,
  games: (
    id: string,
    viewer: CompetitionViewer,
  ) => sql<CompetitionGameHistoryRow>`
    SELECT g.*, ${gameHistoryColumns}, (
      SELECT source.id FROM available_competition_games AS source
      WHERE source.id = g.rematch_of_id AND source.competition_id = g.competition_id
        AND ${visibleGame(viewer, "source")}
    ) AS visible_rematch_of_id
    FROM available_competition_games AS g
    WHERE g.competition_id = ${id} AND ${visibleGame(viewer, "g")}
    ORDER BY g.created_at DESC, g.id DESC`,
  visibleGameId: (
    competitionId: string,
    gameId: string,
    viewer: CompetitionViewer,
  ) => sql<{ id: string }>`
    SELECT g.id FROM available_competition_games AS g
    WHERE g.competition_id = ${competitionId} AND g.id = ${gameId} AND ${visibleGame(viewer, "g")}`,
  game: (competitionId: string, gameId: string) => sql<CompetitionGameRow>`
    SELECT * FROM available_competition_games WHERE competition_id = ${competitionId} AND id = ${gameId}`,
  gameWithHistory: (
    competitionId: string,
    gameId: string,
    viewer?: CompetitionViewer,
  ) => sql<CompetitionGameHistoryRow>`
    SELECT g.*, ${gameHistoryColumns} FROM available_competition_games AS g
    WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      ${viewer ? sql`AND ${visibleGame(viewer, "g")}` : sql``}`,
  gamePlayers: (competitionId: string, gameId: string) =>
    sql<{ id: string; display_name: string; is_guest: boolean }>`
      SELECT r.member_id AS id,
        coalesce(p.display_name, r.guest_name, '') AS display_name,
        (r.role = 'guest') AS is_guest
      FROM available_competition_games AS g
      JOIN competition_roster AS r
        ON r.competition_id = g.competition_id
        AND r.member_id IN (g.first_player_id, g.second_player_id)
      LEFT JOIN players AS p ON p.id = r.player_id
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      UNION
      SELECT p.id, p.display_name, false AS is_guest
      FROM available_competition_games AS g
      JOIN players AS p ON p.id = g.creator_id
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      ORDER BY display_name, id`,
  memberRole: (competitionId: string, playerId: string) =>
    sql<{ role: RosterRole }>`
      SELECT role FROM competition_roster
      WHERE competition_id = ${competitionId} AND player_id = ${playerId}`,
  registeredCompetitors: (competitionId: string, gameId: string) =>
    sql<{ id: string }>`
      SELECT r.player_id AS id
      FROM available_competition_games AS g
      JOIN competition_roster AS r
        ON r.competition_id = g.competition_id
        AND r.member_id IN (g.first_player_id, g.second_player_id)
        AND r.role IN ('player', 'operator')
        AND r.player_id IS NOT NULL
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}`,
  successor: (
    competitionId: string,
    sourceId: string,
    viewer?: CompetitionViewer,
  ) => sql<CompetitionGameHistoryRow & { source_version: number | null }>`
    SELECT g.*, ${gameHistoryColumns}, (
      SELECT sequence - 1 FROM game_events
      WHERE game_id = ${sourceId} AND kind = 'rematch_started'
        AND payload_json::jsonb ->> 'rematchId' = g.id::text
      ORDER BY sequence LIMIT 1
    ) AS source_version
    FROM available_competition_games AS g WHERE g.competition_id = ${competitionId} AND g.rematch_of_id = ${sourceId}
    ${viewer ? sql`AND ${visibleGame(viewer, "g")}` : sql``}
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
    registeredRoster: string,
    firstServeStrategy: FirstServeStrategy,
  ) => sql<{ id: string }>`
    INSERT INTO competitions (id, name, organizer_id, created_at, first_serve_strategy)
    SELECT ${id}, ${name}, ${organizerId}, ${createdAt}, ${firstServeStrategy}
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(${registeredRoster}::jsonb) AS member(value)
      WHERE NOT EXISTS (SELECT 1 FROM active_players WHERE id = member.value::uuid AND approval_status='approved')
    )
    RETURNING id`,
  addRegisteredRoster: (
    id: string,
    roster: string,
    role: "player" | "operator",
  ) => sql`
    INSERT INTO competition_roster (competition_id, member_id, player_id, role, guest_name)
    SELECT s.id, member.value::uuid, member.value::uuid, ${role}, NULL
    FROM competitions AS s CROSS JOIN jsonb_array_elements_text(${roster}::jsonb) AS member(value)
    WHERE s.id = ${id}`,
  addGuestRoster: (id: string, guests: string) => sql`
    INSERT INTO competition_roster (competition_id, member_id, player_id, role, guest_name)
    SELECT s.id, (guest.value ->> 'id')::uuid, NULL, 'guest', guest.value ->> 'name'
    FROM competitions AS s CROSS JOIN jsonb_array_elements(${guests}::jsonb) AS guest(value)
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
    creationActionId?: string | undefined;
  }) => sql<CompetitionGameRow>`
    INSERT INTO competition_games (
      id, competition_id, creator_id, first_player_id, second_player_id, target, created_at,
      rematch_of_id, created_revision, first_server_id, serve_revision, scoring_mode, scoring_mode_version,
      creation_action_id
    )
    SELECT ${game.id}, c.id, ${game.creatorId}, ${game.firstId}, ${game.secondId},
           ${game.target}, ${game.createdAt}, ${game.rematchOfId},
           CASE WHEN ${game.rematchOfId}::uuid IS NOT NULL THEN c.revision + 1 END,
           coalesce(CASE c.first_serve_strategy
             WHEN 'alternate' THEN (
               SELECT CASE previous.first_server_id WHEN ${game.firstId} THEN ${game.secondId}::uuid ELSE ${game.firstId}::uuid END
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
           CASE WHEN ${game.scoringMode} <> 'single' THEN 1 ELSE 0 END,
           ${game.creationActionId ?? null}::uuid
    FROM competitions AS c
    WHERE c.id = ${game.competitionId} AND c.ended_at IS NULL
      AND EXISTS (
        SELECT 1 FROM competition_roster
        WHERE competition_id = ${game.competitionId} AND member_id = ${game.firstId} AND role IN ('player', 'operator', 'guest')
      )
      AND EXISTS (
        SELECT 1 FROM competition_roster
        WHERE competition_id = ${game.competitionId} AND member_id = ${game.secondId} AND role IN ('player', 'operator', 'guest')
      )
      AND (
        (
          ${game.creatorId} IN (${game.firstId}, ${game.secondId})
          AND EXISTS (
            SELECT 1 FROM competition_roster
            WHERE competition_id = ${game.competitionId} AND player_id = ${game.creatorId} AND role = 'player'
          )
        )
        OR EXISTS (
          SELECT 1 FROM competition_roster
          WHERE competition_id = ${game.competitionId} AND player_id = ${game.creatorId} AND role = 'operator'
        )
      )
      AND (
        ${game.scoringMode} <> 'two-watch'
        OR (
          ${game.creatorId} IN (${game.firstId}, ${game.secondId})
          AND EXISTS (
            SELECT 1 FROM competition_roster
            WHERE competition_id = ${game.competitionId} AND member_id = ${game.firstId} AND role IN ('player', 'operator')
          )
          AND EXISTS (
            SELECT 1 FROM competition_roster
            WHERE competition_id = ${game.competitionId} AND member_id = ${game.secondId} AND role IN ('player', 'operator')
          )
        )
      )
      AND NOT ${activeGameConflict(game.firstId, game.secondId)}
      AND (
        ${game.rematchOfId}::uuid IS NULL OR EXISTS (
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
            AND (
              ${game.creatorId} IN (source.first_player_id, source.second_player_id)
              OR EXISTS (
                SELECT 1 FROM competition_roster
                WHERE competition_id = ${game.competitionId} AND player_id = ${game.creatorId} AND role = 'operator'
              )
            )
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
          AND (
            organizer_id = ${organizerId}
            OR ${organizerId} IN (competition_games.first_player_id, competition_games.second_player_id)
            OR competition_games.creator_id = ${organizerId}
          )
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
    sql<{ id: string; previous_creator_id: string }>`
    WITH prior AS (
      SELECT id, creator_id AS previous_creator_id
      FROM competition_games
      WHERE id = ${gameId} AND competition_id = ${competitionId}
        AND status = 'in_progress' AND creator_id <> ${playerId}
        AND scoring_mode IN ('single', 'courtside') AND scoring_mode_version = ${modeVersion}
        AND (
          ${playerId} IN (first_player_id, second_player_id)
          OR EXISTS (
            SELECT 1 FROM competition_roster
            WHERE competition_id = ${competitionId} AND player_id = ${playerId} AND role = 'operator'
          )
        )
        AND EXISTS (SELECT 1 FROM competitions WHERE id = ${competitionId} AND ended_at IS NULL)
    )
    UPDATE competition_games AS g
    SET creator_id = ${playerId},
      scoring_mode_version = g.scoring_mode_version + (g.scoring_mode_version > 0)::int
    FROM prior
    WHERE g.id = prior.id
    RETURNING g.id, prior.previous_creator_id`,
  advanceRevision: (competitionId: string) => sql`
    UPDATE competitions SET revision = revision + 1
    WHERE id = ${competitionId}`,
  inviteGamePlayers: (gameId: string) => sql`
    INSERT INTO game_invitations (id, game_id, recipient_id, created_at)
    SELECT gen_random_uuid(), g.id, r.player_id, g.created_at
    FROM available_competition_games AS g
    JOIN competition_roster AS r
      ON r.competition_id = g.competition_id
      AND r.member_id IN (g.first_player_id, g.second_player_id)
      AND r.role IN ('player', 'operator')
      AND r.player_id IS NOT NULL
      AND r.player_id <> g.creator_id
    WHERE g.id = ${gameId}`,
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
        winner_id = CASE WHEN outcome.won THEN ${point.playerId}::uuid END,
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

  rosterSuggestions(viewerId: string) {
    return this.database.query(
      sql<{ id: string; display_name: string }>`
        WITH opponents AS (${completedOpponents(viewerId)})
        SELECT p.id, p.display_name
        FROM opponents AS o JOIN active_players AS p ON p.id = o.id
        WHERE p.approval_status = 'approved' AND p.id <> ${viewerId}
        GROUP BY p.id, p.display_name
        ORDER BY count(*) DESC, max(o.created_at) DESC, p.id
        LIMIT 3
      `.compile(queries),
    );
  }

  async find(id: string, viewer?: CompetitionViewer) {
    const [competition] = await this.database.query(
      competitionQueries.find(id, viewer).compile(queries),
    );
    return competition;
  }

  async detail(id: string, viewer: CompetitionViewer) {
    const [[competition], roster, games, targets] = await this.database.batch([
      competitionQueries.find(id, viewer).compile(queries),
      competitionQueries.roster(id).compile(queries),
      competitionQueries.games(id, viewer).compile(queries),
      historyQueries.correctionTargets(id, viewer.playerId).compile(queries),
    ]);
    return { competition, roster, games, targets };
  }

  activeGames(playerId: string) {
    return this.database.query(
      activeGameQueries.forPlayer(playerId).compile(queries),
    );
  }

  async watchSetup(playerId: string, now: number) {
    const [competitions, roster, [readiness]] = await this.database.batch([
      sql<{
        id: string;
        name: string;
        viewer_role: "player" | "operator";
        last_target: 11 | 21 | null;
        last_opponent_id: string | null;
      }>`
        SELECT c.id, c.name, r.role AS viewer_role,
          (
            SELECT g.target FROM available_competition_games AS g
            WHERE g.competition_id = c.id
              AND ${playerId} IN (g.first_player_id, g.second_player_id)
            ORDER BY g.created_at DESC, g.id DESC LIMIT 1
          ) AS last_target,
          (
            SELECT CASE WHEN g.first_player_id = ${playerId} THEN g.second_player_id ELSE g.first_player_id END
            FROM available_competition_games AS g
            WHERE g.competition_id = c.id
              AND ${playerId} IN (g.first_player_id, g.second_player_id)
            ORDER BY g.created_at DESC, g.id DESC LIMIT 1
          ) AS last_opponent_id,
          coalesce((
            SELECT max(g.created_at) FROM available_competition_games AS g
            WHERE g.competition_id = c.id
          ), c.created_at) AS activity_at
        FROM competitions AS c
        JOIN competition_roster AS r
          ON r.competition_id = c.id AND r.player_id = ${playerId} AND r.role IN ('player', 'operator')
        WHERE c.ended_at IS NULL
        ORDER BY activity_at DESC, c.id
      `.compile(queries),
      sql<{
        competition_id: string;
        id: string;
        display_name: string;
        role: RosterRole;
        wins: number;
        in_active_game: boolean;
        watch_ready: boolean;
      }>`
        SELECT r.competition_id,
          r.member_id AS id,
          coalesce(p.display_name, r.guest_name, '') AS display_name,
          r.role,
          (
            SELECT count(*)::int FROM available_competition_games AS g
            WHERE g.competition_id = r.competition_id
              AND g.status = 'finished' AND g.winner_id = r.member_id
          ) AS wins,
          EXISTS (
            SELECT 1 FROM available_competition_games AS active
            JOIN competitions AS ac ON ac.id = active.competition_id
            WHERE active.status = 'in_progress' AND ac.ended_at IS NULL
              AND (active.first_player_id = r.member_id OR active.second_player_id = r.member_id)
          ) AS in_active_game,
          (
            r.role <> 'guest' AND EXISTS (
              SELECT 1 FROM application_sessions AS s
              JOIN watch_readiness AS wr ON wr.session_id = s.id
              WHERE s.player_id = r.player_id
                AND s.revoked_at IS NULL AND s.expires_at > ${now} AND wr.expires_at > ${now}
            )
          ) AS watch_ready
        FROM competition_roster AS r
        JOIN competitions AS c ON c.id = r.competition_id
        JOIN competition_roster AS viewer_r
          ON viewer_r.competition_id = c.id AND viewer_r.player_id = ${playerId} AND viewer_r.role IN ('player', 'operator')
        LEFT JOIN active_players AS p ON p.id = r.player_id
        WHERE c.ended_at IS NULL
          AND r.member_id <> ${playerId}
          AND (r.role = 'guest' OR p.id IS NOT NULL)
        ORDER BY r.competition_id, coalesce(p.display_name, r.guest_name), r.member_id
      `.compile(queries),
      sql<{ caller_ready: boolean }>`
        SELECT EXISTS (
          SELECT 1 FROM application_sessions AS s
          JOIN watch_readiness AS wr ON wr.session_id = s.id
          WHERE s.player_id = ${playerId}
            AND s.revoked_at IS NULL AND s.expires_at > ${now} AND wr.expires_at > ${now}
        ) AS caller_ready
      `.compile(queries),
    ]);
    return {
      competitions,
      roster,
      callerReady: readiness?.caller_ready === true,
    };
  }

  async scoreboard(
    competitionId: string,
    gameId: string,
    viewer: CompetitionViewer,
  ) {
    const actorId = viewer.playerId;
    const [
      [competition],
      [game],
      players,
      commands,
      [flags],
      recentActions,
      [successor],
      [member],
    ] = await this.database.batch([
      competitionQueries.find(competitionId).compile(queries),
      competitionQueries
        .gameWithHistory(competitionId, gameId, viewer)
        .compile(queries),
      competitionQueries.gamePlayers(competitionId, gameId).compile(queries),
      historyQueries
        .corrections(competitionId, actorId, gameId)
        .compile(queries),
      competitionQueries
        .scoreboardFlags(competitionId, gameId)
        .compile(queries),
      historyQueries.recentPoints(gameId).compile(queries),
      competitionQueries
        .successor(competitionId, gameId, viewer)
        .compile(queries),
      competitionQueries.memberRole(competitionId, actorId).compile(queries),
    ]);
    return {
      competition,
      game,
      players,
      commands,
      flags,
      recentActions,
      successor,
      memberRole: member?.role,
    };
  }

  async gameHistory(
    competitionId: string,
    gameId: string,
    viewer: CompetitionViewer,
  ) {
    const [[game], commands] = await this.database.batch([
      competitionQueries
        .gameWithHistory(competitionId, gameId, viewer)
        .compile(queries),
      historyQueries.rallyCommands(competitionId, gameId).compile(queries),
    ]);
    return { game, commands };
  }

  async canReadGame(
    competitionId: string,
    gameId: string,
    viewer: CompetitionViewer,
  ) {
    const [game] = await this.database.query(
      competitionQueries
        .visibleGameId(competitionId, gameId, viewer)
        .compile(queries),
    );
    return Boolean(game);
  }

  async list(viewer: CompetitionViewer) {
    const [competitions, roster] = await this.database.batch([
      competitionQueries.list(viewer).compile(queries),
      competitionQueries.listRoster(viewer).compile(queries),
    ]);
    return { competitions, roster };
  }

  async create(
    id: string,
    name: string,
    organizerId: string,
    createdAt: string,
    playerIds: string[],
    operatorIds: string[],
    guests: readonly { id: string; name: string }[],
    firstServeStrategy: FirstServeStrategy,
  ) {
    const registered = JSON.stringify([...playerIds, ...operatorIds]);
    const statements = [
      competitionQueries
        .create(
          id,
          name,
          organizerId,
          createdAt,
          registered,
          firstServeStrategy,
        )
        .compile(queries),
    ];
    if (playerIds.length > 0) {
      statements.push(
        competitionQueries
          .addRegisteredRoster(id, JSON.stringify(playerIds), "player")
          .compile(queries),
      );
    }
    if (operatorIds.length > 0) {
      statements.push(
        competitionQueries
          .addRegisteredRoster(id, JSON.stringify(operatorIds), "operator")
          .compile(queries),
      );
    }
    if (guests.length > 0) {
      statements.push(
        competitionQueries
          .addGuestRoster(id, JSON.stringify(guests))
          .compile(queries),
      );
    }
    const [createdRows] = await this.database.transactionBatch(statements);
    return (createdRows as { id: string }[] | undefined)?.[0];
  }

  async joinAsOperator(competitionId: string, viewer: CompetitionViewer) {
    const playerId = viewer.playerId;
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [competition],
        } = await competitionQueries
          .find(competitionId, viewer)
          .execute(transaction);
        if (!competition)
          return {
            competition: undefined,
            existingRole: undefined,
            joined: false,
          };
        const {
          rows: [existing],
        } = await competitionQueries
          .memberRole(competitionId, playerId)
          .execute(transaction);
        if (competition.ended_at !== null || existing?.role === "operator") {
          return { competition, existingRole: existing?.role, joined: false };
        }
        if (existing?.role === "player") {
          const { rows: updated } = await sql<{ member_id: string }>`
            UPDATE competition_roster
            SET role = 'operator'
            WHERE competition_id = ${competitionId}
              AND player_id = ${playerId}
              AND role = 'player'
              AND EXISTS (
                SELECT 1 FROM active_players WHERE id = ${playerId} AND approval_status = 'approved'
              )
            RETURNING member_id
          `.execute(transaction);
          if (updated.length === 1) {
            await orderedWrites
              .advanceRevision(competitionId)
              .execute(transaction);
            return { competition, existingRole: undefined, joined: true };
          }
          return { competition, existingRole: undefined, joined: false };
        }
        const { rows: inserted } = await sql<{ member_id: string }>`
        INSERT INTO competition_roster (competition_id, member_id, player_id, role, guest_name)
        SELECT ${competitionId}, ${playerId}, ${playerId}, 'operator', NULL
        WHERE EXISTS (
          SELECT 1 FROM active_players WHERE id = ${playerId} AND approval_status = 'approved'
        )
        RETURNING member_id
      `.execute(transaction);
        if (inserted.length === 1) {
          await orderedWrites
            .advanceRevision(competitionId)
            .execute(transaction);
          return { competition, existingRole: undefined, joined: true };
        }
        return { competition, existingRole: undefined, joined: false };
      },
    );
  }

  async leaveOperator(competitionId: string, viewer: CompetitionViewer) {
    const playerId = viewer.playerId;
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [competition],
        } = await competitionQueries
          .find(competitionId, viewer)
          .execute(transaction);
        if (!competition) {
          return {
            competition: undefined,
            existingRole: undefined,
            hasActiveGame: false,
            left: false,
          };
        }
        const {
          rows: [existing],
        } = await competitionQueries
          .memberRole(competitionId, playerId)
          .execute(transaction);
        if (competition.ended_at !== null || existing?.role !== "operator") {
          return {
            competition,
            existingRole: existing?.role,
            hasActiveGame: false,
            left: false,
          };
        }
        const {
          rows: [active],
        } = await sql<{ id: string }>`
        SELECT id FROM available_competition_games
        WHERE competition_id = ${competitionId}
          AND creator_id = ${playerId}
          AND ${playerId} NOT IN (first_player_id, second_player_id)
          AND status = 'in_progress'
        LIMIT 1
      `.execute(transaction);
        if (active) {
          return {
            competition,
            existingRole: existing.role,
            hasActiveGame: true,
            left: false,
          };
        }
        const {
          rows: [played],
        } = await sql<{ id: string }>`
        SELECT id FROM competition_games
        WHERE competition_id = ${competitionId}
          AND ${playerId} IN (first_player_id, second_player_id)
        LIMIT 1
      `.execute(transaction);
        if (played) {
          const { rows: demoted } = await sql<{ member_id: string }>`
          UPDATE competition_roster
          SET role = 'player'
          WHERE competition_id = ${competitionId}
            AND player_id = ${playerId}
            AND role = 'operator'
          RETURNING member_id
        `.execute(transaction);
          if (demoted.length === 1) {
            await orderedWrites
              .advanceRevision(competitionId)
              .execute(transaction);
            return {
              competition,
              existingRole: existing.role,
              hasActiveGame: false,
              left: true,
            };
          }
          return {
            competition,
            existingRole: existing.role,
            hasActiveGame: false,
            left: false,
          };
        }
        const { rows: deleted } = await sql<{ member_id: string }>`
        DELETE FROM competition_roster
        WHERE competition_id = ${competitionId}
          AND player_id = ${playerId}
          AND role = 'operator'
        RETURNING member_id
      `.execute(transaction);
        if (deleted.length === 1) {
          await orderedWrites
            .advanceRevision(competitionId)
            .execute(transaction);
          return {
            competition,
            existingRole: existing.role,
            hasActiveGame: false,
            left: true,
          };
        }
        return {
          competition,
          existingRole: existing.role,
          hasActiveGame: false,
          left: false,
        };
      },
    );
  }

  async addGuest(
    competitionId: string,
    organizerId: string,
    guestId: string,
    name: string,
  ) {
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [competition],
        } = await competitionQueries.find(competitionId).execute(transaction);
        if (
          !competition ||
          competition.ended_at !== null ||
          competition.organizer_id !== organizerId
        ) {
          return { competition, duplicate: false, added: false };
        }
        const {
          rows: [dup],
        } = await sql<{ member_id: string }>`
        SELECT member_id FROM competition_roster
        WHERE competition_id = ${competitionId}
          AND role = 'guest'
          AND lower(btrim(guest_name)) = lower(btrim(${name}))
        LIMIT 1
      `.execute(transaction);
        if (dup) {
          return { competition, duplicate: true, added: false };
        }
        await sql`
        INSERT INTO competition_roster (competition_id, member_id, player_id, role, guest_name)
        VALUES (${competitionId}, ${guestId}, NULL, 'guest', ${name})
      `.execute(transaction);
        await orderedWrites.advanceRevision(competitionId).execute(transaction);
        return { competition, duplicate: false, added: true };
      },
    );
  }

  async findWithRoster(id: string, viewer: CompetitionViewer) {
    const [[competition], roster] = await this.database.batch([
      competitionQueries.find(id, viewer).compile(queries),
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
        const { rows: registeredCompetitors } = await competitionQueries
          .registeredCompetitors(input.competitionId, input.gameId)
          .execute(transaction);
        return {
          action,
          competition,
          game,
          registeredCompetitorIds: registeredCompetitors.map((row) => row.id),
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

  async rematchDetail(
    id: string,
    gameId: string,
    actionId: string | undefined,
    viewer: CompetitionViewer,
  ) {
    const [[competition], [game], [successor], [command], [member]] =
      await this.database.batch([
        competitionQueries.find(id).compile(queries),
        competitionQueries.gameWithHistory(id, gameId, viewer).compile(queries),
        competitionQueries.successor(id, gameId, viewer).compile(queries),
        competitionQueries
          .rematchCommand(gameId, actionId ?? null)
          .compile(queries),
        competitionQueries.memberRole(id, viewer.playerId).compile(queries),
      ]);
    return { competition, game, successor, command, memberRole: member?.role };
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
        if (input.creationActionId) {
          const {
            rows: [existing],
          } = await sql<CompetitionGameHistoryRow>`
            SELECT g.*, ${gameHistoryColumns}
            FROM competition_games AS g
            WHERE g.competition_id = ${input.competitionId}
              AND g.creation_action_id = ${input.creationActionId}::uuid
            LIMIT 1
          `.execute(transaction);
          if (existing) {
            const {
              rows: [version],
            } = await competitionQueries
              .revision(input.competitionId)
              .execute(transaction);
            return {
              existing,
              game: undefined,
              conflict: false,
              revision: version?.revision,
            };
          }
        }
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
          existing: undefined,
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
    viewer: CompetitionViewer,
    endedAt: string,
  ) {
    const organizerId = viewer.playerId;
    const operation = {
      gameId,
      actionId: randomUUID(),
      actorId: organizerId,
      occurredAt: endedAt,
    };
    return this.database.writeCompetition(id, async (transaction) => {
      const {
        rows: [visible],
      } = await competitionQueries
        .visibleGameId(id, gameId, viewer)
        .execute(transaction);
      if (!visible)
        return {
          abandoned: undefined,
          current: undefined,
          revision: undefined,
        };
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
          const { rows: registeredCompetitors } = await competitionQueries
            .registeredCompetitors(point.competitionId, point.gameId)
            .execute(transaction);
          const registeredCompetitorIds = registeredCompetitors.map(
            (row) => row.id,
          );
          let achievementsQueued = false;
          if (
            updatedGame.status === "finished" &&
            registeredCompetitorIds.length > 0
          ) {
            await enqueueAchievementRecalculation(
              transaction,
              registeredCompetitorIds,
            );
            achievementsQueued = true;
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
            registeredCompetitorIds,
            achievementsQueued,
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
          registeredCompetitorIds: [] as string[],
          applied: false as const,
          revision: undefined,
        };
      },
    );
  }

  async takeOverScoring(
    competitionId: string,
    gameId: string,
    viewer: CompetitionViewer,
    modeVersion: number,
  ) {
    const playerId = viewer.playerId;
    return this.database.writeCompetition(
      competitionId,
      async (transaction) => {
        const {
          rows: [visible],
        } = await competitionQueries
          .visibleGameId(competitionId, gameId, viewer)
          .execute(transaction);
        if (!visible)
          return {
            competition: undefined,
            game: undefined,
            players: [],
            memberRole: undefined,
            previousCreatorId: undefined,
            revision: undefined,
          };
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
        const {
          rows: [member],
        } = await competitionQueries
          .memberRole(competitionId, playerId)
          .execute(transaction);
        return {
          competition,
          game,
          players,
          memberRole: member?.role,
          previousCreatorId: applied?.previous_creator_id,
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
      let touchedFinishedGame = false;
      if (recorded.numAffectedRows === 1n) {
        const {
          rows: [previousGame],
        } = await sql<{ status: CompetitionGameRow["status"] }>`
          SELECT status FROM competition_games WHERE id = ${gameId}::uuid
        `.execute(transaction);
        const {
          rows: [updatedGame],
        } = await orderedWrites
          .applyCorrection(gameId, projection)
          .execute(transaction);
        if (!updatedGame)
          throw new Error("A new correction must update its game");
        applied = true;
        touchedFinishedGame =
          previousGame?.status === "finished" ||
          updatedGame.status === "finished";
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
      const { rows: registeredCompetitors } = await competitionQueries
        .registeredCompetitors(competitionId, gameId)
        .execute(transaction);
      const registeredCompetitorIds = registeredCompetitors.map(
        (row) => row.id,
      );
      let achievementsQueued = false;
      if (touchedFinishedGame && registeredCompetitorIds.length > 0) {
        await enqueueAchievementRecalculation(
          transaction,
          registeredCompetitorIds,
        );
        achievementsQueued = true;
      }
      return {
        game,
        action,
        commands,
        registeredCompetitorIds,
        achievementsQueued,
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
