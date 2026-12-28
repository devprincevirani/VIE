import type { Readable } from "node:stream";
import { Injectable } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import { FileTooLargeError, LocalFileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { readOriginalKey } from "../rules/storage-keys.js";

/** Saves the file that a browser sends to an upload link. The caller has checked the link. */
@Injectable()
export class SaveUpload {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: LocalFileStorage,
  ) {}

  async run(key: string, maxBytes: number, content: Readable): Promise<void> {
    const owner = readOriginalKey(key);
    if (!owner) throw new ProblemException("not_found");
    /** Runs work only if the upload was not marked complete, and keeps it that way meanwhile. */
    const whileWaiting = (work: () => Promise<void>): Promise<void> =>
      this.database.asOrganization(owner.organizationId, async (tx) => {
        if (!(await this.images.lock(tx, owner.imageId, "waiting_for_upload"))) {
          throw new ProblemException("conflict", "This upload is already complete.");
        }
        await work();
      });

    // Once before the file is read, so a useless upload stops early, and once when it is kept.
    await whileWaiting(() => Promise.resolve());
    try {
      await this.storage.saveUpload({ key, content, maxBytes, keep: whileWaiting });
    } catch (error) {
      if (!(error instanceof FileTooLargeError)) throw error;
      throw new ProblemException("payload_too_large", "The file is larger than announced.");
    }
  }
}
