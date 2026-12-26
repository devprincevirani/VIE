import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadSettings, loadSettingsOrExit, SettingsError } from "./index.js";

const schema = z.object({
  PORT: z.coerce.number().int().max(65_535),
  DATABASE_URL: z.url(),
  LOG_LEVEL: z.enum(["info", "debug"]).default("info"),
});

const valid = { PORT: "4000", DATABASE_URL: "postgresql://app:hunter2@localhost/app" };

function messageFor(env: NodeJS.ProcessEnv): string {
  try {
    loadSettings(schema, env);
  } catch (error) {
    if (error instanceof SettingsError) return error.message;
  }
  throw new Error("Expected a SettingsError");
}

describe("loadSettings", () => {
  it("returns typed values, with defaults", () => {
    expect(loadSettings(schema, { ...valid, UNRELATED: "x" })).toEqual({
      PORT: 4000,
      DATABASE_URL: valid.DATABASE_URL,
      LOG_LEVEL: "info",
    });
  });

  it("treats an empty value as missing", () => {
    expect(loadSettings(schema, { ...valid, LOG_LEVEL: "" }).LOG_LEVEL).toBe("info");
    expect(messageFor({ ...valid, DATABASE_URL: "" })).toContain("DATABASE_URL is missing");
  });

  it("names every problem at once", () => {
    const message = messageFor({ PORT: "99999", LOG_LEVEL: "loud" });
    expect(message).toContain("PORT is not valid");
    expect(message).toContain("DATABASE_URL is missing");
    expect(message).toContain("LOG_LEVEL is not valid");
  });

  it("never shows a value", () => {
    const message = messageFor({ PORT: "hunter2", DATABASE_URL: "hunter2", LOG_LEVEL: "hunter2" });
    expect(message).not.toContain("hunter2");
  });
});

describe("loadSettingsOrExit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("prints only the message and stops with code 1", () => {
    const print = vi.spyOn(console, "error").mockReturnValue();
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("stopped");
    });

    expect(() => loadSettingsOrExit(schema, {})).toThrow("stopped");
    expect(exit).toHaveBeenCalledWith(1);
    expect(print.mock.calls).toEqual([[messageFor({})]]);
  });
});
