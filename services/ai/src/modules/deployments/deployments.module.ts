import { Module } from "@nestjs/common";
import { ChangeDeployments } from "./change-deployments.js";
import { Deployments } from "./deployments.js";
import { AiModelsController } from "./http/ai-models.controller.js";
import { LocalAiController } from "./http/local-ai.controller.js";

@Module({
  controllers: [AiModelsController, LocalAiController],
  providers: [Deployments, ChangeDeployments],
  exports: [Deployments],
})
export class DeploymentsModule {}
