import { z } from "zod";

/** "local" keeps the photo on this computer. "online" sends it to a company such as Google. */
export const aiChoiceSchema = z.enum(["local", "online"]);
export type AiChoice = z.infer<typeof aiChoiceSchema>;

/** A place that runs models. The AI service has the list, so a new one changes nothing here. */
export const aiPlatformSchema = z.object({
  /** Such as "groq". */
  id: z.string(),
  /** For people, such as "Groq". */
  name: z.string(),
  ai: aiChoiceSchema,
  needs_key: z.boolean(),
  needs_address: z.boolean(),
  /** A model that is known to work, first in the list for people. */
  suggested_model: z.string().nullable(),
  /** Where a person makes a key. */
  key_page: z.url().nullable(),
});
export type AiPlatform = z.infer<typeof aiPlatformSchema>;

/** One saved AI: a model on a platform. It never contains the key. */
export const aiModelSchema = z.object({
  id: z.uuid(),
  /** The ID of a platform, or "local" for the AI that comes with VIE. */
  platform: z.string(),
  /**
   * Such as "Groq" or "Local AI – Fast". For a platform with its own address, the name in that
   * address.
   */
  platform_name: z.string(),
  ai: aiChoiceSchema,
  /** What the platform calls the model, such as "qwen/qwen3.8-27b". */
  model: z.string(),
  /** For people, such as "LFM3-VL 2B". The same as "model" when VIE does not know the model. */
  model_name: z.string(),
  /** What a person should know before choosing it, such as "A little slower." */
  note: z.string().nullable(),
  address: z.string().nullable(),
  has_key: z.boolean(),
  /** VIE uses this one for every new photo. Never more than one is active. */
  is_active: z.boolean(),
  available: z.boolean(),
  unavailable_reason: z.enum(["not_running", "starting", "no_key"]).nullable(),
  /** Its model is not in the memory of this computer now, so the next photo takes a little longer. */
  needs_loading: z.boolean(),
});
export type AiModel = z.infer<typeof aiModelSchema>;

/** Answer of GET /api/v1/ai-models. The local AIs are first. */
export const aiModelsResponseSchema = z.object({
  items: z.array(aiModelSchema),
  /** What a person can add. */
  platforms: z.array(aiPlatformSchema),
});
export type AiModelsResponse = z.infer<typeof aiModelsResponseSchema>;

const modelIdentifier = z.string().trim().min(1, "Choose a model.").max(200);
const apiKey = z
  .string()
  .trim()
  .min(1, "Paste the key.")
  .max(500, "This is too long for a key.")
  // A header cannot hold anything else.
  .regex(/^[\x21-\x7e]*$/, "A key has no spaces or special letters.");

/** Where to look for models. Body of POST /api/v1/ai-models/available. Saves nothing. */
export const findModelsRequestSchema = z.object({
  platform: z.string(),
  key: apiKey.optional(),
  address: z.string().trim().max(500).optional(),
});
export type FindModelsRequest = z.infer<typeof findModelsRequestSchema>;

/**
 * Answer of POST /api/v1/ai-models/available and GET /api/v1/ai-models/:id/available: the names of
 * all models on the platform. Not all of them can read photos.
 */
export const availableModelsSchema = z.object({ models: z.array(z.string()) });
export type AvailableModels = z.infer<typeof availableModelsSchema>;

/**
 * Body of POST /api/v1/ai-models. VIE asks the platform first. A wrong key or an unknown model gives
 * "invalid_request" with the field in "errors".
 */
export const createAiModelRequestSchema = findModelsRequestSchema.extend({
  model: modelIdentifier,
});
export type CreateAiModelRequest = z.infer<typeof createAiModelRequestSchema>;

/** Body of PATCH /api/v1/ai-models/:id. The address stays, so a saved key never goes elsewhere. */
export const changeAiModelRequestSchema = z.object({
  model: modelIdentifier.optional(),
  key: apiKey.optional(),
});
export type ChangeAiModelRequest = z.infer<typeof changeAiModelRequestSchema>;

/** Body of PUT /api/v1/ai-models/active. */
export const activateAiModelRequestSchema = z.object({ id: z.uuid() });
export type ActivateAiModelRequest = z.infer<typeof activateAiModelRequestSchema>;
