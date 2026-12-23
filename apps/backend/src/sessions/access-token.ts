import { createHmac, timingSafeEqual } from "node:crypto";
import { apiError } from "../api-errors.ts";

const issuer = "ping-pong";
const audience = "ping-pong-api";
const accessLifetime = 60 * 60;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const keyId = /^[A-Za-z0-9_-]{1,48}$/;
const base64url = /^[A-Za-z0-9_-]+$/;
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

let cachedSigningKeys:
  | {
      rawActive: string | undefined;
      rawKeys: string | undefined;
      value: { active: string; keys: Map<string, Buffer> };
    }
  | undefined;

export function appSessionRequired() {
  return apiError(401, "APPLICATION_SESSION_REQUIRED", "Sign in to continue.");
}

function signingKeys() {
  const rawActive = process.env.APPLICATION_SESSION_KEY_ID;
  const rawKeys = process.env.APPLICATION_SESSION_KEYS;
  if (
    cachedSigningKeys &&
    cachedSigningKeys.rawActive === rawActive &&
    cachedSigningKeys.rawKeys === rawKeys
  ) {
    return cachedSigningKeys.value;
  }
  try {
    const configured = JSON.parse(rawKeys ?? "{}");
    const keys = new Map<string, Buffer>();
    for (const [id, value] of Object.entries(configured)) {
      if (
        !keyId.test(id) ||
        typeof value !== "string" ||
        !base64url.test(value)
      )
        throw new Error();
      const key = Buffer.from(value, "base64url");
      if (key.length < 32 || key.toString("base64url") !== value)
        throw new Error();
      keys.set(id, key);
    }
    if (!rawActive || !keys.has(rawActive)) throw new Error();
    const parsed = { active: rawActive, keys };
    cachedSigningKeys = { rawActive, rawKeys, value: parsed };
    return parsed;
  } catch {
    throw apiError(
      503,
      "SESSION_SIGNING_UNAVAILABLE",
      "Sign-in is temporarily unavailable.",
    );
  }
}

export function requireSessionSigning() {
  signingKeys();
}

export function issueAccessToken(
  session: { id: string; playerId: string; expiresAt: number },
  now: number,
) {
  const { active, keys } = signingKeys();
  const key = keys.get(active);
  if (!key || session.expiresAt <= now) throw appSessionRequired();
  const expiresAt = Math.min(now + accessLifetime, session.expiresAt);
  const header = encode({ alg: "HS256", typ: "JWT", kid: active });
  const claims = encode({
    iss: issuer,
    aud: audience,
    sub: session.playerId,
    sid: session.id,
    iat: now,
    exp: expiresAt,
  });
  const message = `${header}.${claims}`;
  const signature = createHmac("sha256", key)
    .update(message)
    .digest("base64url");
  return { token: `${message}.${signature}`, expiresAt };
}

export function verifyAccessToken(token: string, now: number) {
  const { keys } = signingKeys();
  try {
    const parts = token.split(".");
    const [headerPart, claimsPart, signature] = parts;
    if (
      token.length > 2_048 ||
      parts.length !== 3 ||
      !headerPart ||
      !claimsPart ||
      !signature ||
      signature.length !== 43 ||
      !parts.every((part) => base64url.test(part))
    )
      throw new Error();
    const header = decode(headerPart);
    const key = keys.get(header.kid);
    if (!key || header.alg !== "HS256" || header.typ !== "JWT")
      throw new Error();
    const expected = createHmac("sha256", key)
      .update(`${headerPart}.${claimsPart}`)
      .digest("base64url");
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected)))
      throw new Error();
    const claims = decode(claimsPart);
    if (
      claims.iss !== issuer ||
      claims.aud !== audience ||
      typeof claims.sid !== "string" ||
      !uuid.test(claims.sid) ||
      typeof claims.sub !== "string" ||
      !uuid.test(claims.sub) ||
      !Number.isSafeInteger(claims.iat) ||
      !Number.isSafeInteger(claims.exp) ||
      claims.iat > now ||
      claims.exp <= now ||
      claims.exp <= claims.iat ||
      claims.exp - claims.iat > accessLifetime
    )
      throw new Error();
    return {
      id: claims.sid as string,
      playerId: claims.sub as string,
      expiresAt: claims.exp as number,
    };
  } catch {
    throw appSessionRequired();
  }
}
