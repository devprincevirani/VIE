import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "../generated/prisma/client.js";
import { testSettings } from "../test-support.js";
import { Database } from "./index.js";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../..", import.meta.url));
const ownerUrl = testSettings.CORE_TEST_MIGRATION_DATABASE_URL;

function prisma(...args: string[]): Promise<{ stdout: string }> {
  return run("node_modules/.bin/prisma", args, {
    cwd: root,
    env: { ...process.env, CORE_MIGRATION_DATABASE_URL: ownerUrl },
  });
}

/**
 * Removes everything the migrations created. The schema itself stays, because its permissions come
 * from create-databases.sh and are part of what these tests check.
 */
async function emptyTestDatabase(): Promise<void> {
  if (!new URL(ownerUrl).pathname.endsWith("_test")) {
    throw new Error("CORE_TEST_MIGRATION_DATABASE_URL must be a database whose name ends in _test");
  }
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
}

const app = new Database(testSettings.CORE_TEST_DATABASE_URL);
// Owns the tables, so Row-Level Security does not apply to it.
const owner = new Database(ownerUrl);

beforeAll(async () => {
  await emptyTestDatabase();
  await prisma("migrate", "deploy");
}, 30_000);

afterAll(() => Promise.all([app.onApplicationShutdown(), owner.onApplicationShutdown()]));

describe("migrations", () => {
  it("give the same tables as schema.prisma, starting from an empty database", async () => {
    // Runs every migration in the shadow database. The command fails if there is a difference.
    const { stdout } = await prisma(
      "migrate",
      "diff",
      "--from-migrations=prisma/migrations",
      "--to-schema=prisma/schema.prisma",
      "--exit-code",
    );
    expect(stdout).toContain("No difference detected");
  }, 30_000);
});

describe("the connection pool", () => {
  it("never opens more connections than its size", async () => {
    const small = new Database(testSettings.CORE_TEST_DATABASE_URL, 2);
    try {
      const rows = await Promise.all(
        Array.from(
          { length: 6 },
          () =>
            small.client.$queryRaw<{ pid: number }[]>`
              SELECT pg_backend_pid() AS pid FROM pg_sleep(0.05)`,
        ),
      );
      expect(new Set(rows.flat().map(({ pid }) => pid)).size).toBe(2);
    } finally {
      await small.onApplicationShutdown();
    }
  });
});

describe("the user that Core runs as", () => {
  it.each([
    ["add to the migration history", "INSERT INTO _prisma_migrations DEFAULT VALUES"],
    ["change the migration history", "UPDATE _prisma_migrations SET checksum = ''"],
    ["delete the migration history", "DELETE FROM _prisma_migrations"],
    ["create a table", "CREATE TABLE extra (id int)"],
  ])("cannot %s", async (_name, sql) => {
    await expect(app.client.$executeRawUnsafe(sql)).rejects.toThrow(/permission denied/);
  });

  it("cannot change or remove a table", async () => {
    for (const sql of ["ALTER TABLE organizations ADD extra int", "DROP TABLE organizations"]) {
      await expect(app.client.$executeRawUnsafe(sql)).rejects.toThrow(/must be owner/);
    }
  });
});

describe("organizations", () => {
  it("get a time-ordered ID and the default values", async () => {
    const first = await owner.client.organization.create({ data: { name: "A", kind: "customer" } });
    const second = await owner.client.organization.create({
      data: { name: "B", kind: "internal" },
    });
    expect(first).toMatchObject({ status: "active", photoRetentionDays: 90 });
    expect(first.createdAt).toBeInstanceOf(Date);
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(second.id > first.id).toBe(true);
  });

  it.each([0, -1])("cannot keep photos for %i days", async (photoRetentionDays) => {
    const data = { name: "A", kind: "customer" as const, photoRetentionDays };
    await expect(owner.client.organization.create({ data })).rejects.toThrow(
      /photo_retention_days_positive/,
    );
  });
});

describe("one organization", () => {
  const create = (name: string) =>
    owner.client.organization.create({ data: { name, kind: "customer" } });

  /** Runs work as the app user, for one organization. */
  function asOrganization<T>(
    id: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return app.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.organization_id', ${id}, true)`;
      return work(tx);
    });
  }

  it("sees only itself", async () => {
    const [mine] = await Promise.all([create("Mine"), create("Other")]);
    const seen = await asOrganization(mine.id, (tx) => tx.organization.findMany());
    expect(seen.map(({ id }) => id)).toEqual([mine.id]);
  });

  it("cannot change or delete another one", async () => {
    const [mine, other] = await Promise.all([create("Mine"), create("Other")]);
    const where = { id: other.id };
    const changed = await asOrganization(mine.id, async (tx) => [
      await tx.organization.updateMany({ where, data: { name: "Taken" } }),
      await tx.organization.deleteMany({ where }),
    ]);
    expect(changed).toEqual([{ count: 0 }, { count: 0 }]);
    await expect(owner.client.organization.findUnique({ where })).resolves.toMatchObject({
      name: "Other",
    });
  });

  it("cannot create another one", async () => {
    const mine = await create("Mine");
    await expect(
      asOrganization(mine.id, (tx) =>
        tx.organization.create({ data: { name: "Extra", kind: "customer" } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("is not remembered after its transaction, and nothing is visible without one", async () => {
    const mine = await create("Mine");
    await asOrganization(mine.id, (tx) => tx.organization.count());
    await expect(app.client.organization.count()).resolves.toBe(0);
  });
});
