import { randomUUID } from "node:crypto";
import {
  type CreateRecognitionProfileRequest,
  type ExtractDefinition,
  problemSchema,
  type RecognitionProfile,
  recognitionProfileDetailSchema,
  recognitionProfileSchema,
  recognitionProfilesResponseSchema,
} from "@vie/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Database } from "../../infrastructure/index.js";
import { TEST_ORGANIZATION_ID } from "../../request-context.js";
import { addPerson } from "../../test-accounts.js";
import { type RunningCore, startCore, testSettings } from "../../test-support.js";
import { Profiles } from "./index.js";
import { readyMadeProfiles } from "./ready-made/index.js";
import { renovationProfile } from "./renovation-profile.js";
import { profileDefinitionSchema } from "./rules/definition.js";
import { findUnsavableText } from "./rules/unsavable-text.js";
import { ChangeProfiles } from "./use-cases/change-profiles.js";
import { ReadProfiles } from "./use-cases/read-profiles.js";

// Two processes, each with its own connections.
const first = new Database(testSettings.CORE_TEST_DATABASE_URL);
const second = new Database(testSettings.CORE_TEST_DATABASE_URL);
const profiles = new Profiles(first);
const reading = new ReadProfiles(first, profiles);
const changing = new ChangeProfiles(first, profiles);

let core: RunningCore;
/** Of an admin. */
let cookie: string;
beforeAll(async () => {
  core = await startCore();
  ({ cookie } = await addPerson(core));
});
afterAll(() =>
  Promise.all([core.app.close(), first.onApplicationShutdown(), second.onApplicationShutdown()]),
);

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
    if (task.type !== "detect") throw new Error("The built-in profile finds objects");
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

/** Other test files use the same organization, so every template here has its own name. */
const uniqueName = (start = "Cars"): string => `${start} ${randomUUID()}`;

const taskWith = (instructions: string): ExtractDefinition => ({
  type: "extract",
  instructions,
  answer: {
    kind: "group",
    hint: "",
    fields: [
      { name: "Vehicle type", shape: { kind: "choice", hint: "", choices: ["car", "bus"] } },
      {
        name: "damage",
        shape: { kind: "list", hint: "Every damaged part", item: { kind: "text", hint: "" } },
      },
    ],
  },
});
const template = (name = uniqueName()): CreateRecognitionProfileRequest => ({
  name,
  description: "Looks at cars.",
  task: taskWith("Describe the vehicle."),
});

function send(method: string, path = "", body?: unknown): Promise<Response> {
  return fetch(`${core.url}/api/v1/recognition-profiles${path}`, {
    method,
    headers: { cookie, ...(body !== undefined && { "content-type": "application/json" }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

async function profileOf(response: Response, status = 200): Promise<RecognitionProfile> {
  expect(response.status).toBe(status);
  return recognitionProfileSchema.strict().parse(await response.json());
}
const add = async (body = template()): Promise<RecognitionProfile> =>
  profileOf(await send("POST", "", body), 201);

async function list() {
  const response = await send("GET");
  expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
  return recognitionProfilesResponseSchema.strict().parse(await response.json());
}

async function show(id: string) {
  const response = await send("GET", `/${id}`);
  expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
  return recognitionProfileDetailSchema.strict().parse(await response.json());
}

async function problemOf(response: Response) {
  const { status, code, detail, errors } = problemSchema.parse(await response.json());
  expect(status).toBe(response.status);
  return { code, detail, errors };
}

const nameTaken = {
  code: "invalid_request",
  errors: [{ path: "name", message: "There is already a template with this name." }],
};
const notFound = { code: "not_found", detail: "There is no template with this ID." };
const newOrganization = () => ({ organizationId: randomUUID(), requestId: "test" });

describe("the list of templates", () => {
  it("has the built-in one in a new organization, and the ready-made ones", async () => {
    const { items, ready_made } = await reading.list(newOrganization());
    expect(items).toMatchObject([
      { name: "Renovation", is_built_in: true, version: 1, task: { type: "detect" } },
    ]);
    expect(ready_made).toEqual(readyMadeProfiles);
  });

  it("has the built-in one first, then the others by name, without deleted ones", async () => {
    const context = newOrganization();
    const ids = new Map<string, string>();
    for (const name of ["Walls 10", "apples", "Walls 9", "Bikes", "Zebras"]) {
      ids.set(name, (await changing.create(context, template(name))).id);
    }
    await changing.delete(context, ids.get("Bikes") ?? "");
    const { items } = await reading.list(context);
    expect(items.map(({ name }) => name)).toEqual([
      "Renovation",
      "apples",
      "Walls 9",
      "Walls 10",
      "Zebras",
    ]);
    expect(items.filter((each) => each.is_built_in)).toHaveLength(1);
  });

  it("shows a new template", async () => {
    const added = await add();
    const { items } = await list();
    expect(items[0]).toMatchObject({ name: "Renovation", is_built_in: true });
    expect(items).toContainEqual(added);
  });
});

describe("a new template", () => {
  it("has version 1, and an analysis can use it", async () => {
    const request = template();
    const added = await add({ ...request, name: `  ${request.name} ` });
    expect(added).toMatchObject({ ...request, is_built_in: false, version: 1 });
    expect(await show(added.id)).toMatchObject({
      ...added,
      versions: [{ number: 1, is_active: true, task: request.task }],
    });

    const versionId = await profiles.findActiveVersionOf(TEST_ORGANIZATION_ID, added.id);
    const version = await first.asOrganization(TEST_ORGANIZATION_ID, (tx) =>
      profiles.getVersion(tx, versionId ?? ""),
    );
    expect(version).toEqual({
      profileId: added.id,
      name: request.name,
      versionNumber: 1,
      definition: {
        key: "answer",
        task: request.task,
        time_limit_seconds: { local: 900, online: 180 },
      },
    });
  });

  it("needs a name that no other template has, in any case of the letters", async () => {
    const { name } = await add(template(uniqueName("Küche")));
    for (const taken of [name, name.toUpperCase(), "Renovation", "renovation", " RENOVATION "]) {
      expect(await problemOf(await send("POST", "", template(taken)))).toMatchObject(nameTaken);
    }
  });

  it("is saved once when several requests with the same name race", async () => {
    const name = uniqueName();
    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        send("POST", "", template(index % 2 ? name : name.toUpperCase())),
      ),
    );
    const statuses = responses.map(({ status }) => status).sort();
    expect(statuses).toEqual([201, 400, 400, 400, 400, 400]);
    const refused = responses.find(({ status }) => status === 400);
    expect(await problemOf(refused as Response)).toMatchObject(nameTaken);
  });

  it("can have an unusual name, and the built-in one still works", async () => {
    const context = newOrganization();
    const names = [
      "Renovation 2",
      "Reno%",
      "Reno_ation",
      "'; DROP TABLE x --",
      'a "b" \\ c',
      "ремонт",
      "🚗",
      "null",
      "Renovatıon",
    ];
    // The first template of an organization cannot take the name of the built-in one.
    await expect(changing.create(context, template("RENOVATION"))).rejects.toThrow();
    for (const name of names) await changing.create(context, template(name));
    const id = await profiles.getActiveVersionId(context.organizationId);
    const { items } = await reading.list(context);
    expect(items).toHaveLength(names.length + 1);
    expect(items[0]).toMatchObject({ is_built_in: true, version: 1 });
    const builtInId = items[0]?.id ?? "";
    expect(await profiles.findActiveVersionOf(context.organizationId, builtInId)).toBe(id);
    // The built-in one also changes when VIE changes it.
    const next = await profiles.getActiveVersionId(context.organizationId, changed);
    expect(next).not.toBe(id);
    expect(await profiles.findActiveVersionOf(context.organizationId, builtInId)).toBe(next);
  });

  it("is refused when it is not complete", async () => {
    for (const [body, path] of [
      [{ ...template(), name: " " }, "name"],
      [{ ...template(), name: "a".repeat(61) }, "name"],
      [{ name: uniqueName() }, "task"],
      [{ ...template(), task: renovationProfile.definition.task }, "task.type"],
      [
        { ...template(), task: { ...taskWith("Look"), answer: { kind: "text", hint: "" } } },
        "task.answer",
      ],
      [{ ...template(), name: "a\0b" }, "name"],
      [{ ...template(), task: taskWith("Look\0") }, "task.instructions"],
    ] as const) {
      expect(await problemOf(await send("POST", "", body))).toMatchObject({
        code: "invalid_request",
        errors: expect.arrayContaining([expect.objectContaining({ path })]) as unknown,
      });
    }
  });

  it("is refused after 200 of them, also when two requests race", async () => {
    const context = newOrganization();
    const { organizationId } = context;
    await profiles.getActiveVersionId(organizationId);
    await first.asOrganization(organizationId, (tx) =>
      tx.recognitionProfile.createMany({
        data: Array.from({ length: 199 }, (_, index) => ({
          organizationId,
          name: `Template ${index}`,
          description: "",
        })),
      }),
    );
    const results = await Promise.allSettled([
      changing.create(context, template("One")),
      changing.create(context, template("Two")),
    ]);
    const [refused, ...others] = results.filter((result) => result.status === "rejected");
    expect(others).toEqual([]);
    expect(refused?.reason).toMatchObject({
      code: "conflict",
      message: "You have 200 templates, and VIE cannot save more. Delete one first.",
    });
    const saved = results.find((result) => result.status === "fulfilled");
    await changing.delete(context, saved?.value.id ?? "");
    await changing.create(context, template("Three"));
  });
});

describe("a changed template", () => {
  it("gets its new name and description at once, without a new version", async () => {
    const added = await add();
    const name = added.name.toUpperCase();
    const renamed = await profileOf(await send("PATCH", `/${added.id}`, { name }));
    expect(renamed).toEqual({ ...added, name, updated_at: renamed.updated_at });
    const described = await profileOf(await send("PATCH", `/${added.id}`, { description: "" }));
    expect(described).toMatchObject({ name, description: "", version: 1 });
    expect(await profileOf(await send("PATCH", `/${added.id}`, {}))).toEqual(described);
  });

  it("cannot take the name of another one, and then nothing changes", async () => {
    const [one, two] = [await add(), await add()];
    for (const name of [one.name.toLowerCase(), "Renovation"]) {
      const body = { name, description: "New", task: taskWith("New") };
      expect(await problemOf(await send("PATCH", `/${two.id}`, body))).toMatchObject(nameTaken);
    }
    expect((await show(two.id)).versions).toHaveLength(1);
    expect((await list()).items).toContainEqual(two);
  });

  it("gets a version for each new task, and none for the same task", async () => {
    const added = await add();
    const patch = (instructions: string) =>
      send("PATCH", `/${added.id}`, { task: taskWith(instructions) });
    expect(await profileOf(await patch("Two"))).toMatchObject({
      version: 2,
      task: taskWith("Two"),
    });
    expect(await profileOf(await patch("Two"))).toMatchObject({ version: 2 });
    expect(await profileOf(await patch("Three"))).toMatchObject({ version: 3 });
    // The same as version 1, so that one is active again.
    expect(await profileOf(await patch("Describe the vehicle."))).toMatchObject({ version: 1 });
    expect((await show(added.id)).versions).toMatchObject([
      { number: 3, is_active: false, task: taskWith("Three") },
      { number: 2, is_active: false, task: taskWith("Two") },
      { number: 1, is_active: true, task: added.task },
    ]);
    expect(await profileOf(await patch("Four"))).toMatchObject({ version: 4 });
  });

  it("keeps every version when several people save at the same time", async () => {
    const { id } = await add();
    const saved = await Promise.all(
      ["A", "B", "C", "D"].map(async (each) =>
        profileOf(await send("PATCH", `/${id}`, { task: taskWith(each) })),
      ),
    );
    expect(saved.map(({ version }) => version).sort()).toEqual([2, 3, 4, 5]);
    expect((await show(id)).versions).toHaveLength(5);
  });

  it("can go back to an older version, and forward again", async () => {
    const added = await add();
    await send("PATCH", `/${added.id}`, { task: taskWith("Two") });
    for (const version of [1, 2, 2]) {
      const response = await send("POST", `/${added.id}/rollback`, { version });
      expect(await profileOf(response)).toMatchObject({ version });
      const { versions } = await show(added.id);
      expect(versions.filter((each) => each.is_active)).toMatchObject([{ number: version }]);
      expect(versions).toHaveLength(2);
    }
    for (const version of [3, 9_000_000_000]) {
      const response = await send("POST", `/${added.id}/rollback`, { version });
      expect(await problemOf(response)).toMatchObject({
        code: "invalid_request",
        errors: [{ path: "version", message: `This template has no version ${version}.` }],
      });
    }
  });
});

describe("a deleted template", () => {
  it("is gone, but old analyses can still read their version", async () => {
    const added = await add();
    const versionId = await profiles.findActiveVersionOf(TEST_ORGANIZATION_ID, added.id);
    const response = await send("DELETE", `/${added.id}`);
    expect([response.status, await response.text()]).toEqual([204, ""]);

    for (const again of [
      send("GET", `/${added.id}`),
      send("PATCH", `/${added.id}`, { description: "" }),
      send("POST", `/${added.id}/rollback`, { version: 1 }),
      send("DELETE", `/${added.id}`),
    ]) {
      expect(await problemOf(await again)).toMatchObject(notFound);
    }
    expect((await list()).items.map(({ id }) => id)).not.toContain(added.id);
    expect(await profiles.findActiveVersionOf(TEST_ORGANIZATION_ID, added.id)).toBeUndefined();
    const version = await first.asOrganization(TEST_ORGANIZATION_ID, (tx) =>
      profiles.getVersion(tx, versionId ?? ""),
    );
    expect(version).toMatchObject({ name: added.name, definition: { task: added.task } });
  });

  it("gives its name back", async () => {
    const { id, name } = await add();
    await send("DELETE", `/${id}`);
    const next = await add(template(name));
    expect(next.id).not.toBe(id);
    await send("DELETE", `/${next.id}`);
    expect((await add(template(name))).version).toBe(1);
  });
});

describe("the built-in template", () => {
  it("cannot be changed, rolled back or deleted", async () => {
    const [builtIn] = (await list()).items;
    const path = `/${builtIn?.id ?? ""}`;
    for (const response of [
      await send("PATCH", path, { name: uniqueName() }),
      await send("PATCH", path, { task: taskWith("Look") }),
      await send("POST", `${path}/rollback`, { version: 1 }),
      await send("DELETE", path),
    ]) {
      expect(await problemOf(response)).toMatchObject({
        code: "conflict",
        detail:
          'The template "Renovation" comes with VIE and cannot be changed or deleted. Make a new template instead.',
      });
    }
    expect((await list()).items[0]).toEqual(builtIn);
    expect(await show(builtIn?.id ?? "")).toMatchObject({ is_built_in: true, name: "Renovation" });
  });
});

describe("another organization", () => {
  it("cannot see, change or use a template, and can use the same name", async () => {
    const mine = await add();
    const other = newOrganization();
    await changing.create(other, template(mine.name));

    expect((await reading.list(other)).items.map(({ id }) => id)).not.toContain(mine.id);
    const refused = { code: "not_found" };
    await expect(reading.get(other, mine.id)).rejects.toMatchObject(refused);
    await expect(changing.change(other, mine.id, { name: "Taken" })).rejects.toMatchObject(refused);
    await expect(changing.rollback(other, mine.id, { version: 1 })).rejects.toMatchObject(refused);
    await expect(changing.delete(other, mine.id)).rejects.toMatchObject(refused);
    expect(await profiles.findActiveVersionOf(other.organizationId, mine.id)).toBeUndefined();

    const versionId = await profiles.findActiveVersionOf(TEST_ORGANIZATION_ID, mine.id);
    const versions = await first.asOrganization(other.organizationId, (tx) =>
      profiles.getVersions(tx, [versionId ?? ""]),
    );
    expect(versions.size).toBe(0);
    expect((await list()).items).toContainEqual(mine);
  });
});

describe("a request", () => {
  it.each([
    ["GET", "/cars", undefined, "id"],
    ["DELETE", "/cars", undefined, "id"],
    ["PATCH", `/${randomUUID()}`, { name: "" }, "name"],
    ["POST", `/${randomUUID()}/rollback`, { version: 0 }, "version"],
  ])("%s %s with a wrong value names its field", async (method, path, body, field) => {
    expect(await problemOf(await send(method, path, body))).toMatchObject({
      code: "invalid_request",
      errors: [{ path: field }],
    });
  });
});

describe("a text that PostgreSQL cannot save", () => {
  it("is found with its path", () => {
    expect(findUnsavableText({ a: "\u{1F697} \\u0000", b: [1, null, { c: "" }] })).toBeUndefined();
    expect(findUnsavableText({ a: "", b: [{ c: "\0" }] })).toBe("b.0.c");
    expect(findUnsavableText({ a: "\uD83D" })).toBe("a");
  });
});
