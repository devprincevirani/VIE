import { Injectable } from "@nestjs/common";
import { LocalFileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { DeleteImage } from "./delete-image.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Deletes what nobody needs any more. Several workers can do this at once. */
@Injectable()
export class DeleteLeftOvers {
  constructor(
    private readonly images: ImagesRepository,
    private readonly deleteImage: DeleteImage,
    private readonly storage: LocalFileStorage,
  ) {}

  async run(): Promise<void> {
    for (const { id, organizationId } of await this.images.findLeftOver()) {
      await this.deleteImage.run(organizationId, id);
    }
    await this.storage.deleteOldTemporaryFiles(DAY_MS);
  }
}
