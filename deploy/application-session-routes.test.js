import assert from "node:assert/strict";
import { test } from "node:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { applicationRouteAllowed } from "./application-session-routes.js";
import { fetchPrivateSite } from "./private-site.js";

const origin = "https://sessions.example.com";
const audience = "staging-audience";
const issuer = "https://example.cloudflareaccess.com";
const id = "11dc4347-25bf-48df-afa6-b190869a398b";
const expiry = Math.floor(Date.now() / 1000) + 3600;

function fixture() {
  const forwarded = [];
  const subscriptions = [];
  let valid = true;
  let authorizedUntil = expiry;
  const env = {
    APPLICATION_SESSION_ORIGIN: origin,
    APPLICATION_SESSION_ACCESS_AUD: audience,
    APPLICATION_SESSION_ACCESS_ISSUER: issuer,
    PING_PONG: {
      getByName: () => ({
        async fetch(request) {
          forwarded.push(request);
          const route = request.headers.get("X-Ping-Pong-Session-Route");
          if (route === "bootstrap")
            return Response.json({
              kind: "session",
              refresh: "refresh-token",
              expiresAt: expiry,
              access: { token: "access-token", expiresAt: expiry },
            });
          if (route === "logout") return new Response(null, { status: 204 });
          if (request.headers.has("X-Ping-Pong-Require-App-Session")) {
            if (
              !valid ||
              request.headers.get("Authorization") !== "Bearer access-token"
            )
              return Response.json(
                { code: "APPLICATION_SESSION_REQUIRED" },
                { status: 401 },
              );
            return Response.json(
              {},
              {
                headers: {
                  "X-Ping-Pong-Authorized-Until": String(authorizedUntil),
                },
              },
            );
          }
          return new Response("shell");
        },
      }),
    },
    COMPETITION_EVENTS: {
      getByName: (key) => ({
        fetch: (url) => {
          subscriptions.push([key, new URL(url).searchParams.get("expires")]);
          return new Response("ready");
        },
      }),
    },
  };
  const access = {
    aud: audience,
    getIdentity: async () => ({ email: "Player@Example.com" }),
  };
  const request = (path, init = {}, ctx = {}) =>
    fetchPrivateSite(new Request(origin + path, init), env, ctx);
  return {
    request,
    access,
    forwarded,
    subscriptions,
    revoke: () => {
      valid = false;
    },
    expire: () => {
      authorizedUntil = Math.floor(Date.now() / 1000);
    },
  };
}

test("staged application routes enforce the bootstrap boundary and hide browser tokens", async () => {
  const { request, access, forwarded } = fixture();
  assert.equal((await request("/competitions")).status, 200);
  assert.equal((await request("/internal/query")).status, 404);
  assert.equal(
    (await request("/api/session/bootstrap", { method: "POST" })).status,
    404,
  );
  assert.equal(
    (await request("/auth/access", {}, { access: { ...access, aud: "wrong" } }))
      .status,
    401,
  );
  const signup = await request(
    "/auth/access?return=//example.net",
    {},
    { access },
  );
  assert.equal(signup.status, 303);
  assert.equal(signup.headers.get("Location"), "/competitions");
  assert.equal(await signup.text(), "");
  const cookies = signup.headers.getSetCookie();
  assert.ok(
    cookies.some((value) =>
      value.startsWith("__Host-ping-pong-access=access-token; Path=/;"),
    ),
  );
  assert.ok(
    cookies.some((value) =>
      value.startsWith(
        "__Secure-ping-pong-refresh=refresh-token; Path=/api/session;",
      ),
    ),
  );
  assert.ok(
    cookies.every((value) => value.includes("HttpOnly; Secure; SameSite=Lax")),
  );
  assert.equal(
    forwarded.at(-1).headers.get("X-Ping-Pong-Verified-Email"),
    "player@example.com",
  );
  const native = await request(
    "/api/session/access",
    {
      method: "POST",
      headers: { Authorization: "Bearer cloudflare-token" },
    },
    { access },
  );
  assert.equal((await native.json()).refresh, "refresh-token");
  assert.equal(
    (
      await request(
        "/api/session/access",
        {
          method: "POST",
          headers: {
            Cookie: "CF_Authorization=web",
            Authorization: "Bearer other",
          },
        },
        { access },
      )
    ).status,
    403,
  );
});

test("web and Android bootstrap verify a signed Access assertion when there is no Access context", async (t) => {
  const { request, access, forwarded } = fixture();
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const key = await exportJWK(publicKey);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), `${issuer}/cdn-cgi/access/certs`);
    return Response.json({
      keys: [{ ...key, kid: "access-key", alg: "RS256" }],
    });
  });
  const sign = (tokenAudience, tokenExpiry, tokenIssuer = issuer) =>
    new SignJWT({ email: "Player@Example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "access-key" })
      .setIssuer(tokenIssuer)
      .setAudience(tokenAudience)
      .setExpirationTime(tokenExpiry)
      .sign(privateKey);
  const send = (headers = {}, ctx = {}) =>
    request("/api/session/access", { method: "POST", headers }, ctx);
  const webSignIn = (headers = {}) =>
    request("/auth/access?return=%2Fstats", { headers });
  const assertion = await sign(audience, expiry);
  const headers = { "Cf-Access-Jwt-Assertion": assertion };

  assert.equal((await send({}, { access })).status, 200);
  assert.equal((await send(headers)).status, 200);
  assert.equal(
    forwarded.at(-1).headers.get("X-Ping-Pong-Verified-Email"),
    "player@example.com",
  );
  const web = await webSignIn(headers);
  assert.equal(web.status, 303);
  assert.equal(web.headers.get("Location"), "/stats");
  assert.ok(
    web.headers
      .getSetCookie()
      .some((cookie) =>
        cookie.startsWith("__Host-ping-pong-access=access-token;"),
      ),
  );
  assert.equal(
    forwarded.at(-1).headers.get("X-Ping-Pong-Verified-Email"),
    "player@example.com",
  );
  assert.equal(forwarded.at(-1).headers.has("Cf-Access-Jwt-Assertion"), false);
  assert.equal((await send({ ...headers, Origin: origin })).status, 401);
  assert.equal(
    (await send({ Authorization: "Bearer unverified" })).status,
    401,
  );
  const forwardsBeforeDenials = forwarded.length;
  assert.equal((await webSignIn()).status, 401);
  for (const token of [
    await sign("other-audience", expiry),
    await sign(audience, expiry, "https://other.cloudflareaccess.com"),
    await sign(audience, expiry - 7200),
    `${assertion.slice(0, assertion.lastIndexOf(".") + 1)}bogus`,
  ]) {
    assert.equal(
      (await send({ "Cf-Access-Jwt-Assertion": token })).status,
      401,
    );
    assert.equal(
      (await webSignIn({ "Cf-Access-Jwt-Assertion": token })).status,
      401,
    );
  }
  assert.equal(forwarded.length, forwardsBeforeDenials);
});

test("staged API scrubs client trust headers and rejects cross-origin cookie mutations", async () => {
  const { request, forwarded, subscriptions, revoke } = fixture();
  const headers = { Cookie: "__Host-ping-pong-access=access-token" };
  const denied = await request("/api/me", {
    headers: {
      "X-Ping-Pong-Verified-Email": "forged@example.com",
      "X-Ping-Pong-Session-Route": "bootstrap",
    },
  });
  assert.equal(denied.status, 401);
  assert.equal(
    forwarded.at(-1).headers.has("X-Ping-Pong-Verified-Email"),
    false,
  );
  assert.equal(
    forwarded.at(-1).headers.has("X-Ping-Pong-Session-Route"),
    false,
  );
  const protectedResponse = await request("/api/me", { headers });
  assert.equal(protectedResponse.status, 200);
  assert.equal(
    protectedResponse.headers.has("X-Ping-Pong-Authorized-Until"),
    false,
  );
  assert.equal(
    (
      await request("/api/session/logout", {
        method: "POST",
        headers: { ...headers, Origin: "https://unrelated.example.net" },
      })
    ).status,
    403,
  );
  assert.equal(
    (await request("/api/session/refresh", { method: "POST" })).status,
    403,
  );
  const stream = `/api/competitions/${id}/events`;
  assert.equal((await request(stream)).status, 401);
  assert.deepEqual(subscriptions, []);
  assert.equal((await request(stream, { headers })).status, 200);
  assert.deepEqual(subscriptions, [[id, String(expiry)]]);
  revoke();
  assert.equal((await request(stream, { headers })).status, 401);
  assert.equal(subscriptions.length, 1);
  const other = fixture();
  other.expire();
  assert.equal((await other.request(stream, { headers })).status, 403);
  assert.deepEqual(other.subscriptions, []);
});

test("app routes include the installable shell and push subscriptions", () => {
  for (const path of ["/manifest.webmanifest", "/sw.js", "/icons/icon-192.png"])
    assert.equal(applicationRouteAllowed(path, "GET"), "shell");
  assert.equal(applicationRouteAllowed("/icons/../sw.js", "GET"), undefined);
  assert.equal(
    applicationRouteAllowed("/api/push/public-key", "GET"),
    "protected",
  );
  for (const method of ["POST", "DELETE"])
    assert.equal(
      applicationRouteAllowed("/api/push/subscriptions", method),
      "protected",
    );
  assert.equal(applicationRouteAllowed("/api/players", "DELETE"), undefined);
  assert.equal(
    applicationRouteAllowed(
      `/api/competitions/${id}/games/${id}/scorer`,
      "POST",
    ),
    "protected",
  );
});

test("the stats shell and reads work with application sessions", () => {
  assert.equal(applicationRouteAllowed("/stats", "GET"), "shell");
  for (const path of [
    "/api/stats/opponents",
    "/api/stats/head-to-head",
    "/api/stats/head-to-head/games",
  ]) {
    assert.equal(applicationRouteAllowed(path, "GET"), "protected");
    assert.equal(applicationRouteAllowed(path, "POST"), undefined);
  }
});
