import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import {
  type ActivateAiModelRequest,
  activateAiModelRequestSchema,
  type AiModel,
  aiModelSchema,
  type AiModelsResponse,
  aiModelsResponseSchema,
  type AvailableModels,
  availableModelsSchema,
  type ChangeAiModelRequest,
  changeAiModelRequestSchema,
  type CreateAiModelRequest,
  createAiModelRequestSchema,
  type FindModelsRequest,
  findModelsRequestSchema,
} from "@vie/contracts";
import { AdminOnly, CurrentContext } from "../../access.js";
import { type IdParams, idParamsSchema } from "../../id-params.js";
import type { UserContext } from "../../request-context.js";
import { AiModels } from "./ai-models.js";

@ApiTags("AI models")
@Controller("api/v1/ai-models")
export class AiModelsController {
  constructor(private readonly aiModels: AiModels) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "List the saved AIs",
    description: "Also says which platforms can be added. An answer never contains a key.",
  })
  @ApiOkResponse({
    description: "The saved AIs, with the local ones first, and the platforms.",
    standardSchema: aiModelsResponseSchema,
  })
  list(@CurrentContext() context: UserContext): Promise<AiModelsResponse> {
    return this.aiModels.listFor(context);
  }

  @AdminOnly()
  @Post()
  @ApiOperation({
    summary: "Add an AI",
    description:
      "VIE asks the platform first, and saves nothing when the key or the model is wrong. The new AI is active only when no other one is.",
  })
  @ApiCreatedResponse({ description: "The saved AI.", standardSchema: aiModelSchema })
  create(
    @Body({ schema: createAiModelRequestSchema }) body: CreateAiModelRequest,
    @CurrentContext() context: UserContext,
  ): Promise<AiModel> {
    return this.aiModels.create(context, body);
  }

  @AdminOnly()
  @Post("available")
  @HttpCode(200)
  @ApiOperation({
    summary: "List the models on a platform",
    description: "Use this before you add an AI. VIE does not save the key.",
  })
  @ApiOkResponse({
    description: "The names of all models. Not all of them can read photos.",
    standardSchema: availableModelsSchema,
  })
  findModels(
    @Body({ schema: findModelsRequestSchema }) body: FindModelsRequest,
    @CurrentContext() context: UserContext,
  ): Promise<AvailableModels> {
    return this.aiModels.findModels(context, body);
  }

  @AdminOnly()
  @Put("active")
  @ApiOperation({
    summary: "Choose the AI for new analyses",
    description: "Analyses that already exist keep the AI that they started with.",
  })
  @ApiOkResponse({ description: "The AI that is now active.", standardSchema: aiModelSchema })
  activate(
    @Body({ schema: activateAiModelRequestSchema }) body: ActivateAiModelRequest,
    @CurrentContext() context: UserContext,
  ): Promise<AiModel> {
    return this.aiModels.activate(context, body);
  }

  @AdminOnly()
  @Get(":id/available")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "List the models on the platform of a saved AI",
    description: "Uses the saved key.",
  })
  @ApiOkResponse({
    description: "The names of all models. Not all of them can read photos.",
    standardSchema: availableModelsSchema,
  })
  findModelsOf(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<AvailableModels> {
    return this.aiModels.findModelsOf(context, id);
  }

  @AdminOnly()
  @Patch(":id")
  @ApiOperation({
    summary: "Change the model or the key of an AI",
    description: "What you leave out stays the same. VIE asks the platform first.",
  })
  @ApiOkResponse({ description: "The changed AI.", standardSchema: aiModelSchema })
  change(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @Body({ schema: changeAiModelRequestSchema }) body: ChangeAiModelRequest,
    @CurrentContext() context: UserContext,
  ): Promise<AiModel> {
    return this.aiModels.change(context, id, body);
  }

  @AdminOnly()
  @Delete(":id")
  @HttpCode(204)
  @ApiOperation({
    summary: "Delete an AI",
    description:
      "Erases its key for good. Finished analyses stay. The active AI and the local AI cannot be deleted.",
  })
  @ApiNoContentResponse({ description: "The AI is deleted." })
  delete(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @CurrentContext() context: UserContext,
  ): Promise<void> {
    return this.aiModels.delete(context, id);
  }
}
