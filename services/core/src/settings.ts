import { z } from "zod";

/** The address can hold a password, in which a special character must be written as a code. */
const connectionUrl = (protocol: RegExp) =>
  z.url({ protocol }).refine(canDecode, "a % in the user name or password must be written as %25");

export const coreSettingsSchema = z.object({
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"]).default("info"),
  CORE_HOST: z.string().default("127.0.0.1"),
  CORE_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  CORE_DATABASE_URL: connectionUrl(/^postgres(ql)?$/),
  /** For one process. All processes together must stay below PostgreSQL's own limit. */
  CORE_DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: connectionUrl(/^rediss?$/),
});
export type CoreSettings = z.infer<typeof coreSettingsSchema>;

function canDecode(url: string): boolean {
  try {
    const { username, password } = new URL(url);
    decodeURIComponent(username + password);
    return true;
  } catch {
    return false;
  }
}
