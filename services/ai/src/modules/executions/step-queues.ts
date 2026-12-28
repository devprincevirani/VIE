import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import { ProblemLog, WorkQueue } from "@vie/infrastructure";
import { AI_OPTIONS, type AiOptions } from "../../infrastructure/index.js";
import { Deployments, type QueueLimits } from "../deployments/index.js";
import { FIRST_WAIT_MS, MAX_ATTEMPTS } from "./rules/after-failure.js";
import { RunStep } from "./use-cases/run-step.js";

type RunStepMessage = MessageOf<"ai.run-step.v1">;

/** How soon every worker helps with an AI that a person just added. */
const LOOK_AGAIN_AFTER_MS = 10_000;

/** Each online AI has its own queue, so a slow or busy one never delays the others. */
@Injectable()
export class StepQueues implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #queues = new Map<string, WorkQueue<RunStepMessage>>();
  readonly #problems = new ProblemLog(new Logger(StepQueues.name), "Reading the saved AIs");
  readonly #options: AiOptions;
  #timer?: NodeJS.Timeout;
  #isStopping = false;

  constructor(
    @Inject(AI_OPTIONS) options: AiOptions,
    private readonly deployments: Deployments,
    private readonly runStep: RunStep,
  ) {
    this.#options = options;
  }

  /** The queue of this AI. This process also starts running its steps. */
  open(limits: QueueLimits): WorkQueue<RunStepMessage> {
    const { queue: id, maxRunningCalls, requestsPerMinute } = limits;
    const open = this.#queues.get(id);
    if (open) return open;
    if (this.#isStopping) throw new Error("This process stops");
    const { REDIS_URL, prefix } = this.#options;
    const queue = new WorkQueue<RunStepMessage>({
      name: `ai-${id}`,
      redisUrl: REDIS_URL,
      prefix,
      concurrency: maxRunningCalls,
      ...(requestsPerMinute && { limit: { max: requestsPerMinute, durationMs: 60_000 } }),
      attempts: MAX_ATTEMPTS,
      backoffMs: FIRST_WAIT_MS,
      run: (message, attempt) => this.runStep.run(message, attempt),
    });
    this.#queues.set(id, queue);
    queue.start();
    return queue;
  }

  /** Does not wait, so the worker also starts while the database is down. */
  onApplicationBootstrap(): void {
    void this.#openAll();
  }

  async onApplicationShutdown(): Promise<void> {
    this.#isStopping = true;
    clearTimeout(this.#timer);
    await Promise.all([...this.#queues.values()].map((queue) => queue.onApplicationShutdown()));
  }

  /** Steps can wait in the queue of an AI that only another worker, or an earlier one, opened. */
  async #openAll(): Promise<void> {
    try {
      const saved = await this.deployments.listQueues();
      if (this.#isStopping) return;
      for (const deployment of saved) this.open(deployment);
      this.#problems.worked();
    } catch (error) {
      this.#problems.failed(error);
    }

    if (this.#isStopping) return;
    this.#timer = setTimeout(() => void this.#openAll(), LOOK_AGAIN_AFTER_MS);
  }
}
