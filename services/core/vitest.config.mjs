import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const envFile = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  test: {
    name: "core",
    include: ["src/**/*.test.ts"],
    // Empties and migrates the test database once.
    globalSetup: "src/test-database.ts",
  },
});
