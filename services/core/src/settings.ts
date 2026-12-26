import { connectionUrl, logLevelSchema } from "@vie/service-kit";
import { z } from "zod";

export const coreSettingsSchema = z.object({
  LOG_LEVEL: logLevelSchema,
  CORE_HOST: z.string().default("127.0.0.1"),
  CORE_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  CORE_DATABASE_URL: connectionUrl(/^postgres(ql)?$/),
  /** For one process. All processes together must stay below PostgreSQL's own limit. */
  CORE_DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: connectionUrl(/^rediss?$/),
});
export type CoreSettings = z.infer<typeof coreSettingsSchema>;
