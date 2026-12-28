import { z } from "zod";

export const dependencyNameSchema = z.enum(["database", "redis", "image", "ai", "local_ai"]);
export type DependencyName = z.infer<typeof dependencyNameSchema>;

export const dependencyCheckSchema = z.object({
  name: dependencyNameSchema,
  status: z.enum(["working", "unavailable"]),
  /** How long the check took. null when the dependency did not answer. */
  latency_ms: z.number().nonnegative().nullable(),
});
export type DependencyCheck = z.infer<typeof dependencyCheckSchema>;

/** Answer of GET /api/v1/status. Core always answers 200 and reports problems in the body. */
export const statusResponseSchema = z.object({
  /** "degraded" when at least one dependency is unavailable. */
  status: z.enum(["working", "degraded"]),
  checked_at: z.iso.datetime(),
  request_id: z.string().min(1),
  /** Without "local_ai" when this VIE has no local AI. */
  checks: z.array(dependencyCheckSchema),
});
export type StatusResponse = z.infer<typeof statusResponseSchema>;
