import { randomUUIDv7 } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { finishStep, getStep } from "../data/steps.js";
import { FinishAnalysis } from "./finish-analysis.js";

/** An analysis has one step in M2, so the end of the step is the end of the analysis. */
@Injectable()
export class CompleteStep {
  constructor(private readonly finishAnalysis: FinishAnalysis) {}

  async run(
    tx: DatabaseTransaction,
    payload: MessageOf<"core.step-completed.v1">["payload"],
  ): Promise<void> {
    const { step_id, execution_id, model, revision, output, latency_ms, cost_micros } = payload;
    const step = await getStep(tx, step_id);
    const finished = await this.finishAnalysis.run(tx, step.analysisId, {
      error: null,
      outcomes: [
        {
          imageId: step.imageId,
          execution: {
            id: execution_id,
            task: output.type,
            model,
            revision,
            status: "completed",
            used_fallback: step.usedFallback,
            latency_ms,
          },
          objects: output.objects.map((object) => ({ ...object, id: randomUUIDv7() })),
        },
      ],
      costMicros: cost_micros,
    });
    if (finished) await finishStep(tx, step.id, "completed", execution_id);
  }
}
