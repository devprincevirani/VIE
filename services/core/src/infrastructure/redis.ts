import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import type { OnApplicationShutdown, OnModuleInit } from "@nestjs/common";
import { timeLimit } from "@vie/infrastructure";
import { Redis } from "ioredis";

const CONNECT_TIMEOUT_MS = timeLimit(1_500);

/** Keeps reconnecting on its own, so Core can start and keep running while Redis is down. */
export class RedisConnection implements OnModuleInit, OnApplicationShutdown {
  readonly client: Redis;
  #lastError = new Error("Redis is not connected");

  constructor(url: string) {
    this.client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: timeLimit(1_500),
      // Replaces a connection that has gone silent, because it may never work again.
      socketTimeout: timeLimit(5_000),
      // Commands fail at once while Redis is down, instead of waiting for it to return.
      enableOfflineQueue: false,
      retryStrategy: (attempt) => Math.min(attempt * 100, 2_000),
    });
    // ioredis repeats this event on every attempt, so ping() reports it instead of a log line here.
    this.client.on("error", (error) => {
      this.#lastError = error;
    });
  }

  /** Waits for the first attempt only, so the first status answer after a start is correct. */
  async onModuleInit(): Promise<void> {
    await Promise.race([
      this.client.connect(),
      once(this.client, "error"),
      // While Redis loads its data after a restart, connect() waits and reports no error.
      delay(CONNECT_TIMEOUT_MS, undefined, { ref: false }),
    ]).catch(() => undefined);
  }

  async ping(): Promise<void> {
    if (this.client.status !== "ready") throw this.#lastError;
    await this.client.ping();
  }

  onApplicationShutdown(): void {
    this.client.disconnect();
  }
}
