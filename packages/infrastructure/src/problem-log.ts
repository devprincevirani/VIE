import type { Logger } from "@nestjs/common";

/** Logs a problem once, however often it repeats, and logs again when it is over. */
export class ProblemLog {
  #failing = false;

  constructor(
    private readonly logger: Logger,
    private readonly what: string,
  ) {}

  failed(error: unknown): void {
    if (this.#failing) return;
    this.#failing = true;
    this.logger.error({ err: error }, `${this.what} failed. Trying again.`);
  }

  worked(): void {
    if (!this.#failing) return;
    this.#failing = false;
    this.logger.log(`${this.what} works again.`);
  }
}
