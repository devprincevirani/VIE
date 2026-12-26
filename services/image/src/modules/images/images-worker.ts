import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { ProcessingQueue } from "./use-cases/processing-queue.js";
import { RequeueForgotten } from "./use-cases/requeue-forgotten.js";

const CHECK_INTERVAL_MS = 30_000;

/** Starts the queue and the regular check. */
@Injectable()
export class ImagesWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly #logger = new Logger(ImagesWorker.name);
  #timer?: NodeJS.Timeout;

  constructor(
    private readonly queue: ProcessingQueue,
    private readonly requeueForgotten: RequeueForgotten,
  ) {}

  onApplicationBootstrap(): void {
    this.queue.start();
    this.#timer = setInterval(() => {
      this.requeueForgotten.run().catch((error: unknown) => {
        this.#logger.warn({ err: error }, "Looking for forgotten photos failed");
      });
    }, CHECK_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.#timer);
  }
}
