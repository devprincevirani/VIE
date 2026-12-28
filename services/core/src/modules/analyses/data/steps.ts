import type { AnalysisStep } from "../../../generated/prisma/client.js";
import type { DatabaseTransaction } from "../../../infrastructure/index.js";
import type { Step } from "../rules/step.js";

export async function createStep(
  tx: DatabaseTransaction,
  { id, organizationId }: { id: string; organizationId: string },
  { key, imageId, startedAt, deadlineAt }: Step,
): Promise<string> {
  const step = await tx.analysisStep.create({
    data: { organizationId, analysisId: id, stepKey: key, imageId, startedAt, deadlineAt },
  });
  return step.id;
}

export function getStep(tx: DatabaseTransaction, id: string): Promise<AnalysisStep> {
  return tx.analysisStep.findUniqueOrThrow({ where: { id } });
}

export async function finishStep(
  tx: DatabaseTransaction,
  id: string,
  status: "completed" | "failed",
  executionId: string | null,
): Promise<void> {
  await tx.analysisStep.update({
    where: { id },
    data: { status, executionId, finishedAt: new Date() },
  });
}

export async function findOverdueStepIds(
  tx: DatabaseTransaction,
  deadlineBefore: Date,
): Promise<string[]> {
  const steps = await tx.analysisStep.findMany({
    where: {
      status: "running",
      deadlineAt: { lt: deadlineBefore },
      analysis: { status: "running" },
    },
    select: { id: true },
  });
  return steps.map(({ id }) => id);
}
