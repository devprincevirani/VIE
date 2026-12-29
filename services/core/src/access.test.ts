import { randomUUID } from "node:crypto";
import {
  type AnalysisList,
  analysisListSchema,
  analysisSchema,
  createImageResponseSchema,
  type Image,
  imageSchema,
  PROBLEM_CONTENT_TYPE,
  problemSchema,
  REQUEST_ID_HEADER,
} from "@vie/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type FakeServices, startFakeServices } from "./fake-services.js";
import { Database } from "./infrastructure/index.js";
import { CheckAnalyses } from "./modules/analyses/index.js";
import { addPerson, type TestPerson } from "./test-accounts.js";
import {
  createProxy,
  type RunningCore,
  startCore,
  TEST_SECRET,
  testSettings,
  withPort,
} from "./test-support.js";

type Rule = "public" | "logged in" | "admin";

/** Who may use each address of Core. A new address fails a test until it is here. */
const RULES: Record<string, Rule> = {
  "GET /health/live": "public",
  "GET /health/ready": "public",
  // The documentation has no data of anyone. No guard sees these, because Nest does not route them.
  "GET /api/docs": "public",
  "GET /api/docs/": "public",
  "GET /api/docs/index.html": "public",
  "GET /api/docs/LICENSE": "public",
  "GET /api/docs/swagger-ui-init.js": "public",
  "GET /api/docs/docs/swagger-ui-init.js": "public",
  "GET /api/docs-json": "public",

  "GET /api/v1/status": "public",
  "GET /api/v1/auth/me": "public",
  "POST /api/v1/auth/setup": "public",
  "POST /api/v1/auth/login": "public",
  "POST /api/v1/auth/logout": "logged in",
  "POST /api/v1/auth/password": "logged in",
  "GET /api/v1/users": "admin",
  "POST /api/v1/users": "admin",
  "PATCH /api/v1/users/:id": "admin",

  "POST /api/v1/images": "logged in",
  "POST /api/v1/images/:id/complete": "logged in",
  "GET /api/v1/images/:id": "logged in",
  "DELETE /api/v1/images/:id": "logged in",
  "POST /api/v1/analyses": "logged in",
  "GET /api/v1/analyses": "logged in",
  "GET /api/v1/analyses/:id": "logged in",

  "GET /api/v1/ai-models": "logged in",
  "POST /api/v1/ai-models": "admin",
  "POST /api/v1/ai-models/available": "admin",
  "PUT /api/v1/ai-models/active": "admin",
  "GET /api/v1/ai-models/:id/available": "admin",
  "PATCH /api/v1/ai-models/:id": "admin",
  "DELETE /api/v1/ai-models/:id": "admin",

  "GET /api/v1/recognition-profiles": "logged in",
  "GET /api/v1/recognition-profiles/:id": "logged in",
  "POST /api/v1/recognition-profiles": "admin",
  "PATCH /api/v1/recognition-profiles/:id": "admin",
  "POST /api/v1/recognition-profiles/:id/rollback": "admin",
  "DELETE /api/v1/recognition-profiles/:id": "admin",
};

const owner = new Database(testSettings.CORE_TEST_MIGRATION_DATABASE_URL);
/** Other test files count and list the analyses of the usual organization at the same time. */
const organizationId = randomUUID();
let fake: FakeServices;
let core: RunningCore;

beforeAll(async () => {
  fake = await startFakeServices(TEST_SECRET);
  core = await startCore({ IMAGE_URL: fake.url, AI_URL: fake.url, organizationId });
});
afterAll(async () => {
  await core.app.close();
  await owner.onApplicationShutdown();
  await fake.stop();
});

const add = (role: TestPerson["role"]): Promise<TestPerson> =>
  addPerson(core, role, organizationId);

/** What Express keeps of each address, and of each middleware. */
interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  /** "/" for a middleware that sees every request. */
  rawPath: string;
}
const layers = (): Layer[] =>
  (core.app.getHttpAdapter().getInstance() as { router: { stack: Layer[] } }).router.stack;

describe("every address of Core", () => {
  it("has a rule, and every rule has an address", () => {
    const addresses = layers().flatMap(({ route }) =>
      route
        ? Object.keys(route.methods).map((method) => `${method.toUpperCase()} ${route.path}`)
        : [],
    );
    expect(addresses.sort()).toEqual(Object.keys(RULES).sort());
  });

  it("is in that list, except the files of the documentation", () => {
    // No guard sees what a middleware answers, so everything else needs a controller, and a rule.
    const paths = layers().flatMap(({ route, rawPath }) => (route ? [] : [rawPath]));
    expect([...new Set(paths)].sort()).toEqual(["/", "/api/docs", "/api/docs/docs"]);
  });

  it.each(Object.entries(RULES))("keeps its rule: %s is %s", async (address, rule) => {
    const [method = "", path = ""] = address.split(" ");
    const ask = async (cookie?: string) => {
      const response = await fetch(core.url + path.replace(":id", randomUUID()), {
        method,
        headers: { ...(cookie && { cookie }) },
      });
      const isProblem = response.headers.get("content-type")?.startsWith(PROBLEM_CONTENT_TYPE);
      const { code, detail } = isProblem ? problemSchema.parse(await response.json()) : {};
      return { status: response.status, code, detail };
    };
    const logInFirst = { status: 401, code: "unauthorized", detail: "Log in first." };
    const onlyAdmins = {
      status: 403,
      code: "forbidden",
      detail: "Only an admin can do this.",
    };
    const refusals = [401, 403];

    for (const cookie of [undefined, "vie_session=", `vie_session=${randomUUID()}`]) {
      const answer = await ask(cookie);
      if (rule === "public") expect(refusals).not.toContain(answer.status);
      else expect(answer).toEqual(logInFirst);
    }
    // New people for each address, because one of the addresses logs a person out.
    const asUser = await ask((await add("user")).cookie);
    if (rule === "admin") expect(asUser).toEqual(onlyAdmins);
    else expect(refusals).not.toContain(asUser.status);
    const asAdmin = await ask((await add("admin")).cookie);
    expect(refusals).not.toContain(asAdmin.status);
  });
});

describe("photos and results", () => {
  let anna: TestPerson;
  let ben: TestPerson;
  let admin: TestPerson;
  beforeEach(async () => {
    anna = await add("user");
    ben = await add("user");
    admin = await add("admin");
  });

  /** Always with the same request ID, so two equal answers have exactly the same text. */
  const send = (
    { cookie }: TestPerson,
    method: string,
    path: string,
    body?: unknown,
    url = core.url,
  ): Promise<Response> =>
    fetch(`${url}/api/v1${path}`, {
      method,
      headers: { cookie, "content-type": "application/json", [REQUEST_ID_HEADER]: "same" },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });

  const answerTo = async (...request: Parameters<typeof send>): Promise<[number, string]> => {
    const response = await send(...request);
    return [response.status, await response.text()];
  };

  /**
   * A photo that this person added. It never gets its file, so an analysis of it waits, and sends no
   * message that another test file could see.
   */
  async function addPhoto(person: TestPerson): Promise<Image> {
    const response = await send(person, "POST", "/images", { file_name: "a.jpg", size_bytes: 9 });
    expect(response.status).toBe(201);
    const { id } = createImageResponseSchema.parse(await response.json()).image;
    const image = fake.images.get(id);
    if (!image) throw new Error("The Image service does not have the photo");
    return image;
  }

  async function analyze(person: TestPerson, image: Image): Promise<string> {
    const response = await send(person, "POST", "/analyses", { image_ids: [image.id] });
    expect(response.status).toBe(202);
    return analysisSchema.parse(await response.json()).id;
  }

  async function list(person: TestPerson, query = ""): Promise<AnalysisList> {
    const response = await send(person, "GET", `/analyses${query}`);
    expect(response.status).toBe(200);
    return analysisListSchema.parse(await response.json());
  }
  const idsOf = ({ items }: AnalysisList): string[] => items.map(({ id }) => id);

  /** From before the login. */
  const addOldPhoto = (): Image => fake.addImage({ status: "waiting_for_upload" });
  const removeCreator = (id: string) =>
    owner.client.analysis.update({ where: { id }, data: { createdBy: null } });

  const requestsFor = (id: string) =>
    [
      ["GET", `/images/${id}`],
      ["POST", `/images/${id}/complete`],
      ["DELETE", `/images/${id}`],
    ] as const;

  it("a photo belongs to the person who added it", async () => {
    const image = await addPhoto(anna);
    expect(await owner.client.photoOwner.findMany({ where: { imageId: image.id } })).toMatchObject([
      { userId: anna.id, organizationId },
    ]);
    const shown = await send(anna, "GET", `/images/${image.id}`);
    expect(imageSchema.parse(await shown.json())).toEqual(image);
    expect((await send(anna, "POST", `/images/${image.id}/complete`)).status).toBe(200);
    expect((await send(anna, "DELETE", `/images/${image.id}`)).status).toBe(204);
    expect(fake.images.has(image.id)).toBe(false);
  });

  it("a photo of someone else, or without an owner, is for a User like one that never existed", async () => {
    const foreign = await addPhoto(anna);
    const ofAdmin = await addPhoto(admin);
    const old = addOldPhoto();
    for (const image of [foreign, ofAdmin, old]) {
      const unknown = requestsFor(randomUUID());
      for (const [index, [method, path]] of requestsFor(image.id).entries()) {
        const answer = await answerTo(ben, method, path);
        expect(answer[0]).toBe(404);
        expect(answer).toEqual(await answerTo(ben, method, unknown[index]?.[1] ?? ""));
        // An admin gets the same words from the Image service.
        expect(answer).toEqual(await answerTo(admin, method, unknown[index]?.[1] ?? ""));
      }
      // Nothing happened to it.
      expect(fake.images.get(image.id)?.status).toBe("waiting_for_upload");
    }
  });

  it("an admin sees and deletes every photo", async () => {
    for (const image of [await addPhoto(anna), await addPhoto(admin), addOldPhoto()]) {
      for (const [method, path] of requestsFor(image.id)) {
        expect((await send(admin, method, path)).status).toBe(method === "DELETE" ? 204 : 200);
      }
      expect(fake.images.has(image.id)).toBe(false);
    }
  });

  it("a photo whose owner could not be saved is refused, and no User sees it", async () => {
    const database = await createProxy(testSettings.CORE_TEST_DATABASE_URL);
    const other = await startCore({
      CORE_DATABASE_URL: withPort(testSettings.CORE_TEST_DATABASE_URL, database.port),
      IMAGE_URL: fake.url,
    });
    const addImage = fake.addImage.bind(fake);
    const made: Image[] = [];
    // The database goes away right after the Image service made the photo.
    fake.addImage = (changes) => {
      const image = addImage(changes);
      made.push(image);
      void database.stop();
      return image;
    };
    try {
      const body = { file_name: "a.jpg", size_bytes: 9 };
      const [status, text] = await answerTo(anna, "POST", "/images", body, other.url);
      expect(status).toBe(503);
      expect(made).toHaveLength(1);
      const [{ id } = { id: "" }] = made;
      expect(text).not.toContain(id);
      expect((await send(anna, "GET", `/images/${id}`)).status).toBe(404);
      expect((await send(ben, "GET", `/images/${id}`)).status).toBe(404);
      expect((await send(admin, "GET", `/images/${id}`)).status).toBe(200);
    } finally {
      fake.addImage = addImage;
      await other.app.close();
    }
  });

  it("a User cannot analyze a photo of someone else, and does not learn that it exists", async () => {
    const countAnalyses = () => owner.client.analysis.count({ where: { organizationId } });
    const before = await countAnalyses();
    const start = (person: TestPerson, imageId: string) =>
      answerTo(person, "POST", "/analyses", { image_ids: [imageId] });
    const unknown = await start(ben, randomUUID());
    expect(unknown[0]).toBe(400);
    expect(problemSchema.parse(JSON.parse(unknown[1]))).toMatchObject({
      code: "invalid_request",
      errors: [{ path: "image_ids.0", message: "There is no photo with this ID." }],
    });
    for (const { id } of [await addPhoto(anna), await addPhoto(admin), addOldPhoto()]) {
      expect(await start(ben, id)).toEqual(unknown);
    }
    expect(await countAnalyses()).toBe(before);
  });

  it("a result belongs to the person who asked for it, and an admin sees all", async () => {
    const photo = await addPhoto(anna);
    const own = await analyze(anna, photo);
    const ofBen = await analyze(ben, await addPhoto(ben));
    // Also of a photo that Anna added.
    const ofAdmin = await analyze(admin, photo);
    const old = await analyze(admin, addOldPhoto());
    await removeCreator(old);

    expect(await owner.client.analysis.findUnique({ where: { id: own } })).toMatchObject({
      createdBy: anna.id,
    });
    const shown = await send(anna, "GET", `/analyses/${own}`);
    expect(analysisSchema.parse(await shown.json())).toMatchObject({
      id: own,
      images: [{ id: photo.id }],
    });
    const unknown = await answerTo(anna, "GET", `/analyses/${randomUUID()}`);
    expect(unknown[0]).toBe(404);
    for (const id of [ofBen, ofAdmin, old]) {
      expect(await answerTo(anna, "GET", `/analyses/${id}`)).toEqual(unknown);
    }
    for (const id of [own, ofBen, ofAdmin, old]) {
      expect((await send(admin, "GET", `/analyses/${id}`)).status).toBe(200);
    }
    expect(await answerTo(admin, "GET", `/analyses/${randomUUID()}`)).toEqual(unknown);
  });

  it("the list has only the results of this person, also from page to page", async () => {
    expect(await list(anna)).toEqual({ items: [], next_cursor: null });
    const [annas, bens] = [await addPhoto(anna), await addPhoto(ben)];
    const old = await analyze(admin, addOldPhoto());
    await removeCreator(old);
    const oldest = await analyze(ben, bens);
    const first = await analyze(anna, annas);
    const between = await analyze(ben, bens);
    const second = await analyze(anna, annas);
    const newest = await analyze(admin, annas);

    expect(idsOf(await list(anna))).toEqual([second, first]);
    const page = await list(anna, "?limit=1");
    expect([idsOf(page), page.next_cursor]).toEqual([[second], second]);
    // There are older ones, but not of Anna, so her last page must not promise more.
    const last = await list(anna, `?limit=1&cursor=${second}`);
    expect([idsOf(last), last.next_cursor]).toEqual([[first], null]);
    // The ID of someone else is only a moment in time.
    expect(idsOf(await list(anna, `?cursor=${between}`))).toEqual([first]);
    expect(idsOf(await list(anna, `?cursor=${newest}`))).toEqual([second, first]);
    expect(await list(anna, `?cursor=${oldest}`)).toEqual({ items: [], next_cursor: null });

    expect(idsOf(await list(admin, "?limit=6"))).toEqual([
      newest,
      second,
      between,
      first,
      oldest,
      old,
    ]);
  });

  it("a result also continues when no person asks", async () => {
    const image = await addPhoto(anna);
    const id = await analyze(anna, image);
    const createdAt = new Date(Date.now() - 31_000);
    await owner.client.analysis.update({ where: { id }, data: { createdAt } });
    Object.assign(image, { status: "rejected", rejected_reason: "damaged" });
    await core.app.get(CheckAnalyses, { strict: false }).run(organizationId);
    const shown = await send(anna, "GET", `/analyses/${id}`);
    expect(analysisSchema.parse(await shown.json()).error).toEqual({
      code: "image_rejected",
      detail: "The photo is damaged and cannot be opened.",
    });
  });
});
