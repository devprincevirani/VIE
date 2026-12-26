import { WorkQueue } from "@vie/infrastructure";
import type { QueueConnection } from "../../../infrastructure/index.js";

export interface ProcessingJob {
  imageId: string;
  organizationId: string;
  requestId: string;
}

/** The HTTP process adds photos to this queue, and the worker processes them. */
export class ProcessingQueue extends WorkQueue<ProcessingJob> {
  constructor(
    { redisUrl, prefix }: QueueConnection,
    run: (job: ProcessingJob) => Promise<void> = () =>
      Promise.reject(new Error("Only the worker processes photos")),
  ) {
    // One at a time, because a large HEIC photo can take 700 MB of memory. Start more workers to go
    // faster.
    super({ name: "image-processing", redisUrl, prefix, concurrency: 1, run });
  }
}
