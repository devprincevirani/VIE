import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function limitWith(factor: string | undefined): Promise<number> {
  vi.stubEnv("TIME_LIMIT_FACTOR", factor);
  vi.resetModules();
  const { timeLimit } = await import("./time-limits.js");
  return timeLimit(1_500);
}

it("changes nothing on a normal computer", async () => {
  expect(await limitWith(undefined)).toBe(1_500);
});

it("gives a slow server more time", async () => {
  expect(await limitWith("4")).toBe(6_000);
});

it.each(["0", "fast", "1000"])("refuses the factor %s", async (factor) => {
  await expect(limitWith(factor)).rejects.toThrow("TIME_LIMIT_FACTOR must be from 1 to 10");
});
