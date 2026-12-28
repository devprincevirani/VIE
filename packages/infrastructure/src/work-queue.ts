import { Logger, type OnApplicationShutdown } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { DelayedError, type Job, Queue, Worker } from "bullmq";
import { ProblemLog } from "./problem-log.js";
import { SendingConnection, startWorker, stopWorker } from "./redis.js";

/** Throw this when a provider says "too many requests". The whole queue waits, not only this job. */
export class RetryLater extends Error {
  constructor(readonly afterMs: number) {
    super(`Try again in ${afterMs} ms`);
  }
}

export interface Attempt {
  /** Starts at 1. */
  number: number;
  isLast: boolean;
  /**
   * Aborted when this process stops. If the job then throws, it runs again and this attempt does
   * not count. A job that does not end within 3 seconds also runs again.
   */
  signal: AbortSignal;
}

export interface WorkQueueOptions<Data> {
  name: string;
  redisUrl: string;
  prefix?: string | undefined;
  /** How many jobs one process runs at once. */
  concurrency: number;
  /** For all processes together. */
  limit?: { max: number; durationMs: number } | undefined;
  attempts?: number | undefined;
  /** Wait before the second attempt. It doubles for each attempt after that. */
  backoffMs?: number | undefined;
  /** How long a process must be silent before another one takes its jobs. */
  stalledAfterMs?: number | undefined;
  run: (data: Data, attempt: Attempt) => Promise<void>;
}

/** Slow work that must survive a restart. A job can run twice after a crash, so it must be safe to repeat. */
export class WorkQueue<Data> implements OnApplicationShutdown {
  readonly #options: WorkQueueOptions<Data>;
  readonly #connection: SendingConnection;
  readonly #queue: Queue;
  readonly #logger: Logger;
  readonly #problems: ProblemLog;
  readonly #stopping = new AbortController();
  #worker?: Worker<Data>;

  constructor(options: WorkQueueOptions<Data>) {
    this.#options = options;
    this.#logger = new Logger(`WorkQueue ${options.name}`);
    this.#problems = new ProblemLog(this.#logger, `The queue ${options.name}`);
    this.#connection = new SendingConnection(options.redisUrl);
    this.#connection.client.on("ready", () => {
      this.#problems.worked();
    });
    this.#queue = new Queue(options.name, {
      prefix: options.prefix ?? "vie",
      connection: this.#connection.client,
      // The check runs only once. If the connection broke at that moment, the queue would stay broken.
      skipVersionCheck: true,
      defaultJobOptions: {
        attempts: options.attempts ?? 3,
        backoff: { type: "exponential", delay: options.backoffMs ?? 1_000 },
        removeOnComplete: true,
        // A failed job that stays would silently stop the same ID from being added again.
        removeOnFail: true,
      },
    });
    this.#queue.on("error", (error) => {
      this.#problems.failed(error);
    });
  }

  /**
   * Adding the same ID again does nothing while the first job waits or runs. Fails with
   * "service_unavailable" within a few seconds while Redis is down. BullMQ does not accept an ID that
   * is a whole number or contains ":".
   */
  async add(id: string, data: Data): Promise<void> {
    try {
      await this.#connection.ready();
      await this.#queue.add(this.#options.name, data, { jobId: id });
    } catch (error) {
      this.#problems.failed(error);
      throw new ProblemException("service_unavailable");
    }
  }

  /** Starts running jobs. A process that only adds jobs does not call this. */
  start(): void {
    const { name, redisUrl, prefix, concurrency, limit, stalledAfterMs } = this.#options;
    this.#worker = startWorker<Data>(
      { name, redisUrl, prefix, concurrency, limit, stalledAfterMs },
      (job, token) => this.#run(job, token),
      this.#problems,
    );
    this.#worker.on("failed", (job, error) => {
      this.#logger.warn({ err: error, job_id: job?.id, attempt: job?.attemptsMade }, "Job failed");
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.#stopping.abort();
    await stopWorker(this.#worker);
    await this.#queue.close();
    this.#connection.close();
  }

  async #run(job: Job<Data>, token?: string): Promise<void> {
    const { signal } = this.#stopping;
    const number = job.attemptsMade + 1;
    try {
      // BullMQ can still hand over a job while it stops. Leave it for another process.
      signal.throwIfAborted();
      await this.#options.run(job.data, {
        number,
        isLast: number >= (job.opts.attempts ?? 1),
        signal,
      });
    } catch (error) {
      if (error instanceof RetryLater) {
        // Redis does not accept a wait of 0.
        const afterMs = Math.max(1, Math.ceil(error.afterMs));
        await this.#worker?.getBackend().setRateLimit(afterMs);
        throw Worker.RateLimitError();
      }
      if (signal.aborted) {
        await job.moveToDelayed(Date.now(), token);
        throw new DelayedError();
      }
      throw error;
    }
  }
}
