import { z } from "zod";

/** Stable codes that customers can use in their software. Never change the meaning of a code. */
export const problemCodeSchema = z.enum([
  "invalid_request",
  "unauthorized",
  "forbidden",
  "not_found",
  "conflict",
  "payload_too_large",
  "unsupported_media_type",
  "too_many_requests",
  "service_unavailable",
  "internal_error",
]);
export type ProblemCode = z.infer<typeof problemCodeSchema>;

export const PROBLEM_CONTENT_TYPE = "application/problem+json";

/** Every error answer follows RFC 9457, with a code and the request ID added. */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int().min(400).max(599),
  code: problemCodeSchema,
  detail: z.string(),
  request_id: z.string().min(1),
  /** Only for invalid_request: what is wrong with each field. */
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type Problem = z.infer<typeof problemSchema>;
