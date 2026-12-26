import { Injectable } from "@nestjs/common";
import type { Message } from "@vie/contracts";
import type { MessageHandlers } from "@vie/infrastructure";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { RequestContext } from "../../../request-context.js";
import { CompleteStep } from "../use-cases/complete-step.js";
import { ContinueWithImage } from "../use-cases/continue-with-image.js";
import { FailStep } from "../use-cases/fail-step.js";

@Injectable()
export class AnalysisMessages {
  readonly handlers: MessageHandlers<DatabaseTransaction> = {
    "core.image-ready.v1": (message, tx) =>
      this.continueWithImage.run(tx, contextOf(message), message.payload.image_id, {
        status: "ready",
        rejected_reason: null,
      }),
    "core.image-rejected.v1": (message, tx) =>
      this.continueWithImage.run(tx, contextOf(message), message.payload.image_id, {
        status: "rejected",
        rejected_reason: message.payload.reason,
      }),
    "core.step-completed.v1": (message, tx) => this.completeStep.run(tx, message.payload),
    "core.step-failed.v1": (message, tx) => this.failStep.run(tx, message.payload),
  };

  constructor(
    private readonly continueWithImage: ContinueWithImage,
    private readonly completeStep: CompleteStep,
    private readonly failStep: FailStep,
  ) {}
}

function contextOf({ organization_id, request_id }: Message): RequestContext {
  return { organizationId: organization_id, requestId: request_id };
}
