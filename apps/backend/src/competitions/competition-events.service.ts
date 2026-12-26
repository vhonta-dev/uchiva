import type { ServerResponse } from "node:http";
import {
  HttpException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Client } from "pg";
import { apiError } from "../api-errors.ts";
import { postgresConfig } from "../infrastructure/database/postgres.ts";

const channel = "uchiva_competition_revision";
const leaseMs = 840_000;
const heartbeatMs = 15_000;
const backpressureTimeoutMs = 10_000;
const initialReconnectDelayMs = 1_000;
const maxReconnectDelayMs = 30_000;
const maxPerCompetition = 24;
const maxSubscribers = 96;

type Projection = { revision: number; fingerprint: string };
type ProjectionPolicy = {
  sessionId: string;
  projection: Projection;
  read(): Promise<Projection>;
};
type Subscriber = {
  policy: ProjectionPolicy;
  send(frame: string): void;
  close(): void;
};
const ready = "event: ready\ndata: {}\n\n";

function changed(revision: number) {
  return `event: competition-changed\ndata: ${JSON.stringify({ revision })}\n\n`;
}

@Injectable()
export class CompetitionEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CompetitionEventsService.name);
  private client: Client | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectDelayMs = initialReconnectDelayMs;
  private stopped = false;
  private listening = false;
  private readonly subscribers = new Map<string, Set<Subscriber>>();
  private readonly refreshing = new Map<
    string,
    { pending: boolean; reconnect: boolean }
  >();
  private count = 0;

  async onModuleInit() {
    await this.connect();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    for (const subscribers of this.subscribers.values()) {
      for (const subscriber of subscribers) subscriber.close();
    }
    const client = this.client;
    this.client = undefined;
    await client?.end().catch(() => undefined);
  }

  private async connect() {
    if (this.stopped || this.client) return;
    const client = new Client({
      ...postgresConfig("runtime"),
      application_name: "uchiva-events",
      keepAlive: true,
    });
    this.client = client;
    const disconnect = () => {
      if (this.client !== client) return;
      this.client = undefined;
      this.listening = false;
      const delay = this.reconnectDelayMs;
      this.reconnectDelayMs = Math.min(
        this.reconnectDelayMs * 2,
        maxReconnectDelayMs,
      );
      if (!this.stopped) {
        this.logger.warn(
          `Competition events listener disconnected; reconnecting in ${delay}ms.`,
        );
      }
      void client
        .end()
        .catch(() => undefined)
        .finally(() => {
          if (this.stopped) return;
          this.reconnectTimer = setTimeout(() => void this.connect(), delay);
          this.reconnectTimer.unref();
        });
    };
    client.on("error", disconnect);
    client.on("end", disconnect);
    client.on("notification", (message) => {
      if (
        this.client !== client ||
        message.channel !== channel ||
        !message.payload
      )
        return;
      try {
        const { id, revision } = JSON.parse(message.payload);
        if (
          typeof id !== "string" ||
          !Number.isSafeInteger(revision) ||
          revision < 0
        )
          return;
        this.refresh(id);
      } catch {
        // Hints are advisory; invalid payloads cannot alter saved state.
      }
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${channel}`);
      if (this.client !== client || this.stopped) return;
      this.listening = true;
      this.reconnectDelayMs = initialReconnectDelayMs;
      for (const id of this.subscribers.keys()) this.refresh(id, true);
    } catch {
      disconnect();
    }
  }

  private refresh(id: string, reconnect = false) {
    const current = this.refreshing.get(id);
    if (current) {
      current.pending = true;
      current.reconnect ||= reconnect;
      return;
    }
    const state = { pending: false, reconnect: false };
    this.refreshing.set(id, state);
    void this.refreshSubscribers(id, reconnect).finally(() => {
      this.refreshing.delete(id);
      if (state.pending && !this.stopped && this.subscribers.has(id))
        this.refresh(id, state.reconnect);
    });
  }

  private async refreshSubscribers(id: string, reconnect: boolean) {
    const group = this.subscribers.get(id);
    if (!group) return;
    const reads = new Map<string, Promise<Projection>>();
    await Promise.all(
      [...group].map(async (subscriber) => {
        const { policy } = subscriber;
        try {
          const read = reads.get(policy.sessionId) ?? policy.read();
          reads.set(policy.sessionId, read);
          const projection = await read;
          if (!group.has(subscriber)) return;
          const previous = policy.projection;
          policy.projection = projection;
          if (reconnect) subscriber.send(ready);
          else if (projection.fingerprint !== previous.fingerprint) {
            subscriber.send(
              projection.revision > previous.revision
                ? changed(projection.revision)
                : ready,
            );
          }
        } catch (error) {
          if (
            error instanceof HttpException &&
            [401, 403, 404].includes(error.getStatus())
          ) {
            subscriber.close();
          } else {
            this.logger.warn("Could not recheck competition live updates.");
          }
        }
      }),
    );
  }

  subscribe(
    id: string,
    response: ServerResponse,
    expiresAt: number,
    policy: ProjectionPolicy,
  ) {
    const remaining = Math.min(leaseMs, expiresAt * 1000 - Date.now());
    if (remaining <= 0 || !Number.isFinite(remaining)) {
      throw apiError(
        401,
        "APPLICATION_SESSION_REQUIRED",
        "Sign in to continue.",
      );
    }
    const subscribers = this.subscribers.get(id) ?? new Set<Subscriber>();
    if (
      !this.listening ||
      this.stopped ||
      this.count >= maxSubscribers ||
      subscribers.size >= maxPerCompetition
    ) {
      throw apiError(
        503,
        "LIVE_UPDATES_UNAVAILABLE",
        "Live updates are temporarily unavailable.",
      );
    }
    response.statusCode = 200;
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "private, no-store, no-transform");
    response.setHeader("X-Accel-Buffering", "no");

    let paused = false;
    let pendingFrame: string | undefined;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;

    const onDrain = () => {
      clearTimeout(drainTimer);
      drainTimer = undefined;
      paused = false;
      if (response.destroyed) {
        subscriber.close();
        return;
      }
      if (pendingFrame !== undefined) {
        const next = pendingFrame;
        pendingFrame = undefined;
        subscriber.send(next);
      }
    };

    const remove = () => {
      if (!subscribers.delete(subscriber)) return;
      clearInterval(heartbeat);
      clearTimeout(expiry);
      clearTimeout(drainTimer);
      response.off("drain", onDrain);
      this.count--;
      if (!subscribers.size) this.subscribers.delete(id);
    };

    const subscriber: Subscriber = {
      policy,
      send(frame) {
        if (response.destroyed) {
          subscriber.close();
          return;
        }
        if (paused) {
          if (!pendingFrame || !frame.startsWith("event: heartbeat")) {
            pendingFrame = frame;
          }
          return;
        }
        if (!response.write(frame)) {
          paused = true;
          drainTimer = setTimeout(
            () => subscriber.close(),
            backpressureTimeoutMs,
          );
          drainTimer.unref();
          response.once("drain", onDrain);
        }
      },
      close() {
        remove();
        if (!response.destroyed) response.end();
      },
    };
    const heartbeat = setInterval(() => {
      subscriber.send("event: heartbeat\ndata: {}\n\n");
      this.refresh(id);
    }, heartbeatMs);
    const expiry = setTimeout(() => subscriber.close(), remaining);
    subscribers.add(subscriber);
    this.subscribers.set(id, subscribers);
    this.count++;
    response.once("close", remove);
    response.once("error", remove);
    subscriber.send(
      `event: ready\ndata: ${JSON.stringify({ revision: policy.projection.revision })}\n\n`,
    );
    this.refresh(id);
  }
}
