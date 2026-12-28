import { randomUUIDv7 } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { FoundObject, MessageOf, TaskOutput } from "@vie/contracts";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { Profiles } from "../../profiles/index.js";
import { getAnalysis } from "../data/analyses.js";
import { finishStep, getStep } from "../data/steps.js";
import { findObjects } from "../rules/objects-in-answer.js";
import { FinishAnalysis } from "./finish-analysis.js";

/** An analysis has one step in M2, so the end of the step is the end of the analysis. */
@Injectable()
export class CompleteStep {
  constructor(
    private readonly profiles: Profiles,
    private readonly finishAnalysis: FinishAnalysis,
  ) {}

  async run(
    tx: DatabaseTransaction,
    payload: MessageOf<"core.step-completed.v1">["payload"],
  ): Promise<void> {
    const { step_id, execution_id, model, revision, output, latency_ms, cost_micros } = payload;
    const step = await getStep(tx, step_id);
    const objects = await this.#objectsOf(tx, step.analysisId, output);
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
          objects: objects.map((object) => ({ ...object, id: randomUUIDv7() })),
          data: output.type === "extract" ? output.data : null,
        },
      ],
      costMicros: cost_micros,
    });
    if (finished) await finishStep(tx, step.id, "completed", execution_id);
  }

  async #objectsOf(
    tx: DatabaseTransaction,
    analysisId: string,
    output: TaskOutput,
  ): Promise<FoundObject[]> {
    if (output.type === "detect") return output.objects;
    const { profileVersionId } = await getAnalysis(tx, analysisId);
    const { task } = (await this.profiles.getVersion(tx, profileVersionId)).definition;
    return task.type === "extract" ? findObjects(task.answer, output.data) : [];
  }
}
