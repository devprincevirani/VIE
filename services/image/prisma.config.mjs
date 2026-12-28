import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "prisma/config";

const envFile = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Creating the client needs no database, so these may be missing in a new copy of the project.
  datasource: {
    url: process.env.IMAGE_MIGRATION_DATABASE_URL,
    shadowDatabaseUrl: process.env.IMAGE_SHADOW_DATABASE_URL,
  },
});
