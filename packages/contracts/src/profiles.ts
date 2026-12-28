import { z } from "zod";
import { extractDefinitionSchema, taskDefinitionSchema } from "./vision.js";

/** People know a recognition profile as a "template". */
const profileName = z
  .string()
  .trim()
  .min(1, "Give the template a name.")
  .max(60, "Use at most 60 characters.")
  // Two names that look the same would only confuse people.
  .regex(/^[^\p{C}]*$/u, "The name has an invisible character. Type it again.");
const description = z.string().trim().max(200, "Use at most 200 characters.");

/** What VIE looks for in a photo, and what the answer looks like. */
export const recognitionProfileSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  /** It comes with VIE and is used when a request names no other. Nobody can change or delete it. */
  is_built_in: z.boolean(),
  /** The active version. New analyses use it. */
  version: z.number().int().positive(),
  task: taskDefinitionSchema,
  updated_at: z.iso.datetime(),
});
export type RecognitionProfile = z.infer<typeof recognitionProfileSchema>;

/** A template to start from. It is only a suggestion until a person saves it as their own. */
export const readyMadeProfileSchema = z.object({
  /** Such as "vehicle-damage". */
  key: z.string(),
  name: profileName,
  description,
  task: extractDefinitionSchema,
});
export type ReadyMadeProfile = z.infer<typeof readyMadeProfileSchema>;

/** Answer of GET /api/v1/recognition-profiles. The one that comes with VIE is first. */
export const recognitionProfilesResponseSchema = z.object({
  items: z.array(recognitionProfileSchema),
  ready_made: z.array(readyMadeProfileSchema),
});
export type RecognitionProfilesResponse = z.infer<typeof recognitionProfilesResponseSchema>;

/** Answer of GET /api/v1/recognition-profiles/:id. */
export const recognitionProfileDetailSchema = recognitionProfileSchema.extend({
  /** Newest first. */
  versions: z.array(
    z.object({
      number: z.number().int().positive(),
      created_at: z.iso.datetime(),
      is_active: z.boolean(),
      task: taskDefinitionSchema,
    }),
  ),
});
export type RecognitionProfileDetail = z.infer<typeof recognitionProfileDetailSchema>;

/** Body of POST /api/v1/recognition-profiles. A name that exists gives an error at "name". */
export const createRecognitionProfileRequestSchema = z.object({
  name: profileName,
  description: description.default(""),
  task: extractDefinitionSchema,
});
export type CreateRecognitionProfileRequest = z.infer<typeof createRecognitionProfileRequestSchema>;

/** Body of PATCH /api/v1/recognition-profiles/:id. A changed task becomes a new version. */
export const changeRecognitionProfileRequestSchema = z.object({
  name: profileName.optional(),
  description: description.optional(),
  task: extractDefinitionSchema.optional(),
});
export type ChangeRecognitionProfileRequest = z.infer<typeof changeRecognitionProfileRequestSchema>;

/** Body of POST /api/v1/recognition-profiles/:id/rollback. Makes an older version active again. */
export const rollbackRequestSchema = z.object({ version: z.number().int().positive() });
export type RollbackRequest = z.infer<typeof rollbackRequestSchema>;
