import type { StatusResponse } from "@vie/contracts";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Every text that says how to start or repair VIE. */
async function adviceFor(mode: "production" | "development", shared = "", hosted = "") {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("NEXT_PUBLIC_VIE_SHARED", shared);
  vi.stubEnv("NEXT_PUBLIC_VIE_HOSTED", hosted);
  vi.resetModules();
  const { describeStatus } = await import("../features/status/describe-status");
  const names = ["database", "redis", "image", "ai", "local_ai"] as const;
  const status: StatusResponse = {
    status: "degraded",
    checked_at: "2026-12-26T10:00:00.000Z",
    request_id: "test-request",
    checks: names.map((name) => ({ name, status: "unavailable", latency_ms: null })),
  };
  const results = [
    { outcome: "core-stopped" },
    { outcome: "silent" },
    { outcome: "web-app-stopped" },
    { outcome: "core-invalid", requestId: null },
    { outcome: "answered", status },
  ] as const;
  return JSON.stringify(results.map((result) => describeStatus(result).steps));
}

it("gives a developer the commands of the repository", async () => {
  const advice = await adviceFor("development");
  expect(advice).toContain("pnpm dev");
  expect(advice).toContain("pnpm infra:up");
  expect(advice).not.toMatch(/docker compose|start\.sh/);
});

it("gives people who use Docker the commands for docker-compose.app.yml", async () => {
  const advice = await adviceFor("production");
  expect(advice).toContain("docker compose -f docker-compose.app.yml up --detach --wait");
  expect(advice).not.toMatch(/pnpm|\.env\.local|\[core\]|start\.sh/);
});

it("names only files that people with the shared version have", async () => {
  const advice = await adviceFor("production", "1");
  expect(advice).toContain("start.sh (Mac and Linux) or start.cmd (Windows)");
  expect(advice).toContain("docker compose logs core");
  expect(advice).not.toMatch(/pnpm|\.env|docker-compose\.app\.yml|\[core\]/);
});

it("gives people who open VIE through the internet no commands", async () => {
  const advice = await adviceFor("production", "", "1");
  expect(advice).toContain("render.com");
  expect(advice).not.toMatch(/pnpm|docker|\.env|start\.sh|Terminal/i);
});
