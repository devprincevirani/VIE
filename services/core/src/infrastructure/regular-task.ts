import { setTimeout as delay } from "node:timers/promises";
import { Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";

/** Repeats work until this process stops. A failure is logged, and the next round tries again. */
export class RegularTask implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #logger = new Logger(RegularTask.name);
  readonly #stopping = new AbortController();
  #loop = Promise.resolve();

  constructor(
    private readonly name: string,
    private readonly intervalMs: number,
    private readonly work: () => Promise<void>,
  ) {}

  onApplicationBootstrap(): void {
    this.#loop = this.#run();
  }

  async onApplicationShutdown(): Promise<void> {
    this.#stopping.abort();
    await this.#loop;
  }

  async #run(): Promise<void> {
    const { signal } = this.#stopping;
    while (!signal.aborted) {
      try {
        await this.work();
      } catch (error) {
        this.#logger.warn({ err: error }, `${this.name} failed. Trying again.`);
      }
      await delay(this.intervalMs, undefined, { signal }).catch(() => undefined);
    }
  }
}
