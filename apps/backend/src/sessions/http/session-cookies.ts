import type { IncomingMessage, ServerResponse } from "node:http";
import { apiError } from "../../api-errors.ts";

const accessCookie = "__Host-uchiva-access";
const refreshCookie = "__Secure-uchiva-refresh";
const registrationCookie = "__Secure-uchiva-registration";
const sessionPath = "/api/session";

export function appOrigin() {
  return process.env.APPLICATION_SESSION_ORIGIN ?? "https://uchiva.vhonta.dev";
}

export function browserRequest(request: IncomingMessage) {
  return (
    request.headers.origin !== undefined || request.headers.cookie !== undefined
  );
}

export function verifyRequestOrigin(request: IncomingMessage) {
  const { origin, cookie } = request.headers;
  if (
    request.method === "GET" ||
    request.method === "HEAD" ||
    request.method === "OPTIONS"
  )
    return;
  if (
    (origin !== undefined && origin !== appOrigin()) ||
    (cookie !== undefined && origin !== appOrigin())
  ) {
    throw apiError(
      403,
      "ORIGIN_MISMATCH",
      "Submit this request from the app origin.",
      { messageKey: "origin.request" },
    );
  }
}

function cookieValue(request: IncomingMessage, name: string) {
  const matches = (request.headers.cookie?.split(";") ?? [])
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith(`${name}=`));
  if (matches.length !== 1) return undefined;
  const value = matches[0]?.slice(name.length + 1);
  return value && value.length <= 2048 && /^[a-zA-Z0-9._-]+$/.test(value)
    ? value
    : undefined;
}

export const accessCredential = (request: IncomingMessage) =>
  cookieValue(request, accessCookie);
export const refreshCredential = (request: IncomingMessage) =>
  cookieValue(request, refreshCookie);
export const registrationCredential = (request: IncomingMessage) =>
  cookieValue(request, registrationCookie);

function cookie(name: string, value: string, expiresAt: number, path: string) {
  const maxAge = value
    ? Math.max(0, expiresAt - Math.floor(Date.now() / 1000))
    : 0;
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookies(response: ServerResponse) {
  response.setHeader("Set-Cookie", [
    cookie(accessCookie, "", 0, "/"),
    cookie(refreshCookie, "", 0, sessionPath),
    cookie(registrationCookie, "", 0, sessionPath),
  ]);
}

export function setRegistrationCookie(
  response: ServerResponse,
  token: string,
  expiresAt: number,
) {
  response.setHeader("Set-Cookie", [
    cookie(accessCookie, "", 0, "/"),
    cookie(refreshCookie, "", 0, sessionPath),
    cookie(registrationCookie, token, expiresAt, sessionPath),
  ]);
}

export function setSessionCookies(
  response: ServerResponse,
  data: {
    access: { token: string; expiresAt: number };
    refresh: string;
    expiresAt: number;
  },
) {
  response.setHeader("Set-Cookie", [
    cookie(accessCookie, data.access.token, data.access.expiresAt, "/"),
    cookie(refreshCookie, data.refresh, data.expiresAt, sessionPath),
    cookie(registrationCookie, "", 0, sessionPath),
  ]);
}
