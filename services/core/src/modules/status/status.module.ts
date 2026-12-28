import { Module } from "@nestjs/common";
import { DependencyChecks } from "./dependency-checks.js";
import { HealthController } from "./health.controller.js";
import { StatusController } from "./status.controller.js";

@Module({
  controllers: [StatusController, HealthController],
  providers: [DependencyChecks],
})
export class StatusModule {}
