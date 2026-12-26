import type { AiChoice, TaskDefinition, VisionTask } from "@vie/contracts";

/** The part of a profile that says how to run its task. */
export interface StepDefinition {
  key: string;
  task: TaskDefinition;
  deployments: Record<AiChoice, string>;
  time_limit_seconds: Record<AiChoice, number>;
}

/** The local AI looks at one photo at a time, so a step can wait a long time for its turn. */
const MAX_WAIT_MS = 6 * 3_600_000;

export interface Step {
  key: string;
  imageId: string;
  deployment: string;
  task: VisionTask;
  /** For one call. Waiting does not count. */
  timeLimitSeconds: number;
  startedAt: Date;
  /** The end of everything, also of waiting. */
  deadlineAt: Date;
}

export function buildStep(
  definition: StepDefinition,
  ai: AiChoice,
  imageId: string,
  startedAt: Date,
): Step {
  const timeLimitSeconds = definition.time_limit_seconds[ai];
  return {
    key: definition.key,
    imageId,
    deployment: definition.deployments[ai],
    task: { ...definition.task, image_id: imageId },
    timeLimitSeconds,
    startedAt,
    deadlineAt: new Date(startedAt.getTime() + MAX_WAIT_MS + timeLimitSeconds * 1_000),
  };
}
