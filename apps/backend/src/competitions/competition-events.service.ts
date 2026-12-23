import type { ServerResponse } from "node:http";
import {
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

type Subscriber = { send(frame: string): void; close(): void };
const ready = "event: ready\ndata: {}\n\n";

@Injectable()
export class CompetitionEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CompetitionEventsService.name);
  private client: Client | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectDelayMs = initialReconnectDelayMs;
  private stopped = false;
  private listening = false;
  private readonly subscribers = new Map<string, Set<Subscriber>>();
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
        const frame = `event: competition-changed\ndata: ${JSON.stringify({ revision })}\n\n`;
        for (const subscriber of this.subscribers.get(id) ?? [])
          subscriber.send(frame);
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
      for (const subscribers of this.subscribers.values()) {
        for (const subscriber of subscribers) subscriber.send(ready);
      }
    } catch {
      disconnect();
    }
  }

  subscribe(
    id: string,
    response: ServerResponse,
    expiresAt: number,
    initialRevision?: number,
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
    const heartbeat = setInterval(
      () => subscriber.send("event: heartbeat\ndata: {}\n\n"),
      heartbeatMs,
    );
    const expiry = setTimeout(() => subscriber.close(), remaining);
    subscribers.add(subscriber);
    this.subscribers.set(id, subscribers);
    this.count++;
    response.once("close", remove);
    response.once("error", remove);
    subscriber.send(
      initialRevision === undefined
        ? ready
        : `event: ready\ndata: ${JSON.stringify({ revision: initialRevision })}\n\n`,
    );
  }
}
