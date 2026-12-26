import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { DeleteLeftOvers } from "./use-cases/delete-left-overs.js";
import { ProcessingQueue } from "./use-cases/processing-queue.js";
import { RequeueForgotten } from "./use-cases/requeue-forgotten.js";

const CHECK_INTERVAL_MS = 30_000;
const CLEANING_INTERVAL_MS = 60 * 60 * 1000;

/** Starts the queue and the regular work. */
@Injectable()
export class ImagesWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #logger = new Logger(ImagesWorker.name);
  readonly #timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly queue: ProcessingQueue,
    private readonly requeueForgotten: RequeueForgotten,
    private readonly deleteLeftOvers: DeleteLeftOvers,
  ) {}

  onApplicationBootstrap(): void {
    this.queue.start();
    this.#repeat(CHECK_INTERVAL_MS, "Looking for forgotten photos", () =>
      this.requeueForgotten.run(),
    );
    this.#repeat(CLEANING_INTERVAL_MS, "Deleting old files", () => this.deleteLeftOvers.run());
  }

  onApplicationShutdown(): void {
    for (const timer of this.#timers) clearInterval(timer);
  }

  #repeat(intervalMs: number, name: string, work: () => Promise<void>): void {
    const run = (): void => {
      work().catch((error: unknown) => {
        this.#logger.warn({ err: error }, `${name} failed. Trying again later.`);
      });
    };
    this.#timers.push(setInterval(run, intervalMs));
  }
}
