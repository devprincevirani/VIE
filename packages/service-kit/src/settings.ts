import { z } from "zod";

export class SettingsError extends Error {
  override readonly name = "SettingsError";
}

/** Reports every problem at once, by name only, because values can be secret. */
export function loadSettings<Schema extends z.ZodType>(
  schema: Schema,
  env: NodeJS.ProcessEnv,
): z.output<Schema> {
  // "NAME=" in a settings file means the same as leaving the line out.
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const result = schema.safeParse(filled);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    return filled[name] === undefined
      ? `- ${name} is missing`
      : `- ${name} is not valid: ${issue.message}`;
  });
  throw new SettingsError(["Some settings are missing or not valid:", ...problems].join("\n"));
}

/** For main.ts: stops the process with a readable message instead of a stack trace. */
export function loadSettingsOrExit<Schema extends z.ZodType>(
  schema: Schema,
  env: NodeJS.ProcessEnv = process.env,
): z.output<Schema> {
  try {
    return loadSettings(schema, env);
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

export const logLevelSchema = z
  .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
  .default("info");

/** The address can hold a password, in which a special character must be written as a code. */
export const connectionUrl = (protocol: RegExp) =>
  z.url({ protocol }).refine(canDecode, "a % in the user name or password must be written as %25");

function canDecode(url: string): boolean {
  try {
    const { username, password } = new URL(url);
    decodeURIComponent(username + password);
    return true;
  } catch {
    return false;
  }
}
