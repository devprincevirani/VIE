import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { Injectable } from "@nestjs/common";
import { saveMessage } from "@vie/infrastructure";
import type { Prisma } from "../../../generated/prisma/client.js";
import { Database } from "../../../infrastructure/index.js";
import { type Photo, PhotoRejected, processPhoto } from "../../../processing/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { copyKey } from "../rules/storage-keys.js";
import type { ProcessingJob } from "./processing-queue.js";

/**
 * Safe to run twice for one photo, even at the same time: only the first job saves something. If
 * the photo is deleted meanwhile, nothing is saved.
 *
 * Any error except PhotoRejected, such as a full disk, says nothing about the photo. It stays
 * `processing`, also after the last attempt, and the regular check adds it again.
 */
@Injectable()
export class ProcessImage {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
  ) {}

  async run({ imageId, organizationId, requestId }: ProcessingJob): Promise<void> {
    const image = await this.database.asOrganization(organizationId, (tx) =>
      this.images.find(tx, imageId),
    );
    if (image?.status !== "processing") return;

    const original = await buffer(await this.storage.read(image.storageKey));
    const sha256 = createHash("sha256").update(original).digest("hex");

    let photo: Photo;
    try {
      photo = await processPhoto(original);
    } catch (error) {
      if (!(error instanceof PhotoRejected)) throw error;
      const { reason } = error;
      await this.database.asOrganization(organizationId, async (tx) => {
        if (!(await this.images.lock(tx, imageId, "processing"))) return;
        await this.images.markRejected(tx, imageId, reason, sha256);
        await saveMessage(tx, {
          name: "core.image-rejected.v1",
          organizationId,
          requestId,
          payload: { image_id: imageId, reason },
        });
      });
      return;
    }

    const { contentType, width, height } = photo;
    await this.database.asOrganization(organizationId, async (tx) => {
      if (!(await this.images.lock(tx, imageId, "processing"))) return;
      const copies: Prisma.ImageDerivativeCreateManyInput[] = [];
      for (const { data, ...copy } of photo.copies) {
        const storageKey = copyKey(organizationId, imageId, copy.kind);
        await this.storage.write({ key: storageKey, content: Readable.from([data]) });
        copies.push({ ...copy, organizationId, imageId, storageKey, sizeBytes: data.length });
      }
      await this.images.markReady(tx, imageId, { contentType, width, height, sha256 }, copies);
      await saveMessage(tx, {
        name: "core.image-ready.v1",
        organizationId,
        requestId,
        payload: { image_id: imageId, width, height },
      });
    });
  }
}
