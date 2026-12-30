import { ApiError } from "@/shared/api/request";
import {
  deletePushSubscription,
  fetchPushPublicKey,
  type PushSubscriptionBody,
  savePushSubscription,
} from "../api/push.client";

function serviceWorkerSupported() {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator;
}

export function pushSupported() {
  return (
    serviceWorkerSupported() &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** iOS only offers Web Push to a dashboard opened from the Home Screen. */
export function needsHomeScreenInstall() {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
  return ios && !standalone;
}

export async function registerServiceWorker() {
  if (!serviceWorkerSupported()) return undefined;
  return navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
}

export async function currentPushSubscription() {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function sameKey(current: ArrayBuffer | null, expected: Uint8Array) {
  if (!current || current.byteLength !== expected.length) return false;
  const bytes = new Uint8Array(current);
  return bytes.every((byte, index) => byte === expected[index]);
}

function subscriptionBody(
  subscription: PushSubscription,
): PushSubscriptionBody {
  const { endpoint, keys } = subscription.toJSON();
  const p256dh = keys?.p256dh;
  const auth = keys?.auth;
  if (!endpoint || !p256dh || !auth)
    throw new ApiError(
      "This browser could not set up alerts. Try again.",
      0,
      "PUSH_SETUP_FAILED",
    );
  return { endpoint, keys: { p256dh, auth } };
}

/**
 * Pass the result of `Notification.requestPermission()` called directly in the
 * tap handler, because browsers only prompt from a user gesture.
 */
export async function enableSwitchHandsAlerts(
  permission: Promise<NotificationPermission>,
) {
  if ((await permission) !== "granted")
    throw new ApiError(
      "Notifications are blocked. Allow them for Uchiva in your device settings, then try again.",
      0,
      "PUSH_BLOCKED",
    );
  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await fetchPushPublicKey();
  const applicationServerKey = base64UrlToBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (
    subscription &&
    !sameKey(subscription.options.applicationServerKey, applicationServerKey)
  ) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  });
  try {
    await savePushSubscription(subscriptionBody(subscription));
  } catch (error) {
    await subscription.unsubscribe().catch(() => false);
    throw error;
  }
  return subscription.endpoint;
}

/**
 * Removes the server registration first, then the browser subscription. The
 * browser side is always removed, so the push service rejects later alerts even
 * if the server could not be reached.
 */
export async function disableSwitchHandsAlerts() {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  try {
    await deletePushSubscription(subscription.endpoint);
  } catch {
    // The server deletes the subscription when the push service reports it gone.
  } finally {
    await subscription.unsubscribe().catch(() => false);
  }
}

/** Drops the browser subscription when the server can no longer be called. */
export async function forgetPushSubscription() {
  const subscription = await currentPushSubscription();
  await subscription?.unsubscribe().catch(() => false);
}
