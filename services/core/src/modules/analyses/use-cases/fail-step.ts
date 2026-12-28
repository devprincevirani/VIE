import { Injectable } from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { Profiles } from "../../profiles/index.js";
import { getAnalysis } from "../data/analyses.js";
import { finishStep, getStep } from "../data/steps.js";
import { describeModelError } from "../rules/error-detail.js";
import { FinishAnalysis } from "./finish-analysis.js";

@Injectable()
export class FailStep {
  constructor(
    private readonly profiles: Profiles,
    private readonly finishAnalysis: FinishAnalysis,
  ) {}

  async run(
    tx: DatabaseTransaction,
    { step_id, execution_id, model, error_type }: MessageOf<"core.step-failed.v1">["payload"],
  ): Promise<void> {
    const step = await getStep(tx, step_id);
    const { ai, aiName, profileVersionId } = await getAnalysis(tx, step.analysisId);
    const { definition } = await this.profiles.getVersion(tx, profileVersionId);
    const finished = await this.finishAnalysis.run(tx, step.analysisId, {
      error: { code: error_type, detail: describeModelError(error_type, ai, aiName) },
      // Both are null when no model was called.
      outcomes:
        execution_id && model
          ? [
              {
                imageId: step.imageId,
                execution: {
                  id: execution_id,
                  task: definition.task.type,
                  model,
                  revision: null,
                  status: "failed",
                  used_fallback: step.usedFallback,
                  latency_ms: null,
                },
                objects: [],
                data: null,
              },
            ]
          : [],
    });
    if (finished) await finishStep(tx, step.id, "failed", execution_id);
  }
}
