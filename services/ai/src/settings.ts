import { connectionUrl, logLevelSchema } from "@vie/service-kit";
import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/ });

export const aiSettingsSchema = z.object({
  LOG_LEVEL: logLevelSchema,
  AI_HOST: z.string().default("127.0.0.1"),
  AI_PORT: z.coerce.number().int().min(1).max(65_535).default(4002),
  AI_DATABASE_URL: connectionUrl(/^postgres(ql)?$/),
  /** For one process. All processes together must stay below PostgreSQL's own limit. */
  AI_DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: connectionUrl(/^rediss?$/),
  IMAGE_URL: httpUrl,
  LOCAL_AI_URL: httpUrl,
  LOCAL_AI_MODEL: z.string().default("LFM3-VL-2B"),
  /** Without it, only the local AI works. */
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  INTERNAL_AUTH_SECRET: z.string().min(32),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;
