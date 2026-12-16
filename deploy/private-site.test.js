import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchPrivateSite } from "./private-site.js";

const owner = "owner@example.com";
const tester = "tester@example.com";
const forgedIdentity = { "X-Ping-Pong-Verified-Email": owner };
const accessFor = (email) => ({
  access: { getIdentity: async () => ({ email }) },
});

test("the web shell allows local avatar previews as images", async () => {
  const origin = "https://uchiva.example.com";
  const response = await fetchPrivateSite(
    new Request(origin),
    {
      APPLICATION_SESSION_ORIGIN: origin,
      PING_PONG: { getByName: () => ({ fetch: () => new Response() }) },
    },
    {},
  );
  const directives = response.headers
    .get("Content-Security-Policy")
    ?.split("; ");
  assert.ok(directives?.includes("img-src 'self' blob:"));
  assert.ok(directives?.includes("default-src 'self'"));
});

test("only the new origin serves the Uchiva shell and enables application sessions during cutover", async () => {
  const newOrigin = "https://uchiva.vhonta.dev";
  const oldOrigin = "https://ping-pong.vhonta.dev";
  const env = {
    APPLICATION_SESSION_ORIGIN: newOrigin,
    PING_PONG: {
      getByName: () => ({
        fetch: (request) => new Response(new URL(request.url).pathname),
      }),
    },
  };
  const newConfig = await fetchPrivateSite(
    new Request(`${newOrigin}/api/session/config`),
    env,
    {},
  );
  assert.deepEqual(await newConfig.json(), { enabled: true });
  const oldConfig = await fetchPrivateSite(
    new Request(`${oldOrigin}/api/session/config`),
    env,
    accessFor(owner),
  );
  assert.deepEqual(await oldConfig.json(), { enabled: false });
  const oldBootstrap = await fetchPrivateSite(
    new Request(`${oldOrigin}/api/session/access`, { method: "POST" }),
    env,
    accessFor(owner),
  );
  assert.equal(oldBootstrap.status, 404);
  const oldHealth = await fetchPrivateSite(
    new Request(`${oldOrigin}/api/health`),
    env,
    {},
  );
  assert.equal(oldHealth.status, 403);
  const newIcon = await fetchPrivateSite(
    new Request(`${newOrigin}/uchiva.png`),
    env,
    {},
  );
  assert.equal(await newIcon.text(), "/uchiva.png");
});

test("dashboard, assets, and API require a Cloudflare Access email identity", async () => {
  for (const path of ["/", "/assets/dashboard.js", "/api/health"]) {
    const request = new Request(`https://uchiva.example.com${path}`, {
      headers: {
        "Cf-Access-Jwt-Assertion": "untrusted-header",
        ...forgedIdentity,
      },
    });
    for (const context of [{}, accessFor(undefined), accessFor("  ")]) {
      const response = await fetchPrivateSite(request, {}, context);
      assert.equal(response.status, 403);
      assert.equal(response.headers.get("Cache-Control"), "no-store");
    }
  }
});

for (const email of [owner, tester]) {
  test(`requests from ${email} reach the container with verified identity`, async () => {
    const request = new Request("https://uchiva.example.com/api/health", {
      headers: {
        "Cf-Access-Jwt-Assertion": "assertion",
        Cookie: "CF_Authorization=session",
        Authorization: "Bearer cloudflare-token",
        "X-Ping-Pong-Verified-Email": "forged@example.com",
        "X-Ping-Pong-Require-App-Session": "1",
      },
    });
    const response = await fetchPrivateSite(
      request,
      {
        PING_PONG: {
          getByName(name) {
            assert.equal(name, "app");
            return {
              async fetch(forwarded) {
                assert.equal(forwarded.url, request.url);
                assert.equal(
                  forwarded.headers.has("Cf-Access-Jwt-Assertion"),
                  false,
                );
                assert.equal(forwarded.headers.has("Cookie"), false);
                assert.equal(forwarded.headers.has("Authorization"), false);
                assert.equal(
                  forwarded.headers.has("X-Ping-Pong-Require-App-Session"),
                  false,
                );
                assert.equal(
                  forwarded.headers.get("X-Ping-Pong-Verified-Email"),
                  email,
                );
                return Response.json({ status: "ok" });
              },
            };
          },
        },
      },
      accessFor(email.toUpperCase()),
    );

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await response.json(), { status: "ok" });
  });
}

test("browser API writes require a matching origin and native bearer writes can omit it", async () => {
  const origin = "https://uchiva.example.com";
  for (const [headers, expected, method = "POST"] of [
    [{ Cookie: "CF_Authorization=session", Origin: origin }, 200],
    [{ Cookie: "CF_Authorization=session" }, 403],
    [
      {
        Cookie: "CF_Authorization=session",
        Origin: "https://other.example.com",
      },
      403,
    ],
    [{ Authorization: "Bearer cloudflare-token" }, 200],
    [{ Cookie: "CF_Authorization=session", Origin: origin }, 200, "DELETE"],
    [{ Cookie: "CF_Authorization=session" }, 403, "DELETE"],
  ]) {
    const response = await fetchPrivateSite(
      new Request(`${origin}/api/players`, { method, headers }),
      { PING_PONG: { getByName: () => ({ fetch: () => Response.json({}) }) } },
      accessFor(owner),
    );
    assert.equal(response.status, expected);
    if (expected === 403)
      assert.equal((await response.json()).code, "ORIGIN_MISMATCH");
  }
});

test("live subscriptions check Access, registration, and competition scope before creating a stream", async () => {
  const host = "https://uchiva.example.com";
  const competitionId = "634a0ccc-eb77-46f6-b114-aa6399d18611";
  const target = `${host}/api/competitions/${competitionId}/events`;
  const relayRequests = [];
  let subscribed = 0;
  let containerStatus = 403;
  const env = {
    PING_PONG: {
      getByName: () => ({
        fetch(forwarded) {
          assert.equal(forwarded.url, target.slice(0, -"/events".length));
          assert.equal(
            forwarded.headers.get("X-Ping-Pong-Verified-Email"),
            tester,
          );
          assert.equal(forwarded.headers.has("Authorization"), false);
          return Response.json({}, { status: containerStatus });
        },
      }),
    },
    COMPETITION_EVENTS: {
      getByName(id) {
        assert.equal(id, competitionId);
        return {
          fetch(request) {
            assert.equal(new URL(request).pathname, "/subscribe");
            relayRequests.push(new URL(request));
            subscribed++;
            return new Response("event: ready\ndata: {}\n\n", {
              headers: { "Content-Type": "text/event-stream" },
            });
          },
        };
      },
    },
  };
  assert.equal(
    (await fetchPrivateSite(new Request(target), env, {})).status,
    403,
  );
  const connect = (headers = {}, options = {}) =>
    fetchPrivateSite(
      new Request(target, { headers, ...options }),
      env,
      accessFor(tester),
    );
  assert.equal((await connect()).status, 403);
  containerStatus = 404;
  assert.equal((await connect()).status, 404);
  assert.equal(subscribed, 0);
  containerStatus = 200;
  assert.equal(
    (await connect({ Origin: "https://unrelated.example" })).status,
    403,
  );
  assert.equal((await connect({ "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await connect({}, { method: "POST" })).status, 405);
  const stream = await connect({ Authorization: "Bearer cloudflare-token" });
  assert.equal(stream.status, 200);
  assert.equal(
    stream.headers.get("Cache-Control"),
    "private, no-store, no-transform",
  );
  assert.match(await stream.text(), /event: ready/);
  const browser = await connect({
    Cookie: "CF_Authorization=session",
    "Sec-Fetch-Site": "same-origin",
  });
  assert.equal(browser.status, 200);
  await browser.body.cancel();
  const assertion = (exp) =>
    `header.${Buffer.from(JSON.stringify({ email: tester, exp })).toString("base64url")}.signature`;
  const expiry = Math.floor(Date.now() / 1000) + 60;
  const nearExpiry = await connect({
    "Cf-Access-Jwt-Assertion": assertion(expiry),
  });
  assert.equal(nearExpiry.status, 200);
  assert.equal(
    relayRequests.at(-1).searchParams.get("expires"),
    String(expiry),
  );
  await nearExpiry.body.cancel();
  assert.equal(
    (await connect({ "Cf-Access-Jwt-Assertion": assertion(expiry - 120) }))
      .status,
    403,
  );
  assert.equal(subscribed, 3);
});

test("only successful private mutation responses can publish revisions", async (t) => {
  t.mock.method(console, "warn", () => {});
  const id = "634a0ccc-eb77-46f6-b114-aa6399d18611";
  const header = "X-Ping-Pong-Competition-Revision";
  const idHeader = "X-Ping-Pong-Competition-Id";
  let metadata = "3";
  let status = 200;
  let savedCompetitionId = id;
  let scope;
  const published = [];
  const background = [];
  const env = {
    PING_PONG: {
      getByName: () => ({
        fetch(request) {
          assert.equal(request.headers.has(header), false);
          assert.equal(request.headers.has(idHeader), false);
          return Response.json(
            { saved: true },
            {
              status,
              headers: metadata
                ? { [header]: metadata, [idHeader]: savedCompetitionId }
                : {},
            },
          );
        },
      }),
    },
    COMPETITION_EVENTS: {
      getByName(id) {
        scope = id;
        return {
          publish(revision) {
            published.push(revision);
            throw new Error("Relay unavailable");
          },
        };
      },
    },
  };
  const ctx = {
    ...accessFor(tester),
    waitUntil: (task) => background.push(task),
  };
  const send = (path = `/api/competitions/${id}/end`, method = "POST") =>
    fetchPrivateSite(
      new Request(`https://uchiva.example.com${path}`, {
        method,
        headers: { [header]: "999", [idHeader]: "untrusted" },
      }),
      env,
      ctx,
    );
  const success = await send();
  assert.equal(success.status, 200);
  assert.equal(success.headers.has(header), false);
  assert.equal(success.headers.has(idHeader), false);
  assert.deepEqual(await success.json(), { saved: true });
  await Promise.all(background);
  assert.equal(scope, id);
  status = 409;
  assert.equal((await send()).status, 409);
  status = 200;
  await send(undefined, "GET");
  await send("/api/players");
  metadata = null;
  await send();
  metadata = "9999999999999999999999";
  await send();
  await Promise.all(background);
  assert.deepEqual(published, [3]);
  metadata = "4";
  await send(`/api/competitions/${id}/end/`);
  await Promise.all(background);
  assert.deepEqual(published, [3, 4]);

  metadata = "5";
  const gameId = "a0e06cbf-b605-4239-8a7b-8a6946bcaae6";
  const dismissal = await send(
    `/api/competitions/${id}/games/${gameId}/dismiss`,
  );
  assert.equal(dismissal.status, 200);
  await Promise.all(background);
  assert.deepEqual(published, [3, 4, 5]);

  const voice = `/api/competitions/${id}/games/${gameId}/voice`;
  metadata = "6";
  await send(`${voice}/prepare`);
  status = 409;
  await send(`${voice}/save`);
  status = 200;
  savedCompetitionId = gameId;
  await send(`${voice}/save`);
  savedCompetitionId = id;
  metadata = null;
  await send(`${voice}/save`);
  await Promise.all(background);
  assert.deepEqual(published, [3, 4, 5]);

  metadata = "6";
  const voiceSave = await send(`${voice}/save`);
  assert.equal(voiceSave.headers.has(header), false);
  assert.equal(voiceSave.headers.has(idHeader), false);
  await Promise.all(background);
  assert.deepEqual(published, [3, 4, 5, 6]);

  metadata = "7";
  await send(`/api/competitions/${id}/games/${gameId}/scorer`);
  await Promise.all(background);
  assert.deepEqual(published, [3, 4, 5, 6, 7]);
});
