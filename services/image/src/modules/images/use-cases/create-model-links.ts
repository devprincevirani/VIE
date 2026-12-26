import { Injectable } from "@nestjs/common";
import type { ModelCopyLinksResponse } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { MODEL_COPY_LINK_SECONDS } from "../rules/link-times.js";

@Injectable()
export class CreateModelLinks {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
  ) {}

  /** One link for each ID, in the same order. */
  async run(organizationId: string, imageIds: string[]): Promise<ModelCopyLinksResponse> {
    const images = await this.database.asOrganization(organizationId, (tx) =>
      this.images.findMany(tx, imageIds),
    );
    const links = imageIds.map((imageId) => {
      const image = images.find(({ id }) => id === imageId);
      if (!image) throw new ProblemException("not_found", `There is no photo ${imageId}.`);
      const copy = image.derivatives.find(({ kind }) => kind === "model");
      if (!copy) throw new ProblemException("conflict", `Photo ${imageId} is not ready.`);
      return {
        image_id: imageId,
        url: this.storage.createDownloadUrl({
          key: copy.storageKey,
          expiresInSeconds: MODEL_COPY_LINK_SECONDS,
        }),
        content_type: "image/jpeg" as const,
        width: copy.width,
        height: copy.height,
      };
    });
    return { links };
  }
}
