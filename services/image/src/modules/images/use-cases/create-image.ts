import { randomUUIDv7 } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { CreateImageRequest, CreateImageResponse } from "@vie/contracts";
import { Database } from "../../../infrastructure/index.js";
import { FileStorage } from "../../../storage/index.js";
import { ImagesRepository } from "../data/images-repository.js";
import { UPLOAD_LINK_SECONDS } from "../rules/link-times.js";
import { originalKey } from "../rules/storage-keys.js";
import { toImage } from "./to-image.js";

@Injectable()
export class CreateImage {
  constructor(
    private readonly database: Database,
    private readonly images: ImagesRepository,
    private readonly storage: FileStorage,
  ) {}

  async run(organizationId: string, request: CreateImageRequest): Promise<CreateImageResponse> {
    // Made here and not by PostgreSQL, because the storage key contains it.
    const id = randomUUIDv7();
    const storageKey = originalKey(organizationId, id);
    const image = await this.database.asOrganization(organizationId, (tx) =>
      this.images.create(tx, {
        id,
        organizationId,
        storageKey,
        originalName: request.file_name,
        sizeBytes: request.size_bytes,
      }),
    );
    const { url, method, headers, expiresAt } = this.storage.createUploadTarget({
      key: storageKey,
      maxBytes: request.size_bytes,
      expiresInSeconds: UPLOAD_LINK_SECONDS,
    });
    return {
      image: toImage(image, this.storage),
      upload: { url, method, headers, expires_at: expiresAt.toISOString() },
    };
  }
}
