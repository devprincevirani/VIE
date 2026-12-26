import { Injectable, Logger } from "@nestjs/common";
import {
  type CreateImageRequest,
  type CreateImageResponse,
  createImageResponseSchema,
  type Image,
  imageSchema,
} from "@vie/contracts";
import { InternalCallError } from "@vie/infrastructure";
import { ProblemException } from "@vie/service-kit";
import { ImageService } from "../../infrastructure/index.js";
import { z } from "zod";
import type { RequestContext } from "../../request-context.js";

/** Problems that the caller can solve. The others are ours. */
const CALLER_PROBLEMS = [404, 409, 413];

/** Photos belong to the Image service. Core only passes requests on. */
@Injectable()
export class Images {
  readonly #logger = new Logger(Images.name);

  constructor(private readonly imageService: ImageService) {}

  create(context: RequestContext, body: CreateImageRequest): Promise<CreateImageResponse> {
    return this.#answer(
      this.imageService.request(createImageResponseSchema, "/images", {
        ...context,
        method: "POST",
        body,
      }),
    );
  }

  complete(context: RequestContext, id: string): Promise<Image> {
    return this.#answer(
      this.imageService.request(imageSchema, `/images/${id}/complete`, {
        ...context,
        method: "POST",
      }),
    );
  }

  get(context: RequestContext, id: string): Promise<Image> {
    return this.#answer(this.imageService.request(imageSchema, `/images/${id}`, context));
  }

  delete(context: RequestContext, id: string): Promise<void> {
    return this.#answer(
      this.imageService.request(z.undefined(), `/images/${id}`, { ...context, method: "DELETE" }),
    );
  }

  /** null when the organization has no such photo. */
  async find(context: RequestContext, id: string): Promise<Image | null> {
    try {
      return await this.get(context, id);
    } catch (error) {
      if (error instanceof ProblemException && error.code === "not_found") return null;
      throw error;
    }
  }

  async #answer<T>(call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (error) {
      if (!(error instanceof InternalCallError)) throw error;
      if (error.problem && CALLER_PROBLEMS.includes(error.problem.status)) {
        throw new ProblemException(error.problem.code, error.problem.detail);
      }
      this.#logger.warn({ err: error }, "The Image service did not help");
      throw new ProblemException(
        "service_unavailable",
        "Photos are not available right now. Try again later.",
      );
    }
  }
}
