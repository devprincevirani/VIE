import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/** Someone who sets WEB_PORT tests a copy that already runs. Starting VIE would change its databases. */
const testsOwnCopy = process.env["WEB_PORT"] !== undefined;
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const port = process.env["WEB_PORT"] ?? "3001";
const baseURL = `http://127.0.0.1:${port}`;

/** No test calls an AI. The upload and result pages get made-up answers. */
const pages = [
  "accounts.spec.ts",
  "status.spec.ts",
  "ai-models.spec.ts",
  "playground.spec.ts",
  "result.spec.ts",
  "screens.spec.ts",
  "templates.spec.ts",
];

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "phone", testMatch: pages, use: { ...devices["Pixel 7"] } },
    { name: "computer", testMatch: pages, use: { ...devices["Desktop Chrome"] } },
    {
      // Stops and starts VIE's own containers, so it runs alone, after everything else.
      name: "failures",
      testMatch: "failures.spec.ts",
      dependencies: ["phone", "computer"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  ...(!testsOwnCopy && {
    webServer: {
      command: "pnpm dev",
      url: `${baseURL}/api/v1/status`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
  }),
});
