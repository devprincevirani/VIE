import { z } from "zod";
import { imageRejectedReasonSchema } from "./image.js";
import { serviceNameSchema, type ServiceName } from "./internal.js";
import { modelErrorTypeSchema, taskOutputSchema, visionTaskSchema } from "./vision.js";

function message<Name extends string, Payload extends z.ZodType>(name: Name, payload: Payload) {
  return z.object({
    /** A receiver uses this to ignore a message that arrives twice. */
    id: z.uuid(),
    name: z.literal(name),
    occurred_at: z.iso.datetime(),
    organization_id: z.uuid(),
    request_id: z.string().min(1).max(128),
    payload,
  });
}

/**
 * Every message between services. A name starts with its receiver and ends with its version.
 * Messages never contain photos, file links or keys.
 */
export const messageSchema = z.discriminatedUnion("name", [
  message(
    "core.image-ready.v1",
    z.object({
      image_id: z.uuid(),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
    }),
  ),
  message(
    "core.image-rejected.v1",
    z.object({ image_id: z.uuid(), reason: imageRejectedReasonSchema }),
  ),
  message(
    "ai.run-step.v1",
    z.object({
      step_id: z.uuid(),
      analysis_id: z.uuid(),
      /** The ID of a saved AI. */
      deployment: z.string(),
      task: visionTaskSchema,
      /** The longest that one call may take. Waiting for its turn does not count. */
      time_limit_seconds: z.number().int().positive(),
      /** The AI service gives up after this time, also when the step still waits. */
      deadline_at: z.iso.datetime(),
    }),
  ),
  message(
    "core.step-completed.v1",
    z.object({
      step_id: z.uuid(),
      execution_id: z.uuid(),
      model: z.string(),
      revision: z.string().nullable(),
      output: taskOutputSchema,
      latency_ms: z.number().int().nonnegative(),
      /** Millionths of a dollar. */
      cost_micros: z.number().int().nonnegative(),
    }),
  ),
  message(
    "core.step-failed.v1",
    z.object({
      step_id: z.uuid(),
      execution_id: z.uuid().nullable(),
      model: z.string().nullable(),
      error_type: modelErrorTypeSchema,
    }),
  ),
]);
export type Message = z.infer<typeof messageSchema>;
export type MessageName = Message["name"];
export type MessageOf<Name extends MessageName> = Extract<Message, { name: Name }>;

/** The service whose queue a message goes to. */
export function receiverOf(name: MessageName): ServiceName {
  return serviceNameSchema.parse(name.split(".", 1)[0]);
}
