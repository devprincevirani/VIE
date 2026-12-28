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
  /** Leave it out on a server that cannot run an AI itself. VIE then has only online AIs. */
  LOCAL_AI_URL: httpUrl.optional(),
  /** For people who run Ollama on this computer. */
  OLLAMA_URL: httpUrl.default("http://127.0.0.1:11434"),
  /** Opens the saved keys of the platforms. With another secret, every key must be added again. */
  AI_KEYS_SECRET: z.string().min(32),
  INTERNAL_AUTH_SECRET: z.string().min(32),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;
