import { Injectable } from "@nestjs/common";
import { saveMessage } from "@vie/infrastructure";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { Profiles } from "../../profiles/index.js";
import { type AnalysisRow, changeStatus, findQueuedForImage } from "../data/analyses.js";
import { createStep } from "../data/steps.js";
import { describeRejectedImage, NO_SAVED_AI } from "../rules/error-detail.js";
import { type ImageState, isWaiting } from "../rules/image-state.js";
import { buildStep } from "../rules/step.js";
import { FinishAnalysis } from "./finish-analysis.js";

/**
 * Starts the analyses that wait for a photo, or ends them when it cannot be used. Everything that
 * learns about a photo calls this, so it can happen several times and at the same time.
 */
@Injectable()
export class ContinueWithImage {
  constructor(
    private readonly profiles: Profiles,
    private readonly finishAnalysis: FinishAnalysis,
  ) {}

  async run(
    tx: DatabaseTransaction,
    context: RequestContext,
    imageId: string,
    image: ImageState,
  ): Promise<void> {
    if (isWaiting(image)) return;
    for (const analysis of await findQueuedForImage(tx, imageId)) {
      if (image?.status !== "ready") {
        const detail = describeRejectedImage(image?.rejected_reason ?? null);
        await this.finishAnalysis.run(tx, analysis.id, {
          error: { code: "image_rejected", detail },
          outcomes: [],
        });
      } else if (analysis.aiModelId) {
        await this.#start(tx, context, imageId, analysis, analysis.aiModelId);
      } else {
        // Never send it to another AI than the person chose, because that can be online.
        await this.finishAnalysis.run(tx, analysis.id, {
          error: { code: "internal_error", detail: NO_SAVED_AI },
          outcomes: [],
        });
      }
    }
  }

  async #start(
    tx: DatabaseTransaction,
    context: RequestContext,
    imageId: string,
    { id, ai, profileVersionId }: AnalysisRow,
    aiModelId: string,
  ): Promise<void> {
    const startedAt = new Date();
    // Another process may have started it a moment ago.
    if (!(await changeStatus(tx, id, "running", { startedAt }))) return;

    const { definition } = await this.profiles.getVersion(tx, profileVersionId);
    const step = buildStep(definition, ai, imageId, startedAt);
    const stepId = await createStep(tx, { id, organizationId: context.organizationId }, step);
    await saveMessage(tx, {
      ...context,
      name: "ai.run-step.v1",
      payload: {
        step_id: stepId,
        analysis_id: id,
        deployment: aiModelId,
        task: step.task,
        time_limit_seconds: step.timeLimitSeconds,
        deadline_at: step.deadlineAt.toISOString(),
      },
    });
  }
}
