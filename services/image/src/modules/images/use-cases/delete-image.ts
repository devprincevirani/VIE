import { Injectable } from "@nestjs/common";
import { Database } from "../../../infrastructure/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { COPY_KINDS, copyKey, originalKey } from "../rules/storage-keys.js";

@Injectable()
export class DeleteImage {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
  ) {}

  /**
   * Deletes the files before the row, so a photo that VIE no longer knows has no files left. After
   * an error the row is still there, and the photo can be deleted again. The lock makes an upload
   * or a job that is busy with this photo wait, and then stop. Returns false if there is no photo.
   */
  run(organizationId: string, imageId: string): Promise<boolean> {
    return this.database.asOrganization(organizationId, async (tx) => {
      if (!(await this.images.lock(tx, imageId))) return false;
      await this.storage.delete(originalKey(organizationId, imageId));
      for (const kind of COPY_KINDS) {
        await this.storage.delete(copyKey(organizationId, imageId, kind));
      }
      await this.images.delete(tx, imageId);
      return true;
    });
  }
}
