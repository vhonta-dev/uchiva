import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { fetch, ProxyAgent, type RequestInit } from "undici";
import {
  encryptPayload,
  pushEndpointAllowed,
  type VapidKeys,
  vapidAuthorization,
} from "./web-push.ts";

export type PushMessage =
  | { kind: "switch_hands"; competitionId: string; gameId: string }
  | { kind: "takeover" }
  | {
      kind: "takeover";
      competitionId: string;
      gameId: string;
      scorerName: string;
    };

type Delivery = { endpoint: string; status: number };
type Subscription = { endpoint: string; p256dh: string; auth: string };
const maxSubscriptions = 20;
const maxConcurrentMessages = 4;

@Injectable()
export class PushClient implements OnModuleDestroy {
  private proxy: ProxyAgent | undefined;
  private inFlight = 0;
  private stopped = false;

  publicKey() {
    return this.keys() && process.env.WEB_PUSH_PROXY_URL
      ? process.env.VAPID_PUBLIC_KEY
      : undefined;
  }

  private keys(): VapidKeys | undefined {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return;
    return { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT };
  }

  async onModuleDestroy() {
    this.stopped = true;
    await this.proxy?.destroy();
  }

  private sendRequest(endpoint: string, options: RequestInit) {
    const url = new URL(process.env.WEB_PUSH_PROXY_URL ?? "");
    if (
      url.protocol !== "http:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      throw new Error("Invalid Web Push proxy configuration");
    }
    this.proxy ??= new ProxyAgent({
      uri: url.href,
      connections: 4,
      requestTls: { rejectUnauthorized: true },
      proxyTunnel: true,
    });
    return fetch(endpoint, { ...options, dispatcher: this.proxy });
  }

  // Preserve the existing payload and VAPID format. Proxy CONNECT is used only
  // for validated push endpoints, with TLS terminating at the provider.
  async send(
    subscriptions: readonly Subscription[],
    message: PushMessage,
  ): Promise<Delivery[]> {
    const keys = this.keys();
    const body = new TextEncoder().encode(JSON.stringify(message));
    if (
      !keys ||
      !process.env.WEB_PUSH_PROXY_URL ||
      this.stopped ||
      body.length > 1024 ||
      this.inFlight >= maxConcurrentMessages
    )
      return [];
    this.inFlight++;
    try {
      return await Promise.all(
        subscriptions.slice(0, maxSubscriptions).map(async (subscription) => {
          const { endpoint, p256dh, auth } = subscription;
          if (!pushEndpointAllowed(endpoint)) return { endpoint, status: 0 };
          try {
            const encrypted = await encryptPayload(body, p256dh, auth);
            if (!encrypted) return { endpoint, status: 0 };
            const response = await this.sendRequest(endpoint, {
              method: "POST",
              redirect: "manual",
              headers: {
                Authorization: await vapidAuthorization(endpoint, keys),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: "60",
                Urgency: "high",
              },
              body: encrypted,
              signal: AbortSignal.timeout(8000),
            });
            await response.body?.cancel();
            return { endpoint, status: response.status };
          } catch {
            return { endpoint, status: 0 };
          }
        }),
      );
    } finally {
      this.inFlight--;
    }
  }
}
