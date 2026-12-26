import { Module } from "@nestjs/common";
import { Deployments } from "./deployments.js";
import { DeploymentsController } from "./http/deployments.controller.js";

@Module({
  controllers: [DeploymentsController],
  providers: [Deployments],
  exports: [Deployments],
})
export class DeploymentsModule {}
