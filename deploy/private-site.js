import {
  applicationAuthorization,
  applicationRouteAllowed,
  fetchApplicationSessionRoute,
} from "./application-session-routes.js";

const competitionIdHeader = "X-Ping-Pong-Competition-Id";
const revisionHeader = "X-Ping-Pong-Competition-Revision";
const authorizedUntilHeader = "X-Ping-Pong-Authorized-Until";
const deletionJobHeader = "X-Ping-Pong-Account-Deletion-Job";
const competitionIdPattern =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const eventPath = new RegExp(
  `^/api/competitions/(${competitionIdPattern})/events/?$`,
  "i",
);
const mutationPath = new RegExp(
  `^/api/competitions/(${competitionIdPattern})/(?:end|games(?:/${competitionIdPattern}/(?:points|scorer|scoring-mode|rematch|abandon|undo|redo|dismiss))?)/?$`,
  "i",
);

export async function runScheduledDeletion(_schedule, env) {
  const now = Date.now();
  const pending = await env.DB.prepare(`
    SELECT 1 FROM account_deletions
    WHERE available_at <= ? AND (lease_until IS NULL OR lease_until <= ?) LIMIT 1
  `)
    .bind(now, now)
    .first();
  if (!pending) return;
  const response = await env.PING_PONG.getByName("app").fetch(
    new Request("https://container/api/internal/account-deletion", {
      method: "POST",
      headers: { [deletionJobHeader]: "1" },
    }),
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Account deletion processor is unavailable");
  }
  const { revisions } = await response.json();
  await Promise.all(
    revisions.map(({ id, revision }) =>
      env.COMPETITION_EVENTS.getByName(id)
        .publish(revision)
        .catch(() => {
          console.warn("Competition deletion update notification failed");
        }),
    ),
  );
}

export async function fetchPrivateSite(request, env, ctx) {
  const url = new URL(request.url);
  const appMode = url.origin === env.APPLICATION_SESSION_ORIGIN;
  const identity = appMode ? undefined : await ctx.access?.getIdentity();
  const email = identity?.email?.trim().toLowerCase();

  if (!appMode && !email) {
    return new Response("Access required", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const origin = request.headers.get("Origin");
  if (
    (request.method === "POST" || request.method === "DELETE") &&
    url.pathname.startsWith("/api/") &&
    ((origin !== null && origin !== url.origin) ||
      (origin === null && request.headers.has("Cookie")))
  ) {
    return Response.json(
      {
        code: "ORIGIN_MISMATCH",
        message: "Submit this request from the app origin.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const forward = (source, options) => forwardToContainer(source, env, options);
  if (appMode) {
    const session = await fetchApplicationSessionRoute(
      request,
      env,
      ctx,
      forward,
    );
    if (session) return privateResponse(session);
    const route = applicationRouteAllowed(url.pathname, request.method);
    if (!route) return privateResponse(new Response(null, { status: 404 }));
    if (route === "shell") return privateResponse(await forward(request, {}));
  } else if (
    url.pathname === "/api/session/config" &&
    request.method === "GET"
  ) {
    return privateResponse(Response.json({ enabled: false }));
  } else if (
    url.pathname === "/api/session" ||
    url.pathname.startsWith("/api/session/")
  ) {
    return privateResponse(new Response(null, { status: 404 }));
  }
  const credentials = appMode
    ? { appMode, authorization: applicationAuthorization(request) }
    : { email };

  if (
    url.pathname.startsWith("/api/competitions/") &&
    /\/events\/?$/.test(url.pathname)
  ) {
    return subscribe(
      request,
      env,
      credentials,
      appMode ? undefined : accessExpiry(request, email),
      url,
      origin,
    );
  }

  const response = await forward(request, credentials);
  const revisionText = response.headers.get(revisionHeader);
  const competitionId = mutationPath.exec(url.pathname)?.[1]?.toLowerCase();
  const savedId = response.headers.get(competitionIdHeader);
  if (
    request.method === "POST" &&
    response.ok &&
    competitionId &&
    savedId === competitionId &&
    revisionText !== null &&
    /^\d+$/.test(revisionText)
  ) {
    const revision = Number(revisionText);
    if (Number.isSafeInteger(revision)) {
      ctx.waitUntil(
        Promise.resolve()
          .then(() =>
            env.COMPETITION_EVENTS.getByName(competitionId).publish(revision),
          )
          .catch(() => console.warn("Competition update notification failed")),
      );
    }
  }

  return privateResponse(response);
}

// Access has already authenticated this invocation. Its assertion can only
// shorten the stream lease. It never grants access or travels to the relay.
function accessExpiry(request, email) {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  const parts = assertion?.split(".");
  if (parts?.length !== 3 || parts[1].length > 32_768) return undefined;
  try {
    const encoded = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
      ),
    );
    if (
      typeof payload.email !== "string" ||
      payload.email.trim().toLowerCase() !== email
    )
      return undefined;
    return Number.isSafeInteger(payload.exp) ? payload.exp : undefined;
  } catch {
    return undefined;
  }
}

async function subscribe(request, env, credentials, expiresAt, url, origin) {
  const competitionId = eventPath.exec(url.pathname)?.[1]?.toLowerCase();
  if (request.method !== "GET")
    return privateResponse(new Response(null, { status: 405 }));
  if (!competitionId)
    return privateResponse(new Response(null, { status: 404 }));
  if (
    (origin !== null && origin !== url.origin) ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  ) {
    return privateResponse(new Response(null, { status: 403 }));
  }
  const lease = Number.isSafeInteger(expiresAt)
    ? expiresAt * 1_000 - Date.now()
    : undefined;
  if (lease !== undefined && lease <= 0) {
    return privateResponse(new Response(null, { status: 403 }));
  }
  const detailUrl = new URL(`/api/competitions/${competitionId}`, url);
  const authorized = await forwardToContainer(
    new Request(detailUrl),
    env,
    credentials,
  );
  if (!authorized.ok) return privateResponse(authorized);
  await authorized.body?.cancel();
  if (credentials.appMode) {
    const value = authorized.headers.get(authorizedUntilHeader);
    if (
      !value ||
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(Number(value)) ||
      Number(value) * 1_000 <= Date.now()
    ) {
      return privateResponse(new Response(null, { status: 403 }));
    }
    expiresAt = Number(value);
  }
  const relayUrl = new URL("https://competition-events.internal/subscribe");
  if (Number.isSafeInteger(expiresAt))
    relayUrl.searchParams.set("expires", String(expiresAt));
  try {
    return privateResponse(
      await env.COMPETITION_EVENTS.getByName(competitionId).fetch(
        relayUrl.toString(),
      ),
    );
  } catch {
    return privateResponse(new Response(null, { status: 503 }));
  }
}

function privateResponse(response) {
  const headers = new Headers(response.headers);

  headers.set(
    "Cache-Control",
    headers.get("Content-Type")?.startsWith("text/event-stream")
      ? "private, no-store, no-transform"
      : "private, no-store",
  );
  headers.delete(revisionHeader);
  headers.delete(competitionIdHeader);
  headers.delete(authorizedUntilHeader);
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.delete("X-Powered-By");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function forwardToContainer(
  request,
  env,
  { email, authorization, appMode, sessionRoute },
) {
  const forwarded = new Request(request);
  forwarded.headers.delete("Cf-Access-Jwt-Assertion");
  forwarded.headers.delete("X-Ping-Pong-Require-App-Session");
  forwarded.headers.delete("X-Ping-Pong-Session-Route");
  forwarded.headers.delete("X-Ping-Pong-Verified-Email");
  forwarded.headers.delete(authorizedUntilHeader);
  forwarded.headers.delete(deletionJobHeader);
  forwarded.headers.delete("Cookie");
  forwarded.headers.delete("Authorization");
  forwarded.headers.delete(revisionHeader);
  forwarded.headers.delete(competitionIdHeader);
  if (email) forwarded.headers.set("X-Ping-Pong-Verified-Email", email);
  if (authorization) forwarded.headers.set("Authorization", authorization);
  if (appMode) forwarded.headers.set("X-Ping-Pong-Require-App-Session", "1");
  if (sessionRoute)
    forwarded.headers.set("X-Ping-Pong-Session-Route", sessionRoute);
  return env.PING_PONG.getByName("app").fetch(forwarded);
}
