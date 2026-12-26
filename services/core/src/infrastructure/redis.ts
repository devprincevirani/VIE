import { once } from "node:events";
import type { OnApplicationShutdown, OnModuleInit } from "@nestjs/common";
import { Redis } from "ioredis";

/** Keeps reconnecting on its own, so Core can start and keep running while Redis is down. */
export class RedisConnection implements OnModuleInit, OnApplicationShutdown {
  readonly client: Redis;
  #lastError = new Error("Redis is not connected");

  constructor(url: string) {
    this.client = new Redis(url, {
      lazyConnect: true,
      connectTimeout: 1_500,
      commandTimeout: 1_500,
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
    await Promise.race([this.client.connect(), once(this.client, "error")]).catch(() => undefined);
  }

  async ping(): Promise<void> {
    if (this.client.status !== "ready") throw this.#lastError;
    await this.client.ping();
  }

  onApplicationShutdown(): void {
    this.client.disconnect();
  }
}
