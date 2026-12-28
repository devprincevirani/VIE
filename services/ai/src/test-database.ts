import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Database } from "./infrastructure/index.js";
import { testSettings } from "./test-support.js";

/** Runs once before all tests: empties the test database and creates its tables. */
export async function setup(): Promise<void> {
  const ownerUrl = testSettings.AI_TEST_MIGRATION_DATABASE_URL;
  if (!new URL(ownerUrl).pathname.endsWith("_test")) {
    throw new Error("AI_TEST_MIGRATION_DATABASE_URL must be a database whose name ends in _test");
  }
  const owner = new Database(ownerUrl);
  // The schema itself stays, because its permissions come from create-databases.sh.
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
  await owner.onApplicationShutdown();
  await promisify(execFile)("node_modules/.bin/prisma", ["migrate", "deploy"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, AI_MIGRATION_DATABASE_URL: ownerUrl },
  });
}
