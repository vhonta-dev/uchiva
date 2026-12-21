// Keep pending logout and renewal operations on previously deployed origins.
const storagePrefix =
  window.location.origin === "https://uchiva.vhonta.dev"
    ? "uchiva"
    : "ping-pong";
const renewalKey = `${storagePrefix}-renewal`;
export const signOutKey = `${storagePrefix}-signed-out`;
export const sessionChangeKey = `${storagePrefix}-session-changed`;
let enabled = false;
const ephemeralStorage = new Map<string, string>();
function stored(key: string) {
  try {
    return localStorage.getItem(key) ?? ephemeralStorage.get(key) ?? null;
  } catch {
    return ephemeralStorage.get(key) ?? null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    ephemeralStorage.delete(key);
  } catch {
    ephemeralStorage.set(key, value);
  }
}
function remove(key: string) {
  ephemeralStorage.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* Restricted storage is represented by the ephemeral map. */
  }
}
let pending: Promise<Response | undefined> | undefined;

export async function initializeWebSessions(signal: AbortSignal) {
  const response = await fetch("/api/session/config", {
    signal,
    redirect: "manual",
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json") ||
    (await response.json()).enabled !== true
  ) {
    throw new Error(
      "This server is not ready for Firebase sign-in. Try again on the current Uchiva origin.",
    );
  }
  enabled = true;
  return enabled;
}

export function appSessionsEnabled() {
  return enabled;
}

export function webSignedOut() {
  return enabled && stored(signOutKey) !== null;
}

export function webSignOutPending() {
  return enabled && stored(signOutKey) === "pending";
}

function serialized<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? navigator.locks.request(`${storagePrefix}-session`, task)
    : task();
}

export function renewWebSession() {
  if (pending) return pending;
  pending = serialized(async () => {
    if (webSignedOut()) return;
    // Another tab may already have renewed the shared cookie.
    const profile = await fetch("/api/me", { redirect: "manual" });
    if (profile.ok) return profile;
    const operationId = stored(renewalKey) ?? crypto.randomUUID();
    store(renewalKey, operationId);
    const result = await fetch("/api/session/refresh", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operationId }),
    });
    if (result.ok || result.status === 401) remove(renewalKey);
    return result;
  }).finally(() => {
    pending = undefined;
  });
  return pending;
}

export async function signOutWeb() {
  store(signOutKey, "pending");
  return serialized(async () => {
    const response = await fetch("/api/session/logout", {
      method: "POST",
      redirect: "manual",
    });
    if (!response.ok)
      throw new Error(
        "You’re signed out on this tab. Try again to finish signing out on the server.",
      );
    remove(renewalKey);
    store(signOutKey, "1");
  });
}

export function finishWebSignIn() {
  remove(signOutKey);
  remove(renewalKey);
  store(sessionChangeKey, crypto.randomUUID());
}

// Account deletion already revoked the server session and cleared cookies.
export function finishWebDeletion() {
  remove(renewalKey);
  store(signOutKey, "1");
  store(sessionChangeKey, crypto.randomUUID());
}
