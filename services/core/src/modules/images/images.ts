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
import { z } from "zod";
import { Database, ImageService } from "../../infrastructure/index.js";
import type { RequestContext, UserContext } from "../../request-context.js";
import { isOwner, saveOwner } from "./photo-owners.js";

/** Problems that the caller can solve. The others are ours. */
const CALLER_PROBLEMS = [404, 409, 413];

/** Photos belong to the Image service. Core knows whose they are, and passes requests on. */
@Injectable()
export class Images {
  readonly #logger = new Logger(Images.name);

  constructor(
    private readonly database: Database,
    private readonly imageService: ImageService,
  ) {}

  async create(context: UserContext, body: CreateImageRequest): Promise<CreateImageResponse> {
    const created = await this.#answer(
      this.imageService.request(createImageResponseSchema, "/images", {
        ...callOf(context),
        method: "POST",
        body,
      }),
    );
    // If this fails, nobody gets the ID or the upload link. The Image service deletes a photo that
    // never got its file.
    await this.database.asOrganization(context.organizationId, (tx) =>
      saveOwner(tx, context, created.image.id),
    );
    return created;
  }

  async complete(context: UserContext, id: string): Promise<Image> {
    await this.#checkAccess(context, id);
    return this.#answer(
      this.imageService.request(imageSchema, `/images/${id}/complete`, {
        ...callOf(context),
        method: "POST",
      }),
    );
  }

  async get(context: UserContext, id: string): Promise<Image> {
    await this.#checkAccess(context, id);
    return this.#load(context, id);
  }

  async delete(context: UserContext, id: string): Promise<void> {
    await this.#checkAccess(context, id);
    // The owner stays saved. Otherwise a photo that could not be deleted would belong to nobody.
    return this.#answer(
      this.imageService.request(z.undefined(), `/images/${id}`, {
        ...callOf(context),
        method: "DELETE",
      }),
    );
  }

  /** null when this person has no such photo. */
  find(context: UserContext, id: string): Promise<Image | null> {
    return nullIfNotFound(this.get(context, id));
  }

  /** For work that no person waits for. Never show a person what this gives. */
  findOfAnyone(context: RequestContext, id: string): Promise<Image | null> {
    return nullIfNotFound(this.#load(context, id));
  }

  #load(context: RequestContext, id: string): Promise<Image> {
    return this.#answer(this.imageService.request(imageSchema, `/images/${id}`, callOf(context)));
  }

  /** Everyone may use their own photos. An admin may use all, also those without an owner. */
  async #checkAccess(context: UserContext, id: string): Promise<void> {
    if (context.user.role === "admin") return;
    const isOwn = await this.database.asOrganization(context.organizationId, (tx) =>
      isOwner(tx, context, id),
    );
    // The same words as the Image service, so nobody learns that a photo of someone else exists.
    if (!isOwn) throw new ProblemException("not_found", "There is no such photo.");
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

/** Who asks is only for Core. The other services know organizations, and no people. */
const callOf = ({ organizationId, requestId }: RequestContext): RequestContext => ({
  organizationId,
  requestId,
});

async function nullIfNotFound<T>(work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ProblemException && error.code === "not_found") return null;
    throw error;
  }
}
