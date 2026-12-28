import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Database } from "./infrastructure/index.js";
import { testSettings } from "./test-settings.js";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const ownerUrl = testSettings.IMAGE_TEST_MIGRATION_DATABASE_URL;

export function prisma(...args: string[]): Promise<{ stdout: string }> {
  return run("node_modules/.bin/prisma", args, {
    cwd: root,
    env: { ...process.env, IMAGE_MIGRATION_DATABASE_URL: ownerUrl },
  });
}

/**
 * Runs once before all tests of this service: empties the test database and applies the migrations.
 * Each test then uses its own organizations, so test files can run at the same time. The schema
 * itself stays, because its permissions come from create-databases.sh.
 */
export default async function setUpTestDatabase(): Promise<void> {
  if (!new URL(ownerUrl).pathname.endsWith("_test")) {
    throw new Error(
      "IMAGE_TEST_MIGRATION_DATABASE_URL must be a database whose name ends in _test",
    );
  }
  const owner = new Database(ownerUrl, 1);
  try {
    await owner.client.$executeRaw`
      DO $$
      DECLARE item record;
      BEGIN
        FOR item IN SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' LOOP
          EXECUTE format('DROP TABLE public.%I CASCADE', item.name);
        END LOOP;
        FOR item IN
          SELECT typname AS name FROM pg_type
          WHERE typnamespace = 'public'::regnamespace AND typtype = 'e'
        LOOP
          EXECUTE format('DROP TYPE public.%I CASCADE', item.name);
        END LOOP;
      END
      $$`;
  } finally {
    await owner.onApplicationShutdown();
  }
  await prisma("migrate", "deploy");
}
