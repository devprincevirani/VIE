import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { ImagesRepository } from "../data/images-repository.js";
import { ProcessingQueue } from "./processing-queue.js";

/** Adds photos to the queue again if their job was lost or failed too often. */
@Injectable()
export class RequeueForgotten {
  constructor(
    private readonly images: ImagesRepository,
    private readonly queue: ProcessingQueue,
  ) {}

  async run(): Promise<void> {
    for (const { id: imageId, organizationId } of await this.images.findForgotten()) {
      await this.queue.add(imageId, { imageId, organizationId, requestId: randomUUID() });
    }
  }
}
