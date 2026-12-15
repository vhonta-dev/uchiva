import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  gameOutcome,
  nextServerIsFirst,
  switchHands,
} from "../apps/backend/src/competitions/game-rules.ts";

const cases = JSON.parse(
  await readFile(new URL("./fixtures/switch-hands.json", import.meta.url)),
);

test("the switch-hands rule matches the shared fixture", () => {
  for (const { first, second, target, ...expected } of cases) {
    assert.deepEqual(
      {
        switchHands: switchHands(first, second, target),
        outcome: gameOutcome(first, second, target),
        nextServerIsFirst: nextServerIsFirst(first, second, target),
      },
      expected,
      `${first}-${second} to ${target}`,
    );
  }
});
