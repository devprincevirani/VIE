import type { ModelErrorType, TaskOutput } from "@vie/contracts";
import { Prisma } from "../../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";

export interface NewExecution {
  organizationId: string;
  deploymentId: string;
  stepId: string;
  /** Whether the step ends with this. It can end only once. */
  endsStep: boolean;
  taskType: string;
  errorType: ModelErrorType | null;
  output: TaskOutput | null;
  rawOutput: unknown;
  modelRevision: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costMicros: number | null;
  latencyMs: number | null;
}

/** Returns the ID of the new row. */
export async function createExecution(
  tx: DatabaseTransaction,
  { endsStep, output, rawOutput, ...execution }: NewExecution,
): Promise<string> {
  const { id } = await tx.modelExecution.create({
    data: {
      ...execution,
      idempotencyKey: endsStep ? execution.stepId : null,
      status: execution.errorType === null ? "completed" : "failed",
      // It came from JSON, but its type allows more.
      output: (output as Prisma.InputJsonObject | null) ?? Prisma.DbNull,
      rawOutput: (rawOutput as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
    },
    select: { id: true },
  });
  return id;
}

/** What earlier jobs already did for this step. */
export async function readHistory(
  tx: DatabaseTransaction,
  stepId: string,
): Promise<{ hasEnded: boolean; invalidAnswers: number; rateLimitedSince: Date | null }> {
  const executions = await tx.modelExecution.findMany({
    where: { stepId },
    select: { idempotencyKey: true, errorType: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return {
    hasEnded: executions.some(({ idempotencyKey }) => idempotencyKey !== null),
    invalidAnswers: executions.filter(({ errorType }) => errorType === "invalid_output").length,
    rateLimitedSince:
      executions.find(({ errorType }) => errorType === "rate_limited")?.createdAt ?? null,
  };
}
