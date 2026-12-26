import { Injectable } from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import { saveMessage } from "@vie/infrastructure";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import { StepQueues } from "../step-queues.js";

/** Puts a step in the queue of its deployment. */
@Injectable()
export class AcceptStep {
  constructor(private readonly queues: StepQueues) {}

  async run(message: MessageOf<"ai.run-step.v1">, tx: DatabaseTransaction): Promise<void> {
    const { step_id, deployment } = message.payload;
    const queue = this.queues.find(deployment);
    if (queue) {
      await queue.add(step_id, message);
      return;
    }
    await saveMessage(tx, {
      name: "core.step-failed.v1",
      organizationId: message.organization_id,
      requestId: message.request_id,
      payload: { step_id, execution_id: null, model: null, error_type: "unsupported_task" },
    });
  }
}
