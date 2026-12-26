import { aiChoiceSchema, taskDefinitionSchema } from "@vie/contracts";
import { z } from "zod";

/** What a profile version contains. */
export const profileDefinitionSchema = z.object({
  /** Names the step that runs the task. */
  key: z.string(),
  task: taskDefinitionSchema,
  /** The deployment in the AI service for each choice. */
  deployments: z.record(aiChoiceSchema, z.string()),
  time_limit_seconds: z.record(aiChoiceSchema, z.number().int().positive()),
});
export type ProfileDefinition = z.infer<typeof profileDefinitionSchema>;

export interface BuiltInProfile {
  name: string;
  description: string;
  definition: ProfileDefinition;
}
