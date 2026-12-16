import { createRemoteJWKSet, jwtVerify } from "jose";

const accessCookie = "__Host-ping-pong-access";
const refreshCookie = "__Secure-ping-pong-refresh";
const registrationCookie = "__Secure-ping-pong-registration";
const apiPrefix = "/api/session";
const accessKeySets = new Map();

async function accessAssertionEmail(request, issuer, audience) {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!assertion || !issuer || !audience) return undefined;

  try {
    let keys = accessKeySets.get(issuer);
    if (!keys) {
      keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
      accessKeySets.set(issuer, keys);
    }
    const { payload } = await jwtVerify(assertion, keys, {
      algorithms: ["RS256"],
      audience,
      issuer,
      requiredClaims: ["exp"],
    });
    return typeof payload.email === "string" ? payload.email : undefined;
  } catch {
    return undefined;
  }
}

export function cookieValue(request, name) {
  const cookies = request.headers.get("Cookie")?.split(";") ?? [];
  const matches = cookies
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${name}=`));
  if (matches.length !== 1) return undefined;
  const value = matches[0].slice(name.length + 1);
  return value.length <= 2048 && /^[a-zA-Z0-9._-]+$/.test(value)
    ? value
    : undefined;
}

export function applicationAuthorization(request) {
  const token = cookieValue(request, accessCookie);
  return (
    request.headers.get("Authorization") ??
    (token ? `Bearer ${token}` : undefined)
  );
}

export function applicationRouteAllowed(path, method) {
  if (method === "GET" || method === "HEAD") {
    if (
      /^\/(?:assets\/[A-Za-z0-9._-]+|uchiva\.png|manifest\.webmanifest|sw\.js|icons\/[A-Za-z0-9._-]+|games(?:\/[A-Za-z0-9-]+)?|players|stats|account\/deletion|competitions(?:\/[A-Za-z0-9-]+(?:\/games\/[A-Za-z0-9-]+)?)?)?$/.test(
        path,
      )
    ) {
      return "shell";
    }
  }
  if (
    (method === "GET" || method === "POST") &&
    /^\/api\/(?:health|db\/health|me|players|competitions|game-invitations|push)(?:\/[A-Za-z0-9._-]+)*\/?$/.test(
      path,
    ) &&
    !path.split("/").some((part) => part === "." || part === "..")
  ) {
    return "protected";
  }
  if (
    method === "GET" &&
    /^\/api\/stats\/(?:opponents|head-to-head(?:\/games)?)\/?$/.test(path)
  ) {
    return "protected";
  }
  if (method === "DELETE" && path === "/api/push/subscriptions") {
    return "protected";
  }
}

function setCookie(headers, name, value, expiresAt, path) {
  const maxAge = value
    ? Math.max(0, expiresAt - Math.floor(Date.now() / 1000))
    : 0;
  headers.append(
    "Set-Cookie",
    `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`,
  );
}

function browserSessionResponse(data, destination) {
  const headers = new Headers();
  if (data.kind === "registration") {
    setCookie(
      headers,
      registrationCookie,
      data.registrationToken,
      data.expiresAt,
      apiPrefix,
    );
    setCookie(headers, accessCookie, "", 0, "/");
    setCookie(headers, refreshCookie, "", 0, apiPrefix);
  } else {
    setCookie(
      headers,
      accessCookie,
      data.access.token,
      data.access.expiresAt,
      "/",
    );
    setCookie(headers, refreshCookie, data.refresh, data.expiresAt, apiPrefix);
    setCookie(headers, registrationCookie, "", 0, apiPrefix);
  }
  if (destination) {
    headers.set("Location", destination);
    return new Response(null, { status: 303, headers });
  }
  return Response.json(
    { accessExpiresAt: data.access.expiresAt, expiresAt: data.expiresAt },
    { headers },
  );
}

export async function fetchApplicationSessionRoute(request, env, ctx, forward) {
  const url = new URL(request.url);
  const path = url.pathname;
  const webSignIn = path === "/auth/access" && request.method === "GET";
  const nativeSignIn =
    path === `${apiPrefix}/access` && request.method === "POST";
  if (webSignIn || nativeSignIn) {
    if (
      nativeSignIn &&
      (request.headers.has("Cookie") ||
        request.headers.has("Origin") ||
        request.headers.has("Sec-Fetch-Site"))
    ) {
      return Response.json(
        { code: "AUTHENTICATION_REQUIRED", message: "Sign in to continue." },
        { status: 401 },
      );
    }
    const audience = env.APPLICATION_SESSION_ACCESS_AUD;
    const identity =
      audience && ctx.access?.aud === audience
        ? await ctx.access.getIdentity()
        : undefined;
    // The Static Assets router can forward the signed assertion without ctx.access.
    const verifiedEmail =
      identity?.email ||
      (await accessAssertionEmail(
        request,
        env.APPLICATION_SESSION_ACCESS_ISSUER,
        audience,
      ));
    const email = verifiedEmail
      ? verifiedEmail.trim().toLowerCase()
      : undefined;
    if (!email)
      return Response.json(
        { code: "AUTHENTICATION_REQUIRED", message: "Sign in to continue." },
        { status: 401 },
      );
    const response = await forward(
      new Request(new URL(`${apiPrefix}/bootstrap`, url), { method: "POST" }),
      {
        email,
        sessionRoute: "bootstrap",
      },
    );
    if (!response.ok || nativeSignIn) return response;
    const after = url.searchParams.get("return");
    const destination =
      after?.startsWith("/") &&
      !after.includes("\\") &&
      applicationRouteAllowed(after, "GET") === "shell"
        ? after
        : "/competitions";
    return browserSessionResponse(await response.json(), destination);
  }

  if (path === `${apiPrefix}/config` && request.method === "GET")
    return Response.json({ enabled: true });
  const route = path.slice(apiPrefix.length + 1);
  if (
    !path.startsWith(`${apiPrefix}/`) ||
    (!(route === "registration" && request.method === "GET") &&
      !(
        ["registration", "refresh", "logout"].includes(route) &&
        request.method === "POST"
      ))
  )
    return undefined;

  const native = request.headers.has("Authorization");
  if (
    request.method === "POST" &&
    !native &&
    request.headers.get("Origin") !== url.origin
  ) {
    return Response.json(
      {
        code: "ORIGIN_MISMATCH",
        message: "Submit this request from the app origin.",
      },
      { status: 403 },
    );
  }
  const cookie = cookieValue(
    request,
    route === "registration" ? registrationCookie : refreshCookie,
  );
  const authorization =
    request.headers.get("Authorization") ??
    (cookie ? `Bearer ${cookie}` : undefined);
  const response = await forward(request, {
    sessionRoute: route,
    authorization,
  });
  if (
    native ||
    !response.ok ||
    (route === "registration" && request.method === "GET")
  )
    return response;
  if (route === "logout") {
    const headers = new Headers();
    setCookie(headers, accessCookie, "", 0, "/");
    setCookie(headers, refreshCookie, "", 0, apiPrefix);
    setCookie(headers, registrationCookie, "", 0, apiPrefix);
    return new Response(null, { status: 204, headers });
  }
  return browserSessionResponse(await response.json());
}
