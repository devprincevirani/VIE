import { Module } from "@nestjs/common";
import { AiOptionsController } from "./ai-options.controller.js";

@Module({ controllers: [AiOptionsController] })
export class AiOptionsModule {}
