import { Injectable, Logger } from "@nestjs/common";
import type { MessageOf } from "@vie/contracts";
import { type Attempt, RetryLater, saveMessage } from "@vie/infrastructure";
import { ModelError, type ModelImage, type ModelResult } from "../../../adapters/index.js";
import { Database, ImageService } from "../../../infrastructure/index.js";
import { type Deployment, Deployments } from "../../deployments/index.js";
import { createExecution, readHistory } from "../data/executions.js";
import { afterFailure } from "../rules/after-failure.js";
import { costOf } from "../rules/cost.js";

type RunStepMessage = MessageOf<"ai.run-step.v1">;

/** latencyMs is null when the model was not called. */
type Outcome = { latencyMs: number | null } & (
  { result: ModelResult; error: null } | { result: null; error: ModelError }
);

/** Calls the model for one step, and reports the result to Core. */
@Injectable()
export class RunStep {
  readonly #logger = new Logger(RunStep.name);

  constructor(
    private readonly deployments: Deployments,
    private readonly database: Database,
    private readonly images: ImageService,
  ) {}

  /** Throws when the step must run again. */
  async run(deployment: Deployment, message: RunStepMessage, attempt: Attempt): Promise<void> {
    try {
      await this.#run(deployment, message, attempt);
    } catch (error) {
      const runsAgain = !attempt.isLast || attempt.signal.aborted || error instanceof RetryLater;
      if (!runsAgain) {
        // Something unexpected, such as a database problem. Without this, Core would never hear.
        const failure = new ModelError("provider_unavailable");
        const outcome = { result: null, error: failure, latencyMs: null };
        await this.#save(deployment, message, outcome, true);
      }
      throw error;
    }
  }

  async #run(deployment: Deployment, message: RunStepMessage, attempt: Attempt): Promise<void> {
    const { organization_id, payload } = message;
    const history = await this.database.asOrganization(organization_id, (tx) =>
      readHistory(tx, payload.step_id),
    );
    // A job can run twice, for example after a crash.
    if (history.hasEnded) return;
    // Before the call, so a problem with the database does not waste a paid answer.
    await this.deployments.getId(deployment);

    const deadline = Date.parse(payload.deadline_at);
    const msLeft = deadline - Date.now();
    const signal =
      msLeft > 0
        ? AbortSignal.any([attempt.signal, AbortSignal.timeout(msLeft)])
        : AbortSignal.abort();
    const outcome = await this.#callModel(deployment, message, signal);
    const { error } = outcome;
    // This process stops, which is not a failure. The queue runs the step again.
    if (error && attempt.signal.aborted) throw error;

    const next = error
      ? afterFailure({
          type: error.type,
          retryAfterMs: error.retryAfterMs,
          attempt: attempt.number,
          earlierInvalidAnswers: history.invalidAnswers,
          msLeft: deadline - Date.now(),
        })
      : null;
    const endsStep = next === null || next.do === "give_up";
    if (endsStep || outcome.latencyMs !== null) {
      await this.#save(deployment, message, outcome, endsStep);
    }
    this.#log(deployment, message, outcome, attempt.number, endsStep);
    if (next?.do === "wait") throw new RetryLater(next.ms);
    if (error && !endsStep) throw error;
  }

  async #callModel(
    { adapter }: Deployment,
    message: RunStepMessage,
    signal: AbortSignal,
  ): Promise<Outcome> {
    let startedAt: number | null = null;
    const latency = (): number | null =>
      startedAt === null ? null : Math.round(performance.now() - startedAt);
    try {
      if (signal.aborted) throw new ModelError("timeout");
      const image = await this.#getImage(message, signal);
      startedAt = performance.now();
      const result = await adapter.run({ task: message.payload.task, image, signal });
      return { result, error: null, latencyMs: latency() };
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
      return { result: null, error, latencyMs: latency() };
    }
  }

  async #getImage(message: RunStepMessage, signal: AbortSignal): Promise<ModelImage> {
    try {
      return await this.images.getModelCopy(message, signal);
    } catch (error) {
      this.#logger.warn(
        { err: error, request_id: message.request_id, step_id: message.payload.step_id },
        "The photo is not available",
      );
      throw new ModelError(signal.aborted ? "timeout" : "provider_unavailable");
    }
  }

  async #save(
    deployment: Deployment,
    { organization_id: organizationId, request_id: requestId, payload }: RunStepMessage,
    { result, error, latencyMs }: Outcome,
    endsStep: boolean,
  ): Promise<void> {
    const deploymentId = await this.deployments.getId(deployment);
    const answer = result ?? error.answer;
    const tokens = {
      inputTokens: answer?.inputTokens ?? null,
      outputTokens: answer?.outputTokens ?? null,
    };
    const costMicros = costOf(deployment, tokens);
    const revision = answer?.revision ?? null;
    const step = { step_id: payload.step_id, model: deployment.model.name };

    await this.database.asOrganization(organizationId, async (tx) => {
      const executionId = await createExecution(tx, {
        organizationId,
        deploymentId,
        stepId: payload.step_id,
        endsStep,
        taskType: payload.task.type,
        errorType: error?.type ?? null,
        output: result?.output ?? null,
        rawOutput: answer?.rawOutput ?? null,
        modelRevision: revision,
        ...tokens,
        costMicros,
        latencyMs,
      });
      if (result) {
        await saveMessage(tx, {
          name: "core.step-completed.v1",
          organizationId,
          requestId,
          payload: {
            ...step,
            execution_id: executionId,
            revision,
            output: result.output,
            latency_ms: latencyMs ?? 0,
            // The format cannot say that the price is not known. The table can.
            cost_micros: costMicros ?? 0,
          },
        });
      } else if (endsStep) {
        await saveMessage(tx, {
          name: "core.step-failed.v1",
          organizationId,
          requestId,
          payload: { ...step, execution_id: executionId, error_type: error.type },
        });
      }
    });
  }

  #log(
    deployment: Deployment,
    { request_id, payload: { step_id, analysis_id } }: RunStepMessage,
    { error, latencyMs: latency_ms }: Outcome,
    attempt: number,
    endsStep: boolean,
  ): void {
    const fields = {
      request_id,
      step_id,
      analysis_id,
      deployment: deployment.name,
      attempt,
      latency_ms,
    };
    if (error) {
      const text = endsStep ? "Step failed" : "Attempt failed. Trying again.";
      this.#logger.warn({ ...fields, error_type: error.type }, text);
    } else {
      this.#logger.log(fields, "Step completed");
    }
  }
}
