import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Pages with faked services. Starts only the web app, on its own port:
// npx playwright test --config tests/e2e/pages.config.ts
const port = process.env["PAGES_PORT"] ?? "3901";
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: ".",
  // These need all of VIE.
  testIgnore: ["status.spec.ts", "failures.spec.ts"],
  outputDir: "../../test-results/pages",
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "computer", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node scripts/next.mjs dev --hostname 127.0.0.1",
    cwd: fileURLToPath(new URL("../../apps/web", import.meta.url)),
    env: { WEB_PORT: port },
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
