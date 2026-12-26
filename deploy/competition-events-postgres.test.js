import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { CompetitionEventsService } from "../apps/backend/dist/competitions/competition-events.service.js";
import { postgresTestDatabase } from "./postgres.test-support.js";

class Stream extends EventEmitter {
  frames = [];
  ended = false;
  destroyed = false;
  setHeader() {}
  write(frame) {
    this.frames.push(frame);
    return true;
  }
  end() {
    this.ended = true;
    this.emit("close");
  }
}

test("dedicated PostgreSQL listener reconnects and bounds event stream lifetime and capacity", async (t) => {
  const database = await postgresTestDatabase(t);
  const events = new CompetitionEventsService();
  database.onCleanup(() => events.onModuleDestroy());
  await events.onModuleInit();
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  let projection = { revision: 0, fingerprint: "initial" };
  const subscribe = (id = "competition", expiresAt = expiry) => {
    const response = new Stream();
    events.subscribe(id, response, expiresAt, {
      sessionId: "fixture",
      projection,
      read: async () => projection,
    });
    return response;
  };
  const streams = Array.from({ length: 24 }, () => subscribe());
  assert.throws(
    () => subscribe(),
    (error) => error.getStatus() === 503,
  );
  for (const id of ["second", "third", "fourth"]) {
    for (let count = 0; count < 24; count++) streams.push(subscribe(id));
  }
  assert.throws(
    () => subscribe("fifth"),
    (error) => error.getStatus() === 503,
  );
  for (const stream of streams.slice(1)) stream.end();
  const [stream] = streams;
  assert.deepEqual(stream.frames, ['event: ready\ndata: {"revision":0}\n\n']);
  projection = { revision: 4, fingerprint: "first change" };
  await database
    .prepare(
      `SELECT pg_notify('uchiva_competition_revision', '{"id":"competition","revision":4}')`,
    )
    .run();
  for (let attempt = 0; attempt < 30 && stream.frames.length < 2; attempt++)
    await delay(50);
  assert.equal(
    stream.frames.at(-1),
    'event: competition-changed\ndata: {"revision":4}\n\n',
  );
  // Closing the actual listener connection forces LISTEN registration again.
  await events.client.end();
  for (let attempt = 0; attempt < 60 && stream.frames.length < 3; attempt++)
    await delay(50);
  assert.equal(stream.frames.at(-1), "event: ready\ndata: {}\n\n");
  assert.equal(stream.frames.length, 3);
  projection = { revision: 5, fingerprint: "second change" };
  await database
    .prepare(
      `SELECT pg_notify('uchiva_competition_revision', '{"id":"competition","revision":5}')`,
    )
    .run();
  for (let attempt = 0; attempt < 30 && stream.frames.length < 4; attempt++)
    await delay(50);
  assert.equal(
    stream.frames.at(-1),
    'event: competition-changed\ndata: {"revision":5}\n\n',
  );
  stream.end();
  assert.throws(
    () => subscribe("expired", 1),
    (error) => error.getStatus() === 401,
  );
  const short = subscribe("short", (Date.now() + 120) / 1000);
  await once(short, "close", { signal: AbortSignal.timeout(2000) });
  assert.equal(short.ended, true);
  const remaining = subscribe();
  await events.onModuleDestroy();
  assert.equal(remaining.ended, true);
});
