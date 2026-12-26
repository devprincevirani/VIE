import { Module } from "@nestjs/common";
import { OutboxSender } from "@vie/infrastructure";
import { Database, QueueConnection } from "../../infrastructure/index.js";
import { ImagesRepository } from "./data/images-repository.js";
import { ImagesWorker } from "./images-worker.js";
import { ProcessImage } from "./use-cases/process-image.js";
import { ProcessingQueue } from "./use-cases/processing-queue.js";
import { RequeueForgotten } from "./use-cases/requeue-forgotten.js";

/** For the worker process. No message goes to the Image service yet, so there is no receiver. */
@Module({
  providers: [
    ImagesRepository,
    ProcessImage,
    RequeueForgotten,
    ImagesWorker,
    {
      provide: ProcessingQueue,
      useFactory: (connection: QueueConnection, processImage: ProcessImage) =>
        new ProcessingQueue(connection, (job) => processImage.run(job)),
      inject: [QueueConnection, ProcessImage],
    },
    {
      provide: OutboxSender,
      useFactory: ({ client }: Database, { redisUrl, prefix }: QueueConnection) =>
        new OutboxSender({ client, redisUrl, prefix }),
      inject: [Database, QueueConnection],
    },
  ],
})
export class ImagesWorkerModule {}
