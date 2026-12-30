import assert from "node:assert/strict";
import test from "node:test";
import { apiError } from "../apps/backend/dist/api-errors.js";
import { correctionView } from "../apps/backend/dist/competitions/game-corrections.js";

test("apiError preserves status, code, legacy message, and optional messageKey/params", () => {
  const plain = apiError(
    409,
    "COMPETITION_ENDED",
    "The competition has ended.",
  );
  assert.equal(plain.getStatus(), 409);
  assert.deepEqual(plain.getResponse(), {
    code: "COMPETITION_ENDED",
    message: "The competition has ended.",
  });

  const keyed = apiError(
    400,
    "INVALID_ROSTER",
    "Choose at least two competitors for the roster.",
    { messageKey: "roster.min_competitors", params: { min: 2 } },
  );
  assert.equal(keyed.getStatus(), 400);
  assert.deepEqual(keyed.getResponse(), {
    code: "INVALID_ROSTER",
    message: "Choose at least two competitors for the roster.",
    messageKey: "roster.min_competitors",
    params: { min: 2 },
  });
});

test("correctionView includes structured kind and playerName alongside legacy label", () => {
  const game = {
    id: "game-1",
    creator_id: "p1",
    first_player_id: "p1",
    second_player_id: "p2",
    first_score: 1,
    second_score: 0,
    history_version: 1,
    corrections_locked: false,
    scoring_mode: "single",
  };
  const commands = [
    {
      command_id: "cmd-1",
      kind: "award_point",
      actor_id: "p1",
      player_id: "p1",
      player_name: "Maya",
      target_command_id: null,
      ended_at: null,
    },
  ];
  const view = correctionView(game, commands, "p1");
  assert.deepEqual(view, {
    version: 1,
    undo: {
      targetId: "cmd-1",
      kind: "award_point",
      playerName: "Maya",
      label: "Point for Maya",
    },
    redo: null,
  });

  const abandoned = correctionView(
    { ...game, history_version: 2 },
    [
      ...commands,
      {
        command_id: "cmd-2",
        kind: "abandon",
        actor_id: "p1",
        player_id: null,
        player_name: null,
        target_command_id: null,
        ended_at: "2026-12-30T12:00:00.000Z",
      },
    ],
    "p1",
  );
  assert.deepEqual(abandoned.undo, {
    targetId: "cmd-2",
    kind: "abandon",
    label: "Abandon game",
  });
});
