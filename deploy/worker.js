import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import {
  avatarHostname,
  fetchAvatar,
  fetchSerializedAvatar,
  serializedAvatarOwner,
} from "./avatar-gateway.js";
import { CompetitionEventRelay } from "./competition-events.js";
import { d1Hostname, fetchD1 } from "./d1-gateway.js";
import { fetchPrivateSite, runScheduledDeletion } from "./private-site.js";
import { fetchPush, pushHostname } from "./push-gateway.js";

const PORT = 8080;
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;
const STARTUP_TIMEOUT_MS = 25_000;

export class D1Gateway extends WorkerEntrypoint {
  fetch(request) {
    return fetchD1(request, this.env.DB);
  }
}

export class AvatarGateway extends WorkerEntrypoint {
  fetch(request) {
    const owner = serializedAvatarOwner(request);
    if (owner)
      return this.env.AVATAR_OPERATIONS.getByName(owner).fetch(request);
    return fetchAvatar(request, this.env.AVATARS);
  }
}

export class AvatarOperations extends DurableObject {
  fetch(request) {
    // Keep an upload that already started ahead of the account-wide purge.
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        return await fetchSerializedAvatar(
          request,
          this.env.DB,
          this.env.AVATARS,
        );
      } catch {
        return new Response(null, { status: 503 });
      }
    });
  }
}

export class PushGateway extends WorkerEntrypoint {
  fetch(request) {
    return fetchPush(request, this.env);
  }
}

export class CompetitionEvents extends DurableObject {
  relay = new CompetitionEventRelay();

  fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/subscribe") {
      return new Response(null, { status: 404 });
    }
    const expiry = url.searchParams.get("expires");
    return this.relay.subscribe(
      expiry === null ? undefined : Number(expiry) * 1_000 - Date.now(),
    );
  }

  publish(revision) {
    this.relay.publish(revision);
  }
}

export class PingPong extends DurableObject {
  starting;

  async fetch(request) {
    const container = this.ctx.container;
    if (!container) {
      return new Response("Service unavailable", { status: 503 });
    }

    try {
      this.starting ??= this.waitForBackend(container).finally(() => {
        this.starting = undefined;
      });
      await this.starting;
    } catch {
      return new Response("Service unavailable", { status: 503 });
    }

    const url = new URL(request.url);
    url.protocol = "http:";
    url.host = "container";
    const forwarded = new Request(url, request);
    forwarded.headers.delete("Host");
    return container.getTcpPort(PORT).fetch(forwarded);
  }

  async waitForBackend(container) {
    await container.interceptOutboundHttp(
      d1Hostname,
      this.ctx.exports.D1Gateway,
    );
    await container.interceptOutboundHttp(
      avatarHostname,
      this.ctx.exports.AvatarGateway,
    );
    await container.interceptOutboundHttp(
      pushHostname,
      this.ctx.exports.PushGateway,
    );
    // TODO - check blue/green rollout options
    const info = await container.inspect();
    if (info?.image && info.image !== container.images.base) {
      await container.destroy();
    }
    if (!container.running) {
      container.start({
        image: container.images.base,
        instance: "basic",
        enableInternet: false,
        env: Object.fromEntries(
          [
            "APPLICATION_SESSION_KEY_ID",
            "APPLICATION_SESSION_KEYS",
            "APPLICATION_SESSION_RECOVERY_KEY",
            "VAPID_PUBLIC_KEY",
          ].flatMap((name) =>
            typeof this.env[name] === "string" ? [[name, this.env[name]]] : [],
          ),
        ),
      });
    }
    await container.setInactivityTimeout(IDLE_TIMEOUT_MS);

    const port = container.getTcpPort(PORT);
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const response = await port
        .fetch("http://container/api/health", {
          signal: AbortSignal.timeout(1000),
        })
        .catch(() => undefined);
      await response?.body?.cancel();
      if (response?.ok) return;
      await scheduler.wait(250);
    }

    throw new Error("Backend did not become ready");
  }
}

export default { fetch: fetchPrivateSite, scheduled: runScheduledDeletion };
