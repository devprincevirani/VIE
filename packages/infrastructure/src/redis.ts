import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { type Job, Worker } from "bullmq";
import { Redis } from "ioredis";
import type { ProblemLog } from "./problem-log.js";
import { timeLimit } from "./time-limits.js";

const SEND_LIMIT_MS = timeLimit(2_000);
const STOP_LIMIT_MS = 3_000;
const retryStrategy = (attempt: number): number => Math.min(attempt * 200, 2_000);

/**
 * For adding jobs. While Redis is down, everything fails within about two seconds, so a request or
 * a database transaction never waits longer. It reconnects on its own.
 */
export class SendingConnection {
  readonly client: Redis;

  constructor(url: string) {
    this.client = new Redis(url, {
      enableOfflineQueue: false,
      connectTimeout: SEND_LIMIT_MS,
      commandTimeout: SEND_LIMIT_MS,
      // Replaces a connection that has gone silent, because it may never work again.
      socketTimeout: timeLimit(5_000),
      retryStrategy,
    });
    // ioredis repeats this event on every attempt. ready() reports it to whoever needs Redis.
    this.client.on("error", () => undefined);
    // Many calls can wait in ready() at the same time. BullMQ adds to this number, so 0 is not possible.
    this.client.setMaxListeners(1_000);
  }

  /** Call this before each command. Without it, BullMQ waits for the first connection for ever. */
  async ready(): Promise<void> {
    if (this.client.status === "ready") return;
    try {
      await once(this.client, "ready", { signal: AbortSignal.timeout(SEND_LIMIT_MS) });
    } catch (error) {
      throw new Error("Redis is not connected", { cause: error });
    }
  }

  close(): void {
    this.client.disconnect();
  }
}

export interface WorkerSettings {
  name: string;
  redisUrl: string;
  prefix: string | undefined;
  concurrency: number;
  limit?: { max: number; durationMs: number } | undefined;
  /** When a process dies, another one takes its jobs after this time, or at most twice this time. */
  stalledAfterMs: number | undefined;
  backoff?: (attemptsMade: number) => number;
}

/** For running jobs. It waits for Redis as long as needed. */
export function startWorker<Data>(
  {
    name,
    redisUrl,
    prefix = "vie",
    concurrency,
    limit,
    stalledAfterMs = 30_000,
    backoff,
  }: WorkerSettings,
  run: (job: Job<Data>, token?: string) => Promise<void>,
  problems: ProblemLog,
): Worker<Data> {
  const worker = new Worker<Data>(name, run, {
    prefix,
    concurrency,
    connection: {
      url: redisUrl,
      maxRetriesPerRequest: null,
      // Longer than the 10 seconds that BullMQ waits for a new job in one command.
      socketTimeout: timeLimit(15_000),
      retryStrategy,
    },
    lockDuration: stalledAfterMs,
    stalledInterval: stalledAfterMs,
    maxStalledCount: 10,
    // BullMQ checks for a pause only when the worker has a limit.
    limiter: limit
      ? { max: limit.max, duration: limit.durationMs }
      : { max: Number.MAX_SAFE_INTEGER, duration: 1_000 },
    ...(backoff && { settings: { backoffStrategy: backoff } }),
  });
  worker.on("error", (error) => {
    // Closing the connection by force makes the last commands fail, which is not a problem.
    if (!worker.closing) problems.failed(error);
  });
  // The worker's own "ready" event comes only once, this one after every new connection.
  worker.getBackend().on("ready", () => {
    problems.worked();
  });
  // Not every error loses the connection, so a job that starts also shows that the problem is over.
  worker.on("active", () => {
    problems.worked();
  });
  return worker;
}

/** Lets current jobs finish, but never for long. Another process takes over what is left. */
export async function stopWorker(worker: Worker | undefined): Promise<void> {
  if (!worker) return;
  const stopped = await Promise.race([
    worker.close().then(() => true),
    delay(STOP_LIMIT_MS, false, { ref: false }),
  ]);
  // close() waits for a job that does not end, and for Redis while it is down.
  if (!stopped) await worker.getBackend().close(true);
}
