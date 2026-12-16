// Keep pending logout and renewal operations on previously deployed origins.
const storagePrefix =
  window.location.origin === "https://uchiva.vhonta.dev"
    ? "uchiva"
    : "ping-pong";
const renewalKey = `${storagePrefix}-renewal`;
export const signOutKey = `${storagePrefix}-signed-out`;
let enabled = false;
let pending: Promise<Response | undefined> | undefined;

export async function initializeWebSessions(signal: AbortSignal) {
  const response = await fetch("/api/session/config", {
    signal,
    redirect: "manual",
  });
  if (
    response.ok &&
    response.headers.get("content-type")?.includes("application/json")
  ) {
    enabled = (await response.json()).enabled === true;
  } else if (
    response.status !== 404 &&
    response.ok === false &&
    response.type !== "opaqueredirect"
  ) {
    throw new Error("Could not check sign-in. Try again.");
  }
  return enabled;
}

export function appSessionsEnabled() {
  return enabled;
}

export function webSignedOut() {
  return enabled && localStorage.getItem(signOutKey) !== null;
}

export function webSignOutPending() {
  return enabled && localStorage.getItem(signOutKey) === "pending";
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
    const operationId = localStorage.getItem(renewalKey) ?? crypto.randomUUID();
    localStorage.setItem(renewalKey, operationId);
    const result = await fetch("/api/session/refresh", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operationId }),
    });
    if (result.ok || result.status === 401) localStorage.removeItem(renewalKey);
    return result;
  }).finally(() => {
    pending = undefined;
  });
  return pending;
}

export async function signOutWeb() {
  localStorage.setItem(signOutKey, "pending");
  return serialized(async () => {
    const response = await fetch("/api/session/logout", {
      method: "POST",
      redirect: "manual",
    });
    if (!response.ok)
      throw new Error(
        "You’re signed out on this tab. Try again to finish signing out on the server.",
      );
    localStorage.removeItem(renewalKey);
    localStorage.setItem(signOutKey, "1");
  });
}

export function startWebSignIn() {
  localStorage.removeItem(signOutKey);
  localStorage.removeItem(renewalKey);
  window.location.assign(
    `/auth/access?return=${encodeURIComponent(window.location.pathname)}`,
  );
}
