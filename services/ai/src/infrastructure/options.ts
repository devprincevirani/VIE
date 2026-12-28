import type { LoggingOptions } from "@vie/observability";
import type { AiSettings } from "../settings.js";

export const AI_OPTIONS = Symbol("AI_OPTIONS");

export interface AiOptions extends Omit<AiSettings, "AI_HOST" | "AI_PORT"> {
  logDestination?: LoggingOptions["destination"];
  /** Start of every key in Redis. Tests use their own, so they never touch the running app. */
  prefix?: string;
  /** Tests use their own server instead of a real platform. The name is the ID of the platform. */
  platformUrls?: Partial<Record<string, string>>;
}
