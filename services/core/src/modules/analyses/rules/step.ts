import type { AiChoice, TaskDefinition, VisionTask } from "@vie/contracts";

/** The part of a profile that says how to run its task. */
export interface StepDefinition {
  key: string;
  task: TaskDefinition;
  deployments: Record<AiChoice, string>;
  time_limit_seconds: Record<AiChoice, number>;
}

export interface Step {
  key: string;
  imageId: string;
  deployment: string;
  task: VisionTask;
  startedAt: Date;
  deadlineAt: Date;
}

export function buildStep(
  definition: StepDefinition,
  ai: AiChoice,
  imageId: string,
  startedAt: Date,
): Step {
  return {
    key: definition.key,
    imageId,
    deployment: definition.deployments[ai],
    task: { ...definition.task, image_id: imageId },
    startedAt,
    deadlineAt: new Date(startedAt.getTime() + definition.time_limit_seconds[ai] * 1_000),
  };
}
