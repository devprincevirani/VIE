import { Module } from "@nestjs/common";
import { AiModelsModule } from "../ai-models/index.js";
import { ImagesModule } from "../images/index.js";
import { ProfilesModule } from "../profiles/index.js";
import { AnalysesController } from "./http/analyses.controller.js";
import { AnalysisMessages } from "./messages/analysis-messages.js";
import { CheckAnalyses } from "./use-cases/check-analyses.js";
import { CompleteStep } from "./use-cases/complete-step.js";
import { ContinueWithImage } from "./use-cases/continue-with-image.js";
import { CreateAnalysis } from "./use-cases/create-analysis.js";
import { FailStep } from "./use-cases/fail-step.js";
import { FinishAnalysis } from "./use-cases/finish-analysis.js";
import { GetAnalysis } from "./use-cases/get-analysis.js";
import { ListAnalyses } from "./use-cases/list-analyses.js";

@Module({
  imports: [AiModelsModule, ImagesModule, ProfilesModule],
  controllers: [AnalysesController],
  providers: [
    AnalysisMessages,
    CheckAnalyses,
    CompleteStep,
    ContinueWithImage,
    CreateAnalysis,
    FailStep,
    FinishAnalysis,
    GetAnalysis,
    ListAnalyses,
  ],
  exports: [AnalysisMessages, CheckAnalyses],
})
export class AnalysesModule {}
