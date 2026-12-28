import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Database } from "./infrastructure/index.js";
import { testSettings } from "./test-support.js";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const ownerUrl = testSettings.CORE_TEST_MIGRATION_DATABASE_URL;

export function prisma(...args: string[]): Promise<{ stdout: string }> {
  return run("node_modules/.bin/prisma", args, {
    cwd: root,
    env: { ...process.env, CORE_MIGRATION_DATABASE_URL: ownerUrl },
  });
}

/** Vitest runs this once, before all test files. The files then share the database. */
export default async function setUpTestDatabase(): Promise<void> {
  await emptyTestDatabase();
  await prisma("migrate", "deploy");
}

/**
 * Removes everything the migrations created. The schema itself stays, because its permissions come
 * from create-databases.sh and are part of what the tests check.
 */
async function emptyTestDatabase(): Promise<void> {
  if (!new URL(ownerUrl).pathname.endsWith("_test")) {
    throw new Error("CORE_TEST_MIGRATION_DATABASE_URL must be a database whose name ends in _test");
  }
  const owner = new Database(ownerUrl);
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
        FOR item IN SELECT proname AS name FROM pg_proc
          WHERE pronamespace = 'public'::regnamespace
        LOOP
          EXECUTE format('DROP FUNCTION public.%I CASCADE', item.name);
        END LOOP;
      END
      $$`;
  } finally {
    await owner.onApplicationShutdown();
  }
}
