import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Database } from "../../infrastructure/index.js";
import { testSettings } from "../../test-support.js";
import { Profiles } from "./index.js";
import { renovationProfile } from "./renovation-profile.js";
import { profileDefinitionSchema } from "./rules/definition.js";

// Two processes, each with its own connections.
const first = new Database(testSettings.CORE_TEST_DATABASE_URL);
const second = new Database(testSettings.CORE_TEST_DATABASE_URL);
const profiles = new Profiles(first);

afterAll(() => Promise.all([first.onApplicationShutdown(), second.onApplicationShutdown()]));

const listVersions = (organizationId: string) =>
  first.asOrganization(organizationId, (tx) =>
    tx.profileVersion.findMany({ orderBy: { versionNumber: "asc" } }),
  );

const changed = {
  ...renovationProfile,
  definition: {
    ...renovationProfile.definition,
    time_limit_seconds: { local: 600, online: 60 },
  },
};

describe("the built-in profile", () => {
  it("is valid, and names each label once", () => {
    const { task } = profileDefinitionSchema.parse(renovationProfile.definition);
    const names = task.labels.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("is created once, also when two processes need it at the same time", async () => {
    const organizationId = randomUUID();
    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        (index % 2 ? profiles : new Profiles(second)).getActiveVersionId(organizationId),
      ),
    );
    expect(new Set(ids).size).toBe(1);
    const versions = await listVersions(organizationId);
    expect(versions).toMatchObject([{ id: ids[0], versionNumber: 1, status: "published" }]);
    expect(versions[0]?.definition).toEqual(renovationProfile.definition);
  });

  it("gets a new version when it changes, and uses the old one again when it changes back", async () => {
    const organizationId = randomUUID();
    const one = await profiles.getActiveVersionId(organizationId);
    const two = await profiles.getActiveVersionId(organizationId, changed);
    expect(two).not.toBe(one);
    expect(await profiles.getActiveVersionId(organizationId, changed)).toBe(two);
    expect(await profiles.getActiveVersionId(organizationId)).toBe(one);

    const versions = await listVersions(organizationId);
    expect(versions).toMatchObject([
      { id: one, versionNumber: 1, definition: renovationProfile.definition },
      { id: two, versionNumber: 2, definition: changed.definition },
    ]);
  });
});

describe("a published version", () => {
  it("from before people could choose an AI can still be read", async () => {
    const organizationId = randomUUID();
    const definition = {
      ...renovationProfile.definition,
      deployments: { local: "local", online: "gemini" },
    };
    const old = await profiles.getActiveVersionId(organizationId, {
      ...renovationProfile,
      definition,
    });
    expect((await listVersions(organizationId))[0]?.definition).toEqual(definition);
    const version = await first.asOrganization(organizationId, (tx) =>
      profiles.getVersion(tx, old),
    );
    expect(version.definition).toEqual(renovationProfile.definition);
    // The next analysis uses a new version.
    expect(await profiles.getActiveVersionId(organizationId)).not.toBe(old);
  });

  it.each([
    ["changed", "UPDATE profile_versions SET definition = '{}'"],
    ["made a draft again", "UPDATE profile_versions SET status = 'draft'"],
    ["deleted", "DELETE FROM profile_versions"],
  ])("cannot be %s", async (_name, sql) => {
    const organizationId = randomUUID();
    await profiles.getActiveVersionId(organizationId);
    await expect(
      first.asOrganization(organizationId, (tx) => tx.$executeRawUnsafe(sql)),
    ).rejects.toThrow(/published profile version can never change/);
  });
});
