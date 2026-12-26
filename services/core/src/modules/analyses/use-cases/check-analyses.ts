import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Database } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { Images } from "../../images/index.js";
import { findAwaitedImageIds } from "../data/analyses.js";
import { findOverdueStepIds } from "../data/steps.js";
import { ContinueWithImage } from "./continue-with-image.js";
import { FailStep } from "./fail-step.js";

/** Usually a message about the photo arrives sooner. */
const IMAGE_WAIT_MS = 30_000;
/** The AI service reports a timeout itself. This is for when it cannot. */
const DEADLINE_GRACE_MS = 60_000;

/** Finds analyses that would wait forever because a message was lost or another service stopped. */
@Injectable()
export class CheckAnalyses {
  constructor(
    private readonly database: Database,
    private readonly images: Images,
    private readonly continueWithImage: ContinueWithImage,
    private readonly failStep: FailStep,
  ) {}

  async run(organizationId: string): Promise<void> {
    await this.#failOverdueSteps(organizationId);
    await this.#askForImages({ organizationId, requestId: `check-${randomUUID()}` });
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
    for (const imageId of imageIds) {
      const image = await this.images.find(context, imageId);
      await this.database.asOrganization(context.organizationId, (tx) =>
        this.continueWithImage.run(tx, context, imageId, image),
      );
    }
  }
}
