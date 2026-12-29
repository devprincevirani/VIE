import { connectionUrl, logLevelSchema } from "@vie/service-kit";
import { z } from "zod";

/** Every setting by itself, for a program that needs only some of them. */
export const coreSettingFields = z.object({
  LOG_LEVEL: logLevelSchema,
  CORE_HOST: z.string().default("127.0.0.1"),
  CORE_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  CORE_DATABASE_URL: connectionUrl(/^postgres(ql)?$/),
  /** For one process. All processes together must stay below PostgreSQL's own limit. */
  CORE_DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: connectionUrl(/^rediss?$/),
  IMAGE_URL: z.url({ protocol: /^https?$/ }),
  AI_URL: z.url({ protocol: /^https?$/ }),
  /**
   * The name under which other people open VIE, such as vie.onrender.com. It must have https, because
   * the browser then sends the login only that way. Without it, VIE answers only on this computer.
   */
  CORE_PUBLIC_HOST: z.hostname().optional(),
  /**
   * Whoever makes the account of the admin must know it. Without it, the first person who opens VIE
   * is the admin, which is only fine on a computer of their own.
   */
  CORE_SETUP_PASSWORD: z.string().min(16).max(200).optional(),
  /** Signs the calls between services. All services need the same value. */
  INTERNAL_AUTH_SECRET: z.string().min(32),
});
export const coreSettingsSchema = coreSettingFields.refine(
  (settings) =>
    settings.CORE_PUBLIC_HOST === undefined || settings.CORE_SETUP_PASSWORD !== undefined,
  {
    path: ["CORE_SETUP_PASSWORD"],
    error: "is needed with CORE_PUBLIC_HOST, or a stranger could become the admin",
    // Also when another setting is wrong, so a person sees every problem at once.
    when: () => true,
  },
);
export type CoreSettings = z.infer<typeof coreSettingsSchema>;
