import { randomUUID } from "node:crypto";
import {
  type AiModel,
  aiModelSchema,
  aiModelsResponseSchema,
  availableModelsSchema,
  problemSchema,
} from "@vie/contracts";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type FakeServices, startFakeServices } from "../../fake-services.js";
import { addPerson } from "../../test-accounts.js";
import { logLines, type RunningCore, startCore, TEST_SECRET } from "../../test-support.js";

/** Must never be in an answer or a log line. */
const KEY = "sk-very-private-0123456789";

let fake: FakeServices;
let core: RunningCore;
/** Of an admin. */
let cookie: string;

beforeAll(async () => {
  fake = await startFakeServices(TEST_SECRET);
  core = await startCore({ IMAGE_URL: fake.url, AI_URL: fake.url });
  ({ cookie } = await addPerson(core));
});
afterEach(() => {
  fake.problem = null;
  fake.platformDelayMs = 0;
});
afterAll(async () => {
  await core.app.close();
  await fake.stop();
});

function send(method: string, path = "", body?: unknown, url = core.url): Promise<Response> {
  return fetch(`${url}/api/v1/ai-models${path}`, {
    method,
    headers: { cookie, ...(body !== undefined && { "content-type": "application/json" }) },
    ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}

async function list(): Promise<AiModel[]> {
  return aiModelsResponseSchema.parse(await (await send("GET")).json()).items;
}

async function add(): Promise<AiModel> {
  const response = await send("POST", "", { platform: "groq", model: "small-vision", key: KEY });
  expect(response.status).toBe(201);
  return aiModelSchema.strict().parse(await response.json());
}

async function problemOf(response: Response) {
  const { status, code, detail, errors } = problemSchema.parse(await response.json());
  expect(status).toBe(response.status);
  return { status, code, detail, errors };
}

/** Every route, with a request that is valid. */
const requests = (id: string = randomUUID()): [string, string, unknown?][] => [
  ["GET", ""],
  ["POST", "", { platform: "groq", model: "small-vision", key: KEY }],
  ["POST", "/available", { platform: "groq", key: KEY }],
  ["PUT", "/active", { id }],
  ["GET", `/${id}/available`],
  ["PATCH", `/${id}`, { key: KEY }],
  ["DELETE", `/${id}`],
];

describe("saved AIs", () => {
  it("are listed with the platforms, and never kept by a browser", async () => {
    const response = await send("GET");
    expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"]);
    const { items, platforms } = aiModelsResponseSchema.parse(await response.json());
    expect(items).toMatchObject([
      { platform_name: "Local AI – Fast", ai: "local", is_active: true, available: true },
      { platform_name: "Google Gemini", ai: "online", unavailable_reason: "no_key" },
    ]);
    expect(platforms).toMatchObject([{ id: "groq", needs_key: true }]);
  });

  it("show only an admin where the server of a company is", async () => {
    const own = fake.addAiModel({ platform_name: "ai.example", address: "https://ai.example/v1" });
    const user = await addPerson(core, "user");
    const addressFor = async (headers: { cookie: string }) => {
      const response = await fetch(`${core.url}/api/v1/ai-models`, { headers });
      const { items } = aiModelsResponseSchema.parse(await response.json());
      return items.find(({ id }) => id === own.id)?.address;
    };
    expect(await addressFor({ cookie })).toBe("https://ai.example/v1");
    expect(await addressFor({ cookie: user.cookie })).toBeNull();
    fake.aiModels.splice(fake.aiModels.indexOf(own), 1);
  });

  it("are added, changed, made active and deleted", async () => {
    const added = await add();
    expect(added).toMatchObject({ platform_name: "Groq", has_key: true, is_active: false });
    expect(fake.keys.get(added.id)).toBe(KEY);

    const changed = await send("PATCH", `/${added.id}`, { model: "large-vision", key: "new-key" });
    expect(changed.status).toBe(200);
    expect(aiModelSchema.parse(await changed.json())).toEqual({
      ...added,
      model: "large-vision",
      model_name: "large-vision",
    });
    expect(fake.keys.get(added.id)).toBe("new-key");

    const activated = await send("PUT", "/active", { id: added.id });
    expect(activated.status).toBe(200);
    expect(aiModelSchema.parse(await activated.json()).is_active).toBe(true);
    expect((await list()).filter(({ is_active }) => is_active)).toMatchObject([{ id: added.id }]);
    expect(await problemOf(await send("DELETE", `/${added.id}`))).toMatchObject({
      code: "conflict",
      detail: "This AI cannot be deleted.",
    });

    const [local] = await list();
    await send("PUT", "/active", { id: local?.id });
    const deleted = await send("DELETE", `/${added.id}`);
    expect([deleted.status, await deleted.text()]).toEqual([204, ""]);
    expect(await problemOf(await send("DELETE", `/${added.id}`))).toMatchObject({
      code: "not_found",
      detail: "There is no AI with this ID.",
    });
  });

  it("have models to choose from, before and after they are saved", async () => {
    const { id } = await add();
    const before = await send("POST", "/available", { platform: "groq", key: KEY });
    const after = await send("GET", `/${id}/available`);
    expect(after.headers.get("cache-control")).toBe("no-store");
    for (const response of [before, after]) {
      expect(response.status).toBe(200);
      expect(availableModelsSchema.parse(await response.json()).models).toContain("small-vision");
    }
  });
});

describe("a problem", () => {
  it.each([
    ["POST", "", { platform: "groq" }, "model"],
    ["POST", "", { platform: "groq", model: "a", key: "has a space" }, "key"],
    ["POST", "/available", {}, "platform"],
    ["PUT", "/active", { id: "groq" }, "id"],
    ["PATCH", `/${randomUUID()}`, { model: "" }, "model"],
    ["GET", "/groq/available", undefined, "id"],
    ["DELETE", "/..%2Flocal-ai", undefined, "id"],
  ])("in %s %s is found before the AI service is asked: %j", async (method, path, body, field) => {
    fake.problem = { status: 500, code: "internal_error", detail: "Asked anyway" };
    expect(await problemOf(await send(method, path, body))).toMatchObject({
      code: "invalid_request",
      errors: [{ path: field }],
    });
  });

  it("with a key or a model names its field", async () => {
    const wrongKey = { path: "key", message: "This key is wrong." };
    const wrongModel = { path: "model", message: "There is no such model." };
    const { id } = await add();
    for (const [method, path, body, errors] of [
      ["POST", "", { platform: "groq", model: "x", key: "wrong-key" }, [wrongKey, wrongModel]],
      ["POST", "/available", { platform: "groq", key: "wrong-key" }, [wrongKey]],
      ["PATCH", `/${id}`, { model: "x" }, [wrongModel]],
    ] as const) {
      expect(await problemOf(await send(method, path, body))).toMatchObject({
        status: 400,
        code: "invalid_request",
        errors,
      });
    }
  });

  it.each([
    [404, "not_found"],
    [409, "conflict"],
    [503, "service_unavailable"],
  ] as const)("that the AI service explains with %i reaches the person", async (status, code) => {
    fake.problem = { status, code, detail: "Groq did not answer. Try again." };
    for (const [method, path, body] of requests()) {
      const { detail } = fake.problem;
      expect(await problemOf(await send(method, path, body))).toMatchObject({
        status,
        code,
        detail,
      });
    }
  });

  it("answers 503 when the AI service is broken or down", async () => {
    fake.problem = { status: 500, code: "internal_error", detail: "Secret inside" };
    const down = await startCore();
    try {
      for (const [method, path, body] of requests()) {
        for (const url of [core.url, down.url]) {
          expect(await problemOf(await send(method, path, body, url))).toEqual({
            status: 503,
            code: "service_unavailable",
            detail: "VIE's AI service is not running. Try again in a moment.",
          });
        }
      }
    } finally {
      await down.app.close();
    }
  });
});

describe("a slow platform", () => {
  it("gets more time than the AI service itself", async () => {
    const { id } = await add();
    // Longer than other calls to the AI service may take.
    fake.platformDelayMs = 3_300;
    const responses = await Promise.all(
      requests(id)
        .filter(([method, path]) => method !== "GET" || path !== "")
        .filter(([method]) => method !== "PUT" && method !== "DELETE")
        .map(([method, path, body]) => send(method, path, body)),
    );
    expect(responses.map(({ status }) => status)).toEqual([201, 200, 200, 200]);
  }, 10_000);
});

describe("a key", () => {
  it("is in no answer and no log line, whatever goes wrong", async () => {
    logLines.length = 0;
    const { id } = await add();
    const down = await startCore();
    const answers: string[] = [];
    const sendAll = async (url?: string): Promise<void> => {
      for (const [method, path, body] of requests(id).slice(0, 6)) {
        answers.push(await (await send(method, path, body, url)).text());
      }
    };
    try {
      await sendAll();
      await sendAll(down.url);
      for (const status of [200, 400, 500]) {
        // Status 200 with this body is an answer in a wrong format.
        fake.problem = { status, code: "internal_error", detail: "No" };
        await sendAll();
      }
      for (const body of [
        `{ "platform": "groq", "key": "${KEY}" `,
        { platform: 1, model: "a", key: KEY },
        { platform: "groq", model: "a", key: `${KEY} ${KEY}` },
        { platform: "groq", model: "a", key: KEY.repeat(30) },
        { platform: "groq", model: "a", key: { value: KEY } },
        { platform: "groq", model: "a".repeat(200_000), key: KEY },
      ]) {
        const response = await send("POST", "", body);
        expect(response.status).toBeGreaterThanOrEqual(400);
        answers.push(await response.text());
      }
    } finally {
      await down.app.close();
    }
    expect(answers).toHaveLength(36);
    expect(answers.join()).not.toContain(KEY);
    expect(logLines.length).toBeGreaterThan(36);
    expect(JSON.stringify(logLines)).not.toContain(KEY);
  });
});
