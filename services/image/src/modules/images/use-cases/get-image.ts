import { Injectable } from "@nestjs/common";
import type { Image } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { Database } from "../../../infrastructure/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { toImage } from "./to-image.js";

@Injectable()
export class GetImage {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
  ) {}

  async run(organizationId: string, imageId: string): Promise<Image> {
    const image = await this.database.asOrganization(organizationId, (tx) =>
      this.images.find(tx, imageId),
    );
    if (!image) throw new ProblemException("not_found", "There is no such photo.");
    return toImage(image, this.storage);
  }
}
