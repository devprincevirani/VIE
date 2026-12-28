import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import {
  type CreateImageRequest,
  createImageRequestSchema,
  type CreateImageResponse,
  type Image,
  type ModelCopyLinksRequest,
  modelCopyLinksRequestSchema,
  type ModelCopyLinksResponse,
} from "@vie/contracts";
import { type Caller, InternalCaller } from "@vie/infrastructure";
import { RequestId } from "@vie/observability";
import { ProblemException } from "@vie/service-kit";
import { z } from "zod";
import { InternalGuard } from "../../../infrastructure/index.js";
import { CompleteUpload } from "../use-cases/complete-upload.js";
import { CreateImage } from "../use-cases/create-image.js";
import { CreateModelLinks } from "../use-cases/create-model-links.js";
import { DeleteImage } from "../use-cases/delete-image.js";
import { GetImage } from "../use-cases/get-image.js";

const imageId = { schema: z.uuid() };

/** Only for other VIE services. */
@UseGuards(InternalGuard)
@Controller("internal/v1/images")
export class ImagesController {
  constructor(
    private readonly createImage: CreateImage,
    private readonly completeUpload: CompleteUpload,
    private readonly getImage: GetImage,
    private readonly deleteImage: DeleteImage,
    private readonly createModelLinks: CreateModelLinks,
  ) {}

  @Post()
  create(
    @InternalCaller() { organizationId }: Caller,
    @Body({ schema: createImageRequestSchema }) body: CreateImageRequest,
  ): Promise<CreateImageResponse> {
    return this.createImage.run(organizationId, body);
  }

  @Post("links")
  @HttpCode(200)
  links(
    @InternalCaller() { organizationId }: Caller,
    @Body({ schema: modelCopyLinksRequestSchema }) body: ModelCopyLinksRequest,
  ): Promise<ModelCopyLinksResponse> {
    return this.createModelLinks.run(organizationId, body.image_ids);
  }

  @Get(":id")
  get(
    @InternalCaller() { organizationId }: Caller,
    @Param("id", imageId) id: string,
  ): Promise<Image> {
    return this.getImage.run(organizationId, id);
  }

  @Post(":id/complete")
  @HttpCode(200)
  complete(
    @InternalCaller() { organizationId }: Caller,
    @RequestId() requestId: string,
    @Param("id", imageId) id: string,
  ): Promise<Image> {
    return this.completeUpload.run(organizationId, id, requestId);
  }

  @Delete(":id")
  @HttpCode(204)
  async delete(
    @InternalCaller() { organizationId }: Caller,
    @Param("id", imageId) id: string,
  ): Promise<void> {
    if (!(await this.deleteImage.run(organizationId, id))) {
      throw new ProblemException("not_found", "There is no such photo.");
    }
  }
}
