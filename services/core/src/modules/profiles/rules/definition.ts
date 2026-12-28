import { aiChoiceSchema, type ExtractDefinition, taskDefinitionSchema } from "@vie/contracts";
import { z } from "zod";

/** What a profile version contains. Old versions also have "deployments", which nothing reads. */
export const profileDefinitionSchema = z.object({
  /** Names the step that runs the task. */
  key: z.string(),
  task: taskDefinitionSchema,
  time_limit_seconds: z.record(aiChoiceSchema, z.number().int().positive()),
});
export type ProfileDefinition = z.infer<typeof profileDefinitionSchema>;

export interface BuiltInProfile {
  name: string;
  description: string;
  definition: ProfileDefinition;
}

/** What a version of a person's own template contains. */
export function defineTemplate(task: ExtractDefinition): ProfileDefinition {
  // The local AI runs on a normal computer and can be slow.
  return { key: "answer", task, time_limit_seconds: { local: 900, online: 180 } };
}
