import type {
  CompetitionGameHistoryRow,
  GameProjection,
} from "./persistence/competitions.dao.ts";
import type {
  CorrectionCommandRow,
  CorrectionTargetsRow,
} from "./persistence/game-history.queries.ts";

export function replayCorrections<
  Command extends Pick<
    CorrectionCommandRow,
    "kind" | "command_id" | "target_command_id"
  >,
>(commands: readonly Command[]) {
  const applied: Command[] = [];
  const undone: { point: Command; undo: Command }[] = [];
  // Commands arrive in the order of their first recorded effect.
  for (const command of commands) {
    switch (command.kind) {
      case "award_point":
      case "abandon":
        applied.push(command);
        undone.length = 0;
        break;
      case "undo": {
        const target = applied.pop();
        if (!target || target.command_id !== command.target_command_id) {
          throw new Error("Invalid undo in game history");
        }
        undone.push({ point: target, undo: command });
        break;
      }
      case "redo": {
        const target = undone.pop();
        if (!target || target.point.command_id !== command.target_command_id) {
          throw new Error("Invalid redo in game history");
        }
        applied.push(target.point);
        break;
      }
    }
  }
  return { applied, undone };
}

export function correctionTargets(
  game: CompetitionGameHistoryRow,
  commands: readonly CorrectionCommandRow[],
  viewerId: string,
) {
  const { applied, undone } = replayCorrections(commands);
  const undo = applied.at(-1);
  const redo = undone.at(-1);
  if (game.creator_id === viewerId) return { undo, redo: redo?.point };
  return {
    undo:
      undo?.actor_id === viewerId && undo.player_id === viewerId
        ? undo
        : undefined,
    redo:
      redo?.undo.actor_id === viewerId &&
      redo.point.actor_id === viewerId &&
      redo.point.player_id === viewerId
        ? redo.point
        : undefined,
  };
}

export function rallyHistory(
  game: CompetitionGameHistoryRow,
  commands: readonly CorrectionCommandRow[],
) {
  const { applied } = replayCorrections(commands);
  const first = game.first_player_id;
  const second = game.second_player_id;
  let firstScore = 0;
  let secondScore = 0;
  const rallies = applied.flatMap((command) => {
    if (command.kind !== "award_point") return [];
    const playerId = command.player_id;
    if (playerId === first) firstScore++;
    else if (playerId === second) secondScore++;
    else throw new Error("Invalid scoring player in game history");
    return [
      { playerId, scores: { [first]: firstScore, [second]: secondScore } },
    ];
  });
  if (firstScore !== game.first_score || secondScore !== game.second_score) {
    throw new Error("Rally history disagrees with the saved score");
  }
  return { gameId: game.id, historyVersion: game.history_version, rallies };
}

function targetView(
  target:
    | Pick<
        CorrectionCommandRow,
        "command_id" | "kind" | "player_id" | "player_name"
      >
    | undefined,
  includePlayer: boolean,
) {
  if (!target) return null;
  return {
    targetId: target.command_id,
    kind: target.kind,
    ...(includePlayer && target.player_id && { playerId: target.player_id }),
    ...(target.kind === "award_point" && target.player_name
      ? { playerName: target.player_name }
      : {}),
    label:
      target.kind === "abandon"
        ? "Abandon game"
        : `Point for ${target.player_name}`,
  };
}

export function correctionView(
  game: CompetitionGameHistoryRow,
  commands: readonly CorrectionCommandRow[],
  viewerId: string,
) {
  const targets = game.corrections_locked
    ? { undo: undefined, redo: undefined }
    : correctionTargets(game, commands, viewerId);
  const includePlayer = game.scoring_mode === "two-watch";
  return {
    version: game.history_version,
    undo: targetView(targets.undo, includePlayer),
    redo: targetView(targets.redo, includePlayer),
  };
}

export function correctionViewFromTargets(
  game: CompetitionGameHistoryRow,
  row: CorrectionTargetsRow | undefined,
  viewerId: string,
) {
  if (game.corrections_locked || !row) {
    return {
      version: game.history_version,
      undo: null,
      redo: null,
    };
  }
  const undoTarget =
    row.undo_command_id &&
    row.undo_kind &&
    (game.creator_id === viewerId ||
      (row.undo_actor_id === viewerId && row.undo_player_id === viewerId))
      ? {
          command_id: row.undo_command_id,
          kind: row.undo_kind,
          player_id: row.undo_player_id,
          player_name: row.undo_player_name,
        }
      : undefined;
  const redoTarget =
    row.redo_command_id &&
    row.redo_kind &&
    (game.creator_id === viewerId ||
      (row.redo_undo_actor_id === viewerId &&
        row.redo_actor_id === viewerId &&
        row.redo_player_id === viewerId))
      ? {
          command_id: row.redo_command_id,
          kind: row.redo_kind,
          player_id: row.redo_player_id,
          player_name: row.redo_player_name,
        }
      : undefined;
  const includePlayer = game.scoring_mode === "two-watch";
  return {
    version: game.history_version,
    undo: targetView(undoTarget, includePlayer),
    redo: targetView(redoTarget, includePlayer),
  };
}

export function applyCorrection(
  game: CompetitionGameHistoryRow,
  target: CorrectionCommandRow,
  kind: "undo" | "redo",
) {
  const undo = kind === "undo";
  const delta = undo ? -1 : 1;
  const endedAt = undo ? null : target.ended_at;
  const projection: GameProjection = {
    first_score:
      game.first_score +
      (target.player_id === game.first_player_id ? delta : 0),
    second_score:
      game.second_score +
      (target.player_id === game.second_player_id ? delta : 0),
    status: endedAt
      ? target.kind === "abandon"
        ? "abandoned"
        : "finished"
      : "in_progress",
    winner_id: endedAt ? target.player_id : null,
    ended_at: endedAt,
  };
  const outcome =
    projection.status === game.status
      ? null
      : projection.status === "in_progress"
        ? "reopened"
        : projection.status;
  return { projection, outcome } as const;
}
