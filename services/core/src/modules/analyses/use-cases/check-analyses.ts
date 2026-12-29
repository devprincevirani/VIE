import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { Images } from "../../images/index.js";
import { findAwaitedImageIds, findQueuedIds } from "../data/analyses.js";
import { findOverdueStepIds } from "../data/steps.js";
import { IMAGE_TOO_LATE } from "../rules/error-detail.js";
import { ContinueWithImage } from "./continue-with-image.js";
import { FailStep } from "./fail-step.js";
import { FinishAnalysis } from "./finish-analysis.js";

/** Usually a message about the photo arrives sooner. */
const IMAGE_WAIT_MS = 30_000;
/** After this, the photo was never uploaded, or something is broken. */
const MAX_IMAGE_WAIT_MS = 3_600_000;
/** The AI service reports a timeout itself. This is for when it cannot. */
const DEADLINE_GRACE_MS = 60_000;

/** Finds analyses that would wait forever because a message was lost or another service stopped. */
@Injectable()
export class CheckAnalyses {
  readonly #logger = new Logger(CheckAnalyses.name);

  constructor(
    private readonly database: Database,
    private readonly images: Images,
    private readonly continueWithImage: ContinueWithImage,
    private readonly failStep: FailStep,
    private readonly finishAnalysis: FinishAnalysis,
  ) {}

  async run(organizationId: string): Promise<void> {
    await this.#failOverdueSteps(organizationId);
    // Asks first, because the photo may be ready while this check did not run for an hour.
    await this.#askForImages({ organizationId, requestId: `check-${randomUUID()}` });
    await this.#endLongWaits(organizationId);
  }

  async #failOverdueSteps(organizationId: string): Promise<void> {
    const deadlineBefore = new Date(Date.now() - DEADLINE_GRACE_MS);
    const stepIds = await this.database.asOrganization(organizationId, (tx) =>
      findOverdueStepIds(tx, deadlineBefore),
    );
    for (const step_id of stepIds) {
      await this.database.asOrganization(organizationId, (tx) =>
        this.failStep.run(tx, {
          step_id,
          execution_id: null,
          model: null,
          error_type: "timeout",
        }),
      );
    }
  }

  async #askForImages(context: RequestContext): Promise<void> {
    const createdBefore = new Date(Date.now() - IMAGE_WAIT_MS);
    const imageIds = await this.database.asOrganization(context.organizationId, (tx) =>
      findAwaitedImageIds(tx, createdBefore),
    );
    const errors: unknown[] = [];
    for (const imageId of imageIds) {
      try {
        const image = await this.images.findOfAnyone(context, imageId);
        await this.database.asOrganization(context.organizationId, (tx) =>
          this.continueWithImage.run(tx, context, imageId, image),
        );
      } catch (error) {
        // One photo with a problem must not stop the others.
        errors.push(error);
      }
    }
    if (errors.length > 0) {
      const text = `Could not ask for ${errors.length} photos. Trying again.`;
      this.#logger.warn({ err: errors[0] }, text);
    }
  }

  async #endLongWaits(organizationId: string): Promise<void> {
    const createdBefore = new Date(Date.now() - MAX_IMAGE_WAIT_MS);
    const ids = await this.database.asOrganization(organizationId, (tx) =>
      findQueuedIds(tx, createdBefore),
    );
    for (const id of ids) {
      await this.database.asOrganization(organizationId, (tx) =>
        this.finishAnalysis.run(tx, id, {
          error: { code: "image_unavailable", detail: IMAGE_TOO_LATE },
          outcomes: [],
        }),
      );
    }
  }
}
