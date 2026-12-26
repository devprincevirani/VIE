import { Module } from "@nestjs/common";
import { AiModelsController } from "./ai-models.controller.js";
import { AiModels } from "./ai-models.js";

@Module({ controllers: [AiModelsController], providers: [AiModels], exports: [AiModels] })
export class AiModelsModule {}
