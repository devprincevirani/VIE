import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import { WorkQueue } from "@vie/infrastructure";
import { AI_OPTIONS, type AiOptions } from "../../infrastructure/index.js";
import { Deployments } from "../deployments/index.js";
import { FIRST_WAIT_MS, MAX_ATTEMPTS } from "./rules/after-failure.js";
import { RunStep } from "./use-cases/run-step.js";

type RunStepMessage = MessageOf<"ai.run-step.v1">;

/** One queue for each deployment, so a slow or busy one never delays the others. */
@Injectable()
export class StepQueues implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #queues: Map<string, WorkQueue<RunStepMessage>>;

  constructor(
    @Inject(AI_OPTIONS) { REDIS_URL, prefix }: AiOptions,
    deployments: Deployments,
    runStep: RunStep,
  ) {
    this.#queues = new Map(
      deployments.all.map((deployment) => {
        const { name, maxRunningCalls, requestsPerMinute } = deployment;
        const queue = new WorkQueue<RunStepMessage>({
          name: `ai-${name}`,
          redisUrl: REDIS_URL,
          prefix,
          concurrency: maxRunningCalls,
          ...(requestsPerMinute && { limit: { max: requestsPerMinute, durationMs: 60_000 } }),
          attempts: MAX_ATTEMPTS,
          backoffMs: FIRST_WAIT_MS,
          run: (message, attempt) => runStep.run(deployment, message, attempt),
        });
        return [name, queue];
      }),
    );
  }

  find(deployment: string): WorkQueue<RunStepMessage> | undefined {
    return this.#queues.get(deployment);
  }

  onApplicationBootstrap(): void {
    for (const queue of this.#queues.values()) queue.start();
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([...this.#queues.values()].map((queue) => queue.onApplicationShutdown()));
  }
}
