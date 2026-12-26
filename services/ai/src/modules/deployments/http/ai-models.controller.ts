import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import {
  type ActivateAiModelRequest,
  activateAiModelRequestSchema,
  type AiModel,
  type AiModelsResponse,
  type AvailableModels,
  type ChangeAiModelRequest,
  changeAiModelRequestSchema,
  type CreateAiModelRequest,
  createAiModelRequestSchema,
  type FindModelsRequest,
  findModelsRequestSchema,
} from "@vie/contracts";
import { z } from "zod";
import { ChangeDeployments } from "../change-deployments.js";
import { describeDeployment } from "../deployment.js";
import { Deployments } from "../deployments.js";
import { describePlatforms } from "../platforms.js";
import { InternalGuard } from "./internal.guard.js";

const idParamsSchema = z.object({ id: z.uuid() });
type IdParams = z.infer<typeof idParamsSchema>;

@Controller("internal/v1/ai-models")
@UseGuards(InternalGuard)
export class AiModelsController {
  constructor(
    private readonly deployments: Deployments,
    private readonly changes: ChangeDeployments,
  ) {}

  @Get()
  async list(): Promise<AiModelsResponse> {
    const deployments = await this.deployments.list();
    return {
      items: await Promise.all(deployments.map(describeDeployment)),
      platforms: describePlatforms(this.deployments.platforms),
    };
  }

  @Post()
  async add(
    @Body({ schema: createAiModelRequestSchema }) body: CreateAiModelRequest,
  ): Promise<AiModel> {
    return describeDeployment(await this.changes.add(body));
  }

  @Post("available")
  @HttpCode(200)
  async findModels(
    @Body({ schema: findModelsRequestSchema }) body: FindModelsRequest,
  ): Promise<AvailableModels> {
    return { models: await this.changes.findModels(body) };
  }

  @Get(":id/available")
  async findModelsOf(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
  ): Promise<AvailableModels> {
    return { models: await this.changes.findModelsOf(id) };
  }

  @Put("active")
  async activate(
    @Body({ schema: activateAiModelRequestSchema }) { id }: ActivateAiModelRequest,
  ): Promise<AiModel> {
    return describeDeployment(await this.changes.activate(id));
  }

  @Patch(":id")
  async change(
    @Param({ schema: idParamsSchema }) { id }: IdParams,
    @Body({ schema: changeAiModelRequestSchema }) body: ChangeAiModelRequest,
  ): Promise<AiModel> {
    return describeDeployment(await this.changes.change(id, body));
  }

  @Delete(":id")
  @HttpCode(204)
  delete(@Param({ schema: idParamsSchema }) { id }: IdParams): Promise<void> {
    return this.changes.delete(id);
  }
}
