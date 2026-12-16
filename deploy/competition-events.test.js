import assert from "node:assert/strict";
import { test } from "node:test";
import { CompetitionEventRelay } from "./competition-events.js";

test("the competition relay fans out committed hints and expires streams", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const relay = new CompetitionEventRelay();
  const first = relay.subscribe().body.getReader();
  const second = relay.subscribe().body.getReader();
  const expiring = relay.subscribe(750).body.getReader();
  assert.equal(relay.subscribe(0).status, 403);
  const unrelated = new CompetitionEventRelay().subscribe().body.getReader();
  const read = async (reader) =>
    new TextDecoder().decode((await reader.read()).value);
  assert.equal(await read(first), "event: ready\ndata: {}\n\n");
  assert.equal(await read(second), "event: ready\ndata: {}\n\n");
  assert.equal(await read(unrelated), "event: ready\ndata: {}\n\n");

  assert.match(await read(expiring), /event: ready/);
  t.mock.timers.tick(750);
  assert.equal((await expiring.read()).done, true);

  relay.publish(6);
  assert.equal(
    await read(first),
    'event: competition-changed\ndata: {"revision":6}\n\n',
  );
  assert.equal(
    await read(second),
    'event: competition-changed\ndata: {"revision":6}\n\n',
  );
  t.mock.timers.tick(15_000);
  assert.match(await read(unrelated), /event: heartbeat/);
  await unrelated.cancel();
  await second.cancel();
  assert.match(await read(first), /event: heartbeat/);

  t.mock.timers.tick(120_000);
  while (!(await first.read()).done) {
    // Drain queued heartbeats before the bounded lease closes the stream.
  }
});

test("subscriber capacity recovers after cancellation and slow readers are dropped", async () => {
  const relay = new CompetitionEventRelay();
  const connections = Array.from({ length: 24 }, () => relay.subscribe());
  assert.equal(relay.subscribe().status, 503);
  await connections[0].body.cancel();
  const replacement = relay.subscribe();
  assert.equal(replacement.status, 200);
  for (let revision = 1; revision <= 5; revision++) relay.publish(revision);
  const recovered = relay.subscribe();
  assert.equal(recovered.status, 200);
  await recovered.body.cancel();
});

test("the local Worker streams manual scoring writes through a Durable Object", {
  timeout: 10_000,
}, async (t) => {
  const { Miniflare } = await import("miniflare");
  const { readFile } = await import("node:fs/promises");
  const ids = [
    "634a0ccc-eb77-46f6-b114-aa6399d18611",
    "eb908352-88bc-4fa8-9777-05adcdd8fbcb",
  ];
  const filenames = [
    "worker.js",
    "private-site.js",
    "application-session-routes.js",
    "competition-events.js",
    "d1-gateway.js",
    "avatar-gateway.js",
    "push-gateway.js",
  ];
  const modules = Object.fromEntries(
    await Promise.all(
      filenames.map(async (file) => [
        file,
        {
          type: "esm",
          contents: await readFile(new URL(file, import.meta.url), "utf8"),
        },
      ]),
    ),
  );
  // This fixture exercises event routing with app sessions, never Access bootstrap.
  modules.jose = {
    type: "esm",
    contents: `
      export function createRemoteJWKSet() { throw new Error("Unexpected Access bootstrap"); }
      export function jwtVerify() { throw new Error("Unexpected Access bootstrap"); }
    `,
  };
  modules["test.mjs"] = {
    type: "esm",
    contents: `
    import { fetchPrivateSite } from "./private-site.js";
    export { CompetitionEvents } from "./worker.js";

    let revision = 8;
    export default {
      fetch(request, env, ctx) {
        const PING_PONG = {
          getByName: () => ({
            fetch(forwarded) {
              const pathname = new URL(forwarded.url).pathname;
              const [, , , competitionId] = pathname.split("/");
              if (forwarded.method === "GET") return Response.json({ id: competitionId });
              return Response.json({ saved: true }, {headers: {
                "X-Ping-Pong-Competition-Id": competitionId,
                "X-Ping-Pong-Competition-Revision": String(++revision),
              }});
            },
          }),
        };
        return fetchPrivateSite(request, {
          PING_PONG,
          COMPETITION_EVENTS: env.COMPETITION_EVENTS,
        }, {
          access: { getIdentity: () => ({ email: "tester@example.com" }) },
          waitUntil: (task) => ctx.waitUntil(task),
        });
      }
    };
  `,
  };
  const local = new Miniflare({
    workers: [
      {
        config: {
          name: "competition-events-test",
          compatibilityDate: "2026-12-03",
          manifest: { mainModule: "test.mjs", modules },
          env: {
            COMPETITION_EVENTS: {
              type: "durable-object",
              worker: "competition-events-test",
              exportName: "CompetitionEvents",
            },
          },
          exports: {
            CompetitionEvents: { type: "durable-object", storage: "sqlite" },
          },
        },
      },
    ],
  });
  t.after(() => local.dispose());
  const paths = ids.map((id) => `http://localhost/api/competitions/${id}`);
  const viewers = await Promise.all(
    [paths[0], paths[1], paths[0]].map(async (path) => {
      const stream = await local.dispatchFetch(`${path}/events`);
      assert.equal(stream.status, 200);
      return stream.body.getReader();
    }),
  );
  const read = async (viewer) =>
    new TextDecoder().decode((await viewer.read()).value);
  try {
    for (const viewer of viewers)
      assert.match(await read(viewer), /event: ready/);
    const game = `${paths[0]}/games/1ba884ed-3f2a-4a14-80ff-00e48a6dfaa3`;
    const response = await local.dispatchFetch(`${game}/points`, {
      method: "POST",
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { saved: true });
    assert.match(await read(viewers[0]), /"revision":9/);
    assert.match(await read(viewers[2]), /"revision":9/);

    for (const [action, revision] of [
      ["undo", 10],
      ["redo", 11],
    ]) {
      const saved = await local.dispatchFetch(`${game}/${action}`, {
        method: "POST",
      });
      assert.equal(saved.status, 200);
      assert.deepEqual(await saved.json(), { saved: true });
      for (const viewer of [viewers[0], viewers[2]]) {
        assert.equal(
          await read(viewer),
          `event: competition-changed\ndata: {"revision":${revision}}\n\n`,
        );
      }
    }
  } finally {
    await Promise.all(viewers.map((viewer) => viewer.cancel()));
  }
});
