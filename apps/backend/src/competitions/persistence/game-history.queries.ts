import { randomUUID } from "node:crypto";
import { type RawBuilder, sql } from "kysely";
import { activeGameConflict } from "./active-games.queries.ts";

type CommandKind =
  | "create"
  | "award_point"
  | "abandon"
  | "end_competition"
  | "rematch"
  | "undo"
  | "redo";

type EventKind =
  | "created"
  | "point_awarded"
  | "finished"
  | "abandoned"
  | "rematch_started"
  | "undone"
  | "redone"
  | "reopened";

type GameOperation = {
  gameId: string;
  actionId: string;
  actorId: string;
  occurredAt: string;
};

export type PointOperation = GameOperation & {
  competitionId: string;
  playerId: string;
  modeVersion?: number | undefined;
  expectedSequence?: number | undefined;
};

export type CorrectionOperation = GameOperation & {
  competitionId: string;
  kind: "undo" | "redo";
  expectedSequence: number;
  targetId: string;
  modeVersion?: number | undefined;
};

export type CorrectionCommandRow = {
  game_id: string;
  command_id: string;
  kind: "award_point" | "abandon" | "undo" | "redo";
  actor_id: string | null;
  target_command_id: string | null;
  player_id: string | null;
  player_name: string | null;
  ended_at: string | null;
};

export function pointRequest({
  playerId,
  modeVersion,
  expectedSequence,
}: PointOperation | Omit<PointOperation, "occurredAt">) {
  return JSON.stringify({ playerId, modeVersion, expectedSequence });
}

const correctionsLocked = sql`(
  EXISTS (SELECT 1 FROM available_competition_games WHERE competition_id = g.competition_id AND rematch_of_id = g.id)
  OR EXISTS (SELECT 1 FROM competitions WHERE id = g.competition_id AND ended_at IS NOT NULL)
)`;

export const gameHistoryColumns = sql`
  (SELECT coalesce(max(sequence), 0) FROM game_events WHERE game_id = g.id) AS history_version,
  ${correctionsLocked} AS corrections_locked`;

function insertCommand(
  operation: GameOperation & { kind: CommandKind },
  request: RawBuilder<unknown>,
  predicate = sql`1`,
) {
  return sql`
    INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
    SELECT g.id, ${operation.actionId}, ${operation.kind}, ${operation.actorId}, ${request}
    FROM available_competition_games AS g WHERE g.id = ${operation.gameId} AND ${predicate}
    ON CONFLICT (game_id, command_id) DO NOTHING`;
}

function appendEvent(
  operation: GameOperation,
  kind: EventKind,
  payload: RawBuilder<unknown>,
  predicate = sql`1`,
) {
  return sql`
    INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
    SELECT g.id, (
      SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
    ), ${randomUUID()}, ${operation.actionId}, ${operation.occurredAt}, ${kind}, ${payload}
    FROM available_competition_games AS g WHERE g.id = ${operation.gameId} AND ${predicate}`;
}

function terminalPayload(reason: "won" | "explicit" | "competition_ended") {
  return sql`json_object(
    'status', g.status, 'winnerId', g.winner_id, 'endedAt', g.ended_at, 'reason', ${reason},
    'firstScore', g.first_score, 'secondScore', g.second_score, 'competitionId', g.competition_id
  )`;
}

function creationPayload() {
  return sql`json_object(
    'firstPlayerId', g.first_player_id, 'secondPlayerId', g.second_player_id, 'organizerId', g.creator_id,
    'target', g.target, 'firstScore', g.first_score, 'secondScore', g.second_score, 'rematchOfId', g.rematch_of_id,
    'firstServerId', g.first_server_id
  )`;
}

export const historyWrites = {
  create: (operation: GameOperation, kind: "create" | "rematch") =>
    insertCommand({ ...operation, kind }, creationPayload()),
  created: (operation: GameOperation) =>
    appendEvent(operation, "created", creationPayload()),
  startRematch: (
    operation: GameOperation,
    childId: string,
    version: number | null,
  ) =>
    insertCommand(
      { ...operation, kind: "rematch" },
      sql`json_object('rematchId', ${childId}, 'expectedHistoryVersion', ${version})`,
      sql`EXISTS (SELECT 1 FROM available_competition_games WHERE id = ${childId})`,
    ),
  rematchStarted: (operation: GameOperation, childId: string) =>
    appendEvent(
      operation,
      "rematch_started",
      sql`json_object('rematchId', ${childId})`,
      sql`changes() = 1`,
    ),
  award: (operation: PointOperation) =>
    insertCommand(
      { ...operation, kind: "award_point" },
      sql`${pointRequest(operation)}`,
      sql`g.competition_id = ${operation.competitionId}
        AND g.status = 'in_progress'
        AND g.scoring_mode_version = ${operation.modeVersion ?? 0}
        AND (
          (g.scoring_mode = 'single' AND g.creator_id = ${operation.actorId})
          OR (
            g.scoring_mode = 'two-watch'
            AND ${operation.actorId} = ${operation.playerId}
            AND (SELECT max(sequence) FROM game_events WHERE game_id = g.id) = ${operation.expectedSequence ?? null}
          )
        )
        AND ${operation.playerId} IN (g.first_player_id, g.second_player_id)
        AND EXISTS (SELECT 1 FROM competitions WHERE id = g.competition_id AND ended_at IS NULL)`,
    ),
  pointAwarded: (operation: PointOperation) =>
    appendEvent(
      operation,
      "point_awarded",
      sql`json_object('playerId', ${operation.playerId})`,
      sql`changes() = 1`,
    ),
  finished: (operation: GameOperation) =>
    appendEvent(
      operation,
      "finished",
      terminalPayload("won"),
      sql`changes() = 1 AND g.status = 'finished'`,
    ),
  abandon: (operation: GameOperation) =>
    insertCommand(
      { ...operation, kind: "abandon" },
      sql`'{}'`,
      sql`changes() = 1`,
    ),
  abandoned: (operation: GameOperation) =>
    appendEvent(
      operation,
      "abandoned",
      terminalPayload("explicit"),
      sql`changes() = 1`,
    ),
  endCompetition: (id: string, operation: Omit<GameOperation, "gameId">) => sql`
    INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
    SELECT id, ${operation.actionId}, 'end_competition', ${operation.actorId}, json_object('competitionId', ${id})
    FROM available_competition_games WHERE competition_id = ${id} AND status = 'in_progress' AND changes() = 1`,
  competitionEnded: (
    id: string,
    operation: Omit<GameOperation, "gameId">,
  ) => sql`
    INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
    SELECT g.id, (
      SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
    ), ${operation.actionId} || ':' || g.id, ${operation.actionId}, ${operation.occurredAt},
      'abandoned', ${terminalPayload("competition_ended")}
    FROM available_competition_games AS g JOIN game_commands AS c ON c.game_id = g.id
    WHERE g.competition_id = ${id} AND c.command_id = ${operation.actionId}`,
  correct: (
    operation: CorrectionOperation,
    request: string,
    reopens: boolean,
  ) => sql`
    INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json, target_command_id)
    SELECT g.id, ${operation.actionId}, ${operation.kind}, ${operation.actorId}, ${request}, ${operation.targetId}
    FROM available_competition_games AS g
    WHERE g.id = ${operation.gameId} AND g.competition_id = ${operation.competitionId}
      AND g.scoring_mode_version = ${operation.modeVersion ?? 0}
      AND (
        g.creator_id = ${operation.actorId}
        OR (g.scoring_mode = 'two-watch' AND ${operation.actorId} IN (g.first_player_id, g.second_player_id))
      )
      AND NOT ${correctionsLocked}
      AND (NOT ${reopens ? 1 : 0} OR NOT ${activeGameConflict(sql`g.first_player_id`, sql`g.second_player_id`, sql`g.id`)})
      AND (SELECT max(sequence) FROM game_events WHERE game_id = g.id) = ${operation.expectedSequence}
    ON CONFLICT (game_id, command_id) DO NOTHING`,
  corrected: (operation: CorrectionOperation) =>
    appendEvent(
      operation,
      operation.kind === "undo" ? "undone" : "redone",
      sql`json_object('targetCommandId', ${operation.targetId})`,
      sql`changes() = 1`,
    ),
  reopened: (operation: GameOperation) =>
    appendEvent(
      operation,
      "reopened",
      sql`json_object('firstScore', g.first_score, 'secondScore', g.second_score)`,
      sql`changes() = 1`,
    ),
};

const correctionCommands = sql`
      SELECT c.game_id, c.command_id, c.kind, c.target_command_id, c.actor_id,
        recipient.id AS player_id, recipient.display_name AS player_name,
        CASE WHEN c.kind = 'abandon' THEN e.occurred_at ELSE finished.occurred_at END AS ended_at
      FROM available_competition_games AS g
      JOIN game_commands AS c ON c.game_id = g.id
      JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
        AND e.kind = CASE c.kind
          WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
          WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
        END
      LEFT JOIN players AS recipient ON recipient.id = json_extract(c.request_json, '$.playerId')
      LEFT JOIN game_events AS finished ON finished.game_id = c.game_id AND finished.command_id = c.command_id
        AND finished.kind = 'finished' AND c.kind = 'award_point'`;

export const historyQueries = {
  command: (gameId: string, actionId: string) => sql<{
    kind: CommandKind;
    actor_id: string | null;
    request_json: string;
  }>`
    SELECT kind, actor_id, request_json FROM game_commands WHERE game_id = ${gameId} AND command_id = ${actionId}`,
  // Lets a client that lost a reply see which of its points were saved.
  recentPoints: (gameId: string) => sql<{ command_id: string }>`
    SELECT c.command_id FROM game_commands AS c
    JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
      AND e.kind = 'point_awarded'
    WHERE c.game_id = ${gameId} AND c.kind = 'award_point'
    ORDER BY e.sequence DESC LIMIT 16`,
  corrections: (
    competitionId: string,
    viewerId: string | null,
    gameId: string | null = null,
  ) => sql<CorrectionCommandRow>`
      ${correctionCommands}
      WHERE g.competition_id = ${competitionId}
        AND (g.creator_id = ${viewerId}
          OR (g.scoring_mode = 'two-watch' AND ${viewerId} IN (g.first_player_id, g.second_player_id)))
        AND (${gameId} IS NULL OR g.id = ${gameId}) AND NOT ${correctionsLocked}
      ORDER BY g.id, e.sequence`,
  rallyCommands: (
    competitionId: string,
    gameId: string,
  ) => sql<CorrectionCommandRow>`
      ${correctionCommands}
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      ORDER BY e.sequence`,
};
