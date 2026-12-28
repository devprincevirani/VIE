import { resolve } from "node:path";
import { connectionUrl, logLevelSchema } from "@vie/service-kit";
import { z } from "zod";

/** The same folder from src and from dist, wherever the process was started. */
const serviceFolder = resolve(import.meta.dirname, "..");

export const imageSettingsSchema = z.object({
  LOG_LEVEL: logLevelSchema,
  IMAGE_HOST: z.string().default("127.0.0.1"),
  IMAGE_PORT: z.coerce.number().int().min(1).max(65_535).default(4001),
  IMAGE_DATABASE_URL: connectionUrl(/^postgres(ql)?$/),
  /** For one process. All processes together must stay below PostgreSQL's own limit. */
  IMAGE_DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: connectionUrl(/^rediss?$/),
  IMAGE_STORAGE_DIR: z.string().transform((path) => resolve(serviceFolder, path)),
  IMAGE_LINK_SECRET: z.string().min(32),
  INTERNAL_AUTH_SECRET: z.string().min(32),
});
export type ImageSettings = z.infer<typeof imageSettingsSchema>;
