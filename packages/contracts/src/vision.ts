import { z } from "zod";
import { answerDataSchema, answerSchema } from "./answer.js";

const share = z.number().min(0).max(1);

/** All values are 0 to 1, measured from the top left of the upright photo. */
export const boxSchema = z.object({ x: share, y: share, width: share, height: share });
export type Box = z.infer<typeof boxSchema>;

/** null means the model gave no real score. */
export const confidenceSchema = share.nullable();
export type Confidence = z.infer<typeof confidenceSchema>;

const name = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);

export const labelDefinitionSchema = z.object({
  name,
  /** Tells the model what counts as this label. */
  description: z.string().max(300),
});
export type LabelDefinition = z.infer<typeof labelDefinitionSchema>;

export const attributeDefinitionSchema = z.object({
  name,
  allowed_values: z.array(name).min(1).max(20),
});
export type AttributeDefinition = z.infer<typeof attributeDefinitionSchema>;

/** What to look for, without the photo. A profile contains this. */
export const detectDefinitionSchema = z.object({
  type: z.literal("detect"),
  labels: z.array(labelDefinitionSchema).min(1).max(100),
  attributes: z.array(attributeDefinitionSchema).max(10),
});
export type DetectDefinition = z.infer<typeof detectDefinitionSchema>;

/** A person's own instructions, and the answer they want back. */
export const extractDefinitionSchema = z.object({
  type: z.literal("extract"),
  instructions: z
    .string()
    .trim()
    .min(1, "Write what the AI should do.")
    .max(4_000, "Use at most 4,000 characters."),
  answer: answerSchema,
});
export type ExtractDefinition = z.infer<typeof extractDefinitionSchema>;

/** Other kinds of tasks join this list when a milestone needs them. */
export const taskDefinitionSchema = z.discriminatedUnion("type", [
  detectDefinitionSchema,
  extractDefinitionSchema,
]);
export type TaskDefinition = z.infer<typeof taskDefinitionSchema>;

export const visionTaskSchema = z.discriminatedUnion("type", [
  detectDefinitionSchema.extend({ image_id: z.uuid() }),
  extractDefinitionSchema.extend({ image_id: z.uuid() }),
]);
export type VisionTask = z.infer<typeof visionTaskSchema>;

export const foundObjectSchema = z.object({
  label: name,
  box: boxSchema,
  attributes: z.record(name, name),
  confidence: confidenceSchema,
});
export type FoundObject = z.infer<typeof foundObjectSchema>;

export const taskOutputSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("detect"), objects: z.array(foundObjectSchema) }),
  z.object({ type: z.literal("extract"), data: answerDataSchema }),
]);
export type TaskOutput = z.infer<typeof taskOutputSchema>;

export const modelErrorTypeSchema = z.enum([
  "rate_limited",
  "timeout",
  "provider_unavailable",
  "invalid_output",
  "invalid_credentials",
  "unsupported_task",
  "content_blocked",
  /** The photo could not be loaded, so no model was called. */
  "image_unavailable",
  /** The photo was deleted before a model could see it. */
  "image_deleted",
  /** Someone deleted the saved AI while the photo waited for it. */
  "ai_deleted",
]);
export type ModelErrorType = z.infer<typeof modelErrorTypeSchema>;
