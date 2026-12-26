import { type MessageOf, modelCopyLinksResponseSchema } from "@vie/contracts";
import { InternalCallError, InternalClient } from "@vie/infrastructure";
import type { ModelImage } from "../adapters/index.js";

/** Gets photos from the Image service. */
export class ImageService {
  readonly #client: InternalClient;

  constructor(private readonly options: { url: string; secret: string }) {
    const { url, secret } = options;
    this.#client = new InternalClient({ from: "ai", to: "image", baseUrl: url, secret });
  }

  /** Gets the copy that a model may see. Its errors never contain the link. */
  async getModelCopy(
    { organization_id, request_id, payload }: MessageOf<"ai.run-step.v1">,
    signal: AbortSignal,
  ): Promise<ModelImage> {
    const { links } = await this.#client.request(modelCopyLinksResponseSchema, "/images/links", {
      method: "POST",
      organizationId: organization_id,
      requestId: request_id,
      body: { image_ids: [payload.task.image_id] },
    });
    const link = links[0];
    if (!link) throw new InternalCallError("image", 404, null);
    const { width, height, content_type: contentType } = link;
    return { bytes: await this.#download(link.url, signal), contentType, width, height };
  }

  async #download(link: string, signal: AbortSignal): Promise<Uint8Array> {
    let status: number | null = null;
    try {
      const response = await fetch(new URL(link, this.options.url), { signal, redirect: "error" });
      if (response.ok) return await response.bytes();
      status = response.status;
      await response.body?.cancel();
    } catch {
      // The status below says enough.
    }
    throw new InternalCallError("image", status, null);
  }
}
