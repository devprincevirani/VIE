import { z } from "zod";
import { aiChoiceSchema } from "./ai-models.js";
import { answerDataSchema } from "./answer.js";
import { boxSchema, confidenceSchema, modelErrorTypeSchema } from "./vision.js";

/** Body of POST /api/v1/analyses. */
export const createAnalysisRequestSchema = z.object({
  image_ids: z.array(z.uuid()).length(1),
  /** Without it, the active AI. */
  ai_model_id: z.uuid().optional(),
  /** What to look for. Without it, the recognition profile that comes with VIE. */
  profile_id: z.uuid().optional(),
});
export type CreateAnalysisRequest = z.infer<typeof createAnalysisRequestSchema>;

export const analysisStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "failed",
  "cancelled",
]);
export type AnalysisStatus = z.infer<typeof analysisStatusSchema>;

export const analysisErrorCodeSchema = z.enum([
  ...modelErrorTypeSchema.options,
  "image_rejected",
  "internal_error",
]);
export type AnalysisErrorCode = z.infer<typeof analysisErrorCodeSchema>;

export const analysisObjectSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  attributes: z.record(z.string(), z.string()),
  box: boxSchema,
  outline: z.array(z.object({ x: z.number(), y: z.number() })).nullable(),
  confidence: confidenceSchema,
  execution_id: z.uuid(),
});
export type AnalysisObject = z.infer<typeof analysisObjectSchema>;

/** Answer of GET /api/v1/analyses/:id, whichever model ran. Contract version 1.0. */
export const analysisSchema = z.object({
  contract_version: z.literal("1.0"),
  id: z.uuid(),
  status: analysisStatusSchema,
  ai: aiChoiceSchema,
  /** The platform for people, such as "Local AI" or "Groq", as it was when the analysis began. */
  ai_name: z.string(),
  /** The name is the one of today. The version is the one that this analysis used. */
  profile: z.object({ id: z.uuid(), name: z.string(), version: z.number().int().positive() }),
  images: z.array(
    z.object({
      id: z.uuid(),
      classifications: z.array(
        z.object({ label: z.string(), confidence: confidenceSchema, execution_id: z.uuid() }),
      ),
      objects: z.array(analysisObjectSchema),
      texts: z.array(
        z.object({ text: z.string(), box: boxSchema.nullable(), execution_id: z.uuid() }),
      ),
    }),
  ),
  /**
   * The answer in the shape that a person designed. null for a profile that only finds objects, and
   * until the analysis is completed.
   */
  data: answerDataSchema.nullable(),
  executions: z.array(
    z.object({
      id: z.uuid(),
      task: z.string(),
      model: z.string(),
      revision: z.string().nullable(),
      status: z.enum(["completed", "failed"]),
      used_fallback: z.boolean(),
      latency_ms: z.number().int().nonnegative().nullable(),
    }),
  ),
  validation: z.object({ schema_valid: z.boolean(), rule_violations: z.array(z.string()) }),
  review: z.object({ status: z.enum(["not_required"]), reasons: z.array(z.string()) }),
  error: z.object({ code: analysisErrorCodeSchema, detail: z.string() }).nullable(),
  created_at: z.iso.datetime(),
  started_at: z.iso.datetime().nullable(),
  finished_at: z.iso.datetime().nullable(),
});
export type Analysis = z.infer<typeof analysisSchema>;

export const analysisSummarySchema = analysisSchema
  .pick({
    id: true,
    status: true,
    ai: true,
    ai_name: true,
    created_at: true,
    finished_at: true,
    error: true,
  })
  .extend({
    image_id: z.uuid(),
    object_count: z.number().int().nonnegative(),
    profile_name: z.string(),
    /** With "extract", the answer has "data", and perhaps no objects. */
    task: z.enum(["detect", "extract"]),
  });
export type AnalysisSummary = z.infer<typeof analysisSummarySchema>;

/** Answer of GET /api/v1/analyses, newest first. Send next_cursor as "cursor" for the next page. */
export const analysisListSchema = z.object({
  items: z.array(analysisSummarySchema),
  next_cursor: z.string().nullable(),
});
export type AnalysisList = z.infer<typeof analysisListSchema>;
