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

export type CorrectionTargetsRow = {
  game_id: string;
  undo_command_id: string | null;
  undo_kind: "award_point" | "abandon" | null;
  undo_actor_id: string | null;
  undo_player_id: string | null;
  undo_player_name: string | null;
  redo_command_id: string | null;
  redo_kind: "award_point" | "abandon" | null;
  redo_actor_id: string | null;
  redo_undo_actor_id: string | null;
  redo_player_id: string | null;
  redo_player_name: string | null;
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
  predicate = sql`TRUE`,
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
  predicate = sql`TRUE`,
) {
  return sql`
    INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
    SELECT g.id, (
      SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
    ), ${randomUUID()}, ${operation.actionId}, ${operation.occurredAt}, ${kind}, ${payload}
    FROM available_competition_games AS g WHERE g.id = ${operation.gameId} AND ${predicate}`;
}

function terminalPayload(reason: "won" | "explicit" | "competition_ended") {
  return sql`json_build_object(
    'status', g.status, 'winnerId', g.winner_id, 'endedAt', g.ended_at, 'reason', ${reason}::text,
    'firstScore', g.first_score, 'secondScore', g.second_score, 'competitionId', g.competition_id
  )::text`;
}

function creationPayload() {
  return sql`json_build_object(
    'firstPlayerId', g.first_player_id, 'secondPlayerId', g.second_player_id, 'organizerId', g.creator_id,
    'target', g.target, 'firstScore', g.first_score, 'secondScore', g.second_score, 'rematchOfId', g.rematch_of_id,
    'firstServerId', g.first_server_id
  )::text`;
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
      sql`json_build_object('rematchId', ${childId}::text, 'expectedHistoryVersion', ${version}::bigint)::text`,
      sql`EXISTS (SELECT 1 FROM available_competition_games WHERE id = ${childId})`,
    ),
  rematchStarted: (operation: GameOperation, childId: string) =>
    appendEvent(
      operation,
      "rematch_started",
      sql`json_build_object('rematchId', ${childId}::text)::text`,
    ),
  award: (operation: PointOperation) =>
    insertCommand(
      { ...operation, kind: "award_point" },
      sql`${pointRequest(operation)}`,
      sql`g.competition_id = ${operation.competitionId}
        AND g.status = 'in_progress'
        AND g.scoring_mode_version = ${operation.modeVersion ?? 0}
        AND (
          (g.scoring_mode IN ('single', 'courtside') AND g.creator_id = ${operation.actorId})
          OR (
            g.scoring_mode = 'two-watch'
            AND ${operation.actorId} = ${operation.playerId}
            AND (SELECT max(sequence) FROM game_events WHERE game_id = g.id) = ${operation.expectedSequence ?? null}
          )
        )
        AND ${operation.playerId} IN (g.first_player_id, g.second_player_id)
        AND EXISTS (SELECT 1 FROM competitions WHERE id = g.competition_id AND ended_at IS NULL)`,
    ),
  pointAwardedWithRevision: (operation: PointOperation) => sql<{
    history_version: number;
    revision: number;
  }>`
    WITH inserted AS (
      INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
      SELECT g.id, (
        SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
      ), ${randomUUID()}, ${operation.actionId}, ${operation.occurredAt}, 'point_awarded',
        json_build_object('playerId', ${operation.playerId}::text)::text
      FROM available_competition_games AS g WHERE g.id = ${operation.gameId}
      RETURNING sequence
    )
    SELECT inserted.sequence AS history_version, c.revision
    FROM inserted
    JOIN competitions AS c ON c.id = ${operation.competitionId}`,
  finished: (operation: GameOperation) => sql<{ sequence: number }>`
    INSERT INTO game_events (game_id, sequence, event_id, command_id, occurred_at, kind, payload_json)
    SELECT g.id, (
      SELECT coalesce(max(sequence), 0) + 1 FROM game_events WHERE game_id = g.id
    ), ${randomUUID()}, ${operation.actionId}, ${operation.occurredAt}, 'finished', ${terminalPayload("won")}
    FROM available_competition_games AS g WHERE g.id = ${operation.gameId} AND g.status = 'finished'
    RETURNING sequence`,
  abandon: (operation: GameOperation) =>
    insertCommand({ ...operation, kind: "abandon" }, sql`'{}'`),
  abandoned: (operation: GameOperation) =>
    appendEvent(operation, "abandoned", terminalPayload("explicit")),
  endCompetition: (id: string, operation: Omit<GameOperation, "gameId">) => sql`
    INSERT INTO game_commands (game_id, command_id, kind, actor_id, request_json)
    SELECT id, ${operation.actionId}, 'end_competition', ${operation.actorId}, json_build_object('competitionId', ${id}::text)::text
    FROM available_competition_games WHERE competition_id = ${id} AND status = 'in_progress'`,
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
      AND (NOT ${reopens}::boolean OR NOT ${activeGameConflict(sql`g.first_player_id`, sql`g.second_player_id`, sql`g.id`)})
      AND (SELECT max(sequence) FROM game_events WHERE game_id = g.id) = ${operation.expectedSequence}
    ON CONFLICT (game_id, command_id) DO NOTHING`,
  corrected: (operation: CorrectionOperation) =>
    appendEvent(
      operation,
      operation.kind === "undo" ? "undone" : "redone",
      sql`json_build_object('targetCommandId', ${operation.targetId}::text)::text`,
    ),
  reopened: (operation: GameOperation) =>
    appendEvent(
      operation,
      "reopened",
      sql`json_build_object('firstScore', g.first_score, 'secondScore', g.second_score)::text`,
    ),
};

const correctionCommands = sql`
      SELECT c.game_id, c.command_id, c.kind, c.target_command_id, c.actor_id,
        recipient.member_id AS player_id,
        coalesce(recipient_player.display_name, recipient.guest_name) AS player_name,
        CASE WHEN c.kind = 'abandon' THEN e.occurred_at ELSE finished.occurred_at END AS ended_at
      FROM available_competition_games AS g
      JOIN game_commands AS c ON c.game_id = g.id
      JOIN game_events AS e ON e.game_id = c.game_id AND e.command_id = c.command_id
        AND e.kind = CASE c.kind
          WHEN 'award_point' THEN 'point_awarded' WHEN 'abandon' THEN 'abandoned'
          WHEN 'undo' THEN 'undone' WHEN 'redo' THEN 'redone'
        END
      LEFT JOIN competition_roster AS recipient
        ON recipient.competition_id = g.competition_id
        AND recipient.member_id::text = c.request_json::jsonb ->> 'playerId'
      LEFT JOIN players AS recipient_player ON recipient_player.id = recipient.player_id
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
  // Compact latest undo/redo pointers per unlocked game for competition detail
  // without sending or replaying full rally history over the wire.
  correctionTargets: (
    competitionId: string,
    viewerId: string | null,
  ) => sql<CorrectionTargetsRow>`
      SELECT
        g.id AS game_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN last_cmd.command_id
          ELSE replay.undo_command_id
        END AS undo_command_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN last_cmd.kind
          ELSE replay.undo_kind
        END AS undo_kind,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN last_cmd.actor_id
          ELSE replay.undo_actor_id
        END AS undo_actor_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN last_cmd.player_id
          ELSE replay.undo_player_id
        END AS undo_player_id,
        coalesce(undo_player.display_name, undo_roster.guest_name) AS undo_player_name,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_command_id
        END AS redo_command_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_kind
        END AS redo_kind,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_actor_id
        END AS redo_actor_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_undo_actor_id
        END AS redo_undo_actor_id,
        CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_player_id
        END AS redo_player_id,
        coalesce(redo_player.display_name, redo_roster.guest_name) AS redo_player_name
      FROM available_competition_games AS g
      LEFT JOIN LATERAL (
        SELECT e.command_id, e.kind
        FROM game_events AS e
        WHERE e.game_id = g.id
          AND e.kind IN ('point_awarded', 'abandoned', 'undone', 'redone')
        ORDER BY e.sequence DESC
        LIMIT 1
      ) AS last_corr ON TRUE
      LEFT JOIN LATERAL (
        SELECT c.command_id, c.kind, c.actor_id, c.request_json::jsonb ->> 'playerId' AS player_id
        FROM game_commands AS c
        WHERE last_corr.kind IN ('point_awarded', 'abandoned')
          AND c.game_id = g.id
          AND c.command_id = last_corr.command_id
      ) AS last_cmd ON TRUE
      LEFT JOIN LATERAL (
        WITH events AS (
          SELECT
            e.sequence,
            e.kind AS event_kind,
            c.command_id,
            c.kind AS command_kind,
            c.actor_id,
            coalesce(c.target_command_id, c.command_id) AS base_command_id,
            c.request_json
          FROM game_events AS e
          JOIN game_commands AS c ON c.game_id = e.game_id AND c.command_id = e.command_id
          WHERE last_corr.kind IN ('undone', 'redone')
            AND e.game_id = g.id
            AND e.kind IN ('point_awarded', 'abandoned', 'undone', 'redone')
        ),
        latest_per_base AS (
          SELECT DISTINCT ON (base_command_id)
            base_command_id,
            sequence AS last_sequence,
            event_kind AS last_event_kind,
            actor_id AS last_actor_id
          FROM events
          ORDER BY base_command_id, sequence DESC
        ),
        base_commands AS (
          SELECT
            e.command_id,
            e.command_kind AS kind,
            e.actor_id,
            e.sequence AS first_sequence,
            e.request_json::jsonb ->> 'playerId' AS player_id
          FROM events AS e
          WHERE e.event_kind IN ('point_awarded', 'abandoned')
        ),
        last_new AS (
          SELECT coalesce(max(first_sequence), 0) AS seq FROM base_commands
        ),
        top_undo AS (
          SELECT b.command_id, b.kind, b.actor_id, b.player_id
          FROM base_commands AS b
          JOIN latest_per_base AS l ON l.base_command_id = b.command_id
          WHERE l.last_event_kind <> 'undone'
          ORDER BY b.first_sequence DESC
          LIMIT 1
        ),
        top_redo AS (
          SELECT b.command_id, b.kind, b.actor_id, l.last_actor_id AS undo_actor_id, b.player_id
          FROM base_commands AS b
          JOIN latest_per_base AS l ON l.base_command_id = b.command_id
          CROSS JOIN last_new
          WHERE l.last_event_kind = 'undone' AND l.last_sequence > last_new.seq
          ORDER BY l.last_sequence DESC
          LIMIT 1
        )
        SELECT
          (SELECT command_id FROM top_undo) AS undo_command_id,
          (SELECT kind FROM top_undo) AS undo_kind,
          (SELECT actor_id FROM top_undo) AS undo_actor_id,
          (SELECT player_id FROM top_undo) AS undo_player_id,
          (SELECT command_id FROM top_redo) AS redo_command_id,
          (SELECT kind FROM top_redo) AS redo_kind,
          (SELECT actor_id FROM top_redo) AS redo_actor_id,
          (SELECT undo_actor_id FROM top_redo) AS redo_undo_actor_id,
          (SELECT player_id FROM top_redo) AS redo_player_id
        WHERE last_corr.kind IN ('undone', 'redone')
      ) AS replay ON TRUE
      LEFT JOIN competition_roster AS undo_roster
        ON undo_roster.competition_id = g.competition_id
        AND undo_roster.member_id::text = CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN last_cmd.player_id
          ELSE replay.undo_player_id
        END
      LEFT JOIN players AS undo_player ON undo_player.id = undo_roster.player_id
      LEFT JOIN competition_roster AS redo_roster
        ON redo_roster.competition_id = g.competition_id
        AND redo_roster.member_id::text = CASE
          WHEN last_corr.kind IN ('point_awarded', 'abandoned') THEN NULL
          ELSE replay.redo_player_id
        END
      LEFT JOIN players AS redo_player ON redo_player.id = redo_roster.player_id
      WHERE g.competition_id = ${competitionId}
        AND (g.creator_id = ${viewerId}
          OR (g.scoring_mode = 'two-watch' AND ${viewerId} IN (g.first_player_id, g.second_player_id)))
        AND NOT ${correctionsLocked}`,
  corrections: (
    competitionId: string,
    viewerId: string | null,
    gameId: string | null = null,
  ) => sql<CorrectionCommandRow>`
      ${correctionCommands}
      WHERE g.competition_id = ${competitionId}
        AND (g.creator_id = ${viewerId}
          OR (g.scoring_mode = 'two-watch' AND ${viewerId} IN (g.first_player_id, g.second_player_id)))
        AND (${gameId}::uuid IS NULL OR g.id = ${gameId}) AND NOT ${correctionsLocked}
      ORDER BY g.id, e.sequence`,
  rallyCommands: (
    competitionId: string,
    gameId: string,
  ) => sql<CorrectionCommandRow>`
      ${correctionCommands}
      WHERE g.competition_id = ${competitionId} AND g.id = ${gameId}
      ORDER BY e.sequence`,
};
