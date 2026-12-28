import { randomUUID, randomUUIDv7 } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../test-database.js";
import { testSettings } from "../test-settings.js";
import { ForgetfulPg } from "./database.js";
import { Database } from "./index.js";

const app = new Database(testSettings.IMAGE_TEST_DATABASE_URL, 3);
// Owns the tables, so Row-Level Security does not apply to it.
const owner = new Database(testSettings.IMAGE_TEST_MIGRATION_DATABASE_URL, 1);
afterAll(() => Promise.all([app.onApplicationShutdown(), owner.onApplicationShutdown()]));

/** Saves a photo with one copy, as this organization. */
async function createImage(organizationId: string): Promise<string> {
  const id = randomUUIDv7();
  const storageKey = `test/${id}`;
  await app.asOrganization(organizationId, async (tx) => {
    await tx.image.create({
      data: { id, organizationId, storageKey, originalName: "a.jpg", sizeBytes: 1 },
    });
    await tx.imageDerivative.create({
      data: {
        imageId: id,
        organizationId,
        kind: "model",
        storageKey,
        width: 1,
        height: 1,
        sizeBytes: 1,
      },
    });
  });
  return id;
}

it("migrations give the same tables as schema.prisma", async () => {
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

describe("one organization", () => {
  it("sees and changes only its own photos and copies", async () => {
    const [mine, other] = [randomUUID(), randomUUID()];
    const [myImage, otherImage] = [await createImage(mine), await createImage(other)];
    await app.asOrganization(mine, async (tx) => {
      expect((await tx.image.findMany()).map(({ id }) => id)).toEqual([myImage]);
      expect((await tx.imageDerivative.findMany()).map(({ imageId }) => imageId)).toEqual([
        myImage,
      ]);
      const where = { id: otherImage };
      expect(await tx.image.updateMany({ where, data: { originalName: "x" } })).toEqual({
        count: 0,
      });
      expect(await tx.image.deleteMany({ where })).toEqual({ count: 0 });
      expect(await tx.imageDerivative.deleteMany({ where: { imageId: otherImage } })).toEqual({
        count: 0,
      });
    });
    await expect(app.client.image.count()).resolves.toBe(0);
    await expect(app.client.imageDerivative.count()).resolves.toBe(0);
  });

  it("cannot save a photo for another one", async () => {
    await expect(
      app.asOrganization(randomUUID(), (tx) =>
        tx.image.create({
          data: {
            organizationId: randomUUID(),
            storageKey: randomUUID(),
            originalName: "a",
            sizeBytes: 1,
          },
        }),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("the view for the regular check", () => {
  it("shows two IDs of a photo that has been processing for more than a minute", async () => {
    const organizationId = randomUUID();
    const [forgotten, recent, waiting] = [
      await createImage(organizationId),
      await createImage(organizationId),
      await createImage(organizationId),
    ];
    const twoMinutesAgo = new Date(Date.now() - 120_000);
    await owner.client.image.update({
      where: { id: forgotten },
      data: { status: "processing", updatedAt: twoMinutesAgo },
    });
    await owner.client.image.update({ where: { id: recent }, data: { status: "processing" } });
    await owner.client.image.update({ where: { id: waiting }, data: { updatedAt: twoMinutesAgo } });
    const rows = await app.client.$queryRaw`
      SELECT * FROM images_to_process WHERE organization_id = ${organizationId}::uuid`;
    expect(rows).toEqual([{ id: forgotten, organization_id: organizationId }]);
    await owner.client.image.deleteMany({ where: { id: forgotten } });
  });

  it.each([
    ["change", "UPDATE images_to_process SET organization_id = id"],
    ["delete", "DELETE FROM images_to_process"],
  ])("cannot be used to %s a photo", async (_name, sql) => {
    await expect(app.client.$executeRawUnsafe(sql)).rejects.toThrow(/permission denied/);
  });
});

it("the running service cannot change the migration history or a table", async () => {
  await expect(app.client.$executeRaw`DELETE FROM _prisma_migrations`).rejects.toThrow(
    /permission denied/,
  );
  await expect(app.client.$executeRaw`DROP TABLE images`).rejects.toThrow(/must be owner/);
});

it("the values of a query do not stay in memory", async () => {
  const adapter = await new ForgetfulPg(testSettings.IMAGE_TEST_DATABASE_URL).connect();
  const query = {
    sql: "SELECT $1::text",
    args: ["a large photo"],
    argTypes: [{ scalarType: "string" as const, arity: "scalar" as const }],
  };
  try {
    expect((await adapter.queryRaw(query)).rows).toEqual([["a large photo"]]);
    expect(query.args).toEqual([]);
  } finally {
    await adapter.dispose();
  }
});
