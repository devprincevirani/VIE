import { readFile } from "node:fs/promises";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../test-database.js";
import { testSettings } from "../test-support.js";
import { Database } from "./index.js";

const app = new Database(testSettings.CORE_TEST_DATABASE_URL);
// Owns the tables, so Row-Level Security does not apply to it.
const owner = new Database(testSettings.CORE_TEST_MIGRATION_DATABASE_URL);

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

  it("give old analyses the name of the AI that they used", async () => {
    const file = "../../prisma/migrations/20261226200000_add_ai_model_to_analyses/migration.sql";
    const migration = await readFile(new URL(file, import.meta.url), "utf8");
    const analyses = await owner.client.$transaction(async (tx) => {
      // PostgreSQL finds a temporary table before the real one with the same name.
      await tx.$executeRaw`
        CREATE TEMPORARY TABLE analyses ON COMMIT DROP AS
          SELECT unnest(ARRAY['local', 'online']::ai_choice[]) AS ai`;
      await tx.$executeRawUnsafe(migration);
      return tx.$queryRaw`SELECT ai::text, ai_model_id, ai_name FROM analyses ORDER BY ai`;
    });
    expect(analyses).toEqual([
      { ai: "local", ai_model_id: null, ai_name: "Local AI" },
      { ai: "online", ai_model_id: null, ai_name: "Google Gemini" },
    ]);
  });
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

describe("tables with an organization_id", () => {
  it("all have Row-Level Security with the same rule", async () => {
    const tables = await owner.client.$queryRaw<{ name: string; protected: boolean }[]>`
      SELECT c.relname AS name, c.relrowsecurity AND EXISTS (
        SELECT FROM pg_policies p
        WHERE p.tablename = c.relname AND p.policyname = 'organization_only'
          AND p.qual LIKE '%organization_id = %' AND p.with_check = p.qual
      ) AS protected
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
      WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
        AND a.attname = 'organization_id'`;
    expect(tables.length).toBeGreaterThanOrEqual(7);
    // VIE looks for a session before it knows the organization. Only the accounts module may read it.
    expect(tables.filter((table) => !table.protected)).toEqual([
      { name: "sessions", protected: false },
    ]);
  });
});

describe("one organization", () => {
  const create = (name: string) =>
    owner.client.organization.create({ data: { name, kind: "customer" } });

  it("sees only itself", async () => {
    const [mine] = await Promise.all([create("Mine"), create("Other")]);
    const seen = await app.asOrganization(mine.id, (tx) => tx.organization.findMany());
    expect(seen.map(({ id }) => id)).toEqual([mine.id]);
  });

  it("cannot change or delete another one", async () => {
    const [mine, other] = await Promise.all([create("Mine"), create("Other")]);
    const where = { id: other.id };
    const changed = await app.asOrganization(mine.id, async (tx) => [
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
      app.asOrganization(mine.id, (tx) =>
        tx.organization.create({ data: { name: "Extra", kind: "customer" } }),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("is not remembered after its transaction, and nothing is visible without one", async () => {
    const mine = await create("Mine");
    await app.asOrganization(mine.id, (tx) => tx.organization.count());
    await expect(app.client.organization.count()).resolves.toBe(0);
  });
});
