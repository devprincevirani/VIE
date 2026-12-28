import { Injectable } from "@nestjs/common";
import type { Image } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { originalKey } from "../rules/storage-keys.js";
import { ProcessingQueue } from "./processing-queue.js";
import { toImage } from "./to-image.js";

@Injectable()
export class CompleteUpload {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
    private readonly queue: ProcessingQueue,
  ) {}

  async run(organizationId: string, imageId: string, requestId: string): Promise<Image> {
    const image = await this.database.asOrganization(organizationId, async (tx) => {
      if (await this.images.lock(tx, imageId, "waiting_for_upload")) {
        const file = await this.storage.getInfo(originalKey(organizationId, imageId));
        if (!file) throw new ProblemException("conflict", "The file was not uploaded yet.");
        await this.images.startProcessing(tx, imageId, file.sizeBytes);
      }
      return this.images.find(tx, imageId);
    });
    if (!image) throw new ProblemException("not_found", "There is no such photo.");

    if (image.status === "processing") {
      // Not awaited, and an error is no problem: while Redis is down, the queue logs that, and the
      // worker's regular check adds the photo later.
      this.queue.add(imageId, { imageId, organizationId, requestId }).catch(() => undefined);
    }
    return toImage(image, this.storage);
  }
}
