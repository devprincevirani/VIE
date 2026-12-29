import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post } from "@nestjs/common";
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import {
  type CreateImageRequest,
  createImageRequestSchema,
  type CreateImageResponse,
  createImageResponseSchema,
  type Image,
  imageSchema,
} from "@vie/contracts";
import { CurrentContext } from "../../access.js";
import { type IdParams, idParamsSchema } from "../../id-params.js";
import type { UserContext } from "../../request-context.js";
import { Images } from "./images.js";

@ApiTags("Images")
@Controller("api/v1/images")
export class ImagesController {
  constructor(private readonly images: Images) {}

  @Post()
  @ApiOperation({
    summary: "Create a photo",
    description: "Send the file to the upload link in the answer, then complete the photo.",
  })
  @ApiCreatedResponse({
    description: "The photo, and where to send its file.",
    standardSchema: createImageResponseSchema,
  })
  create(
    @Body({ schema: createImageRequestSchema }) body: CreateImageRequest,
    @CurrentContext() context: UserContext,
  ): Promise<CreateImageResponse> {
    return this.images.create(context, body);
  }

  @Post(":id/complete")
  @HttpCode(200)
  @ApiOperation({
    summary: "Say that the file was uploaded",
    description: "VIE then checks the file. Ask for the photo again to see when it is ready.",
  })
  @ApiOkResponse({ description: "The photo.", standardSchema: imageSchema })
  complete(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<Image> {
    return this.images.complete(context, id);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Show a photo" })
  @ApiOkResponse({ description: "The photo.", standardSchema: imageSchema })
  get(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<Image> {
    return this.images.get(context, id);
  }

  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary: "Delete a photo",
    description:
      "Deletes the file and its smaller copies for good. Finished analyses of the photo stay, without the photo.",
  })
  @ApiNoContentResponse({ description: "The photo is deleted." })
  delete(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<void> {
    return this.images.delete(context, id);
  }
}
