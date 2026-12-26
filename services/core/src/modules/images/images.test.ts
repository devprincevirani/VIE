import { randomUUID } from "node:crypto";
import {
  aiOptionsResponseSchema,
  createImageResponseSchema,
  imageSchema,
  problemSchema,
} from "@vie/contracts";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { type FakeServices, startFakeServices } from "../../fake-services.js";
import { type RunningCore, startCore, TEST_SECRET } from "../../test-support.js";

let fake: FakeServices;
let core: RunningCore;

beforeAll(async () => {
  fake = await startFakeServices(TEST_SECRET);
  core = await startCore({ IMAGE_URL: fake.url, AI_URL: fake.url });
});
afterEach(() => {
  fake.problem = null;
});
afterAll(async () => {
  await core.app.close();
  await fake.stop();
});

function send(method: string, path: string, body?: unknown): Promise<Response> {
  return fetch(`${core.url}/api/v1${path}`, {
    method,
    ...(body !== undefined && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

async function problemOf(response: Response) {
  const { status, code, detail, errors } = problemSchema.parse(await response.json());
  expect(status).toBe(response.status);
  return { code, detail, paths: errors?.map(({ path }) => path) };
}

describe("photos", () => {
  it("are created, completed and shown", async () => {
    const created = await send("POST", "/images", { file_name: " bath.jpg ", size_bytes: 1000 });
    expect(created.status).toBe(201);
    const { image, upload } = createImageResponseSchema.parse(await created.json());
    expect(image).toMatchObject({ file_name: "bath.jpg", status: "waiting_for_upload" });
    expect(upload.method).toBe("PUT");

    const completed = await send("POST", `/images/${image.id}/complete`);
    expect(completed.status).toBe(200);
    expect(imageSchema.parse(await completed.json()).status).toBe("processing");

    const shown = await send("GET", `/images/${image.id}`);
    expect(imageSchema.parse(await shown.json())).toEqual(fake.images.get(image.id));
  });

  it("can be deleted once", async () => {
    const { id } = fake.addImage();
    const deleted = await send("DELETE", `/images/${id}`);
    expect([deleted.status, await deleted.text()]).toEqual([204, ""]);
    expect(fake.images.has(id)).toBe(false);
    expect((await problemOf(await send("DELETE", `/images/${id}`))).code).toBe("not_found");
  });

  it.each([
    [{ size_bytes: 1000 }, ["file_name"]],
    [{ file_name: "a\u0000.jpg", size_bytes: 1000 }, ["file_name"]],
    [{ file_name: "a.jpg", size_bytes: 21 * 1024 * 1024 }, ["size_bytes"]],
  ])("are refused when the request is wrong: %j", async (body, paths) => {
    const response = await send("POST", "/images", body);
    expect(await problemOf(response)).toMatchObject({ code: "invalid_request", paths });
  });

  it("need a valid ID", async () => {
    expect(await problemOf(await send("GET", "/images/..%2Fdeployments"))).toMatchObject({
      code: "invalid_request",
      paths: ["id"],
    });
  });

  it.each([
    [404, "not_found"],
    [409, "conflict"],
    [413, "payload_too_large"],
  ] as const)("keep the %i of the Image service", async (status, code) => {
    fake.problem = { status, code, detail: "What the Image service says." };
    const response = await send("POST", `/images/${randomUUID()}/complete`);
    expect(response.status).toBe(status);
    expect(await problemOf(response)).toMatchObject({
      code,
      detail: "What the Image service says.",
    });
  });

  it("answer 503 when the Image service is broken or down", async () => {
    fake.problem = { status: 500, code: "internal_error", detail: "Secret inside" };
    const broken = await send("GET", `/images/${randomUUID()}`);
    const down = await startCore();
    try {
      const response = await fetch(`${down.url}/api/v1/images/${randomUUID()}`);
      for (const each of [broken, response]) {
        expect(await problemOf(each)).toEqual({
          code: "service_unavailable",
          detail: "Photos are not available right now. Try again later.",
          paths: undefined,
        });
      }
    } finally {
      await down.app.close();
    }
  });
});

describe("the AI options", () => {
  const getOptions = async (url: string) => {
    const response = await fetch(`${url}/api/v1/ai-options`);
    expect(response.status).toBe(200);
    return aiOptionsResponseSchema.parse(await response.json()).options;
  };

  it("say which AI can be used", async () => {
    expect(await getOptions(core.url)).toEqual([
      { ai: "local", model: "LFM3-VL 2B", available: true, unavailable_reason: null },
      { ai: "online", model: "Gemini Flash-Lite", available: false, unavailable_reason: "no_key" },
    ]);
  });

  it("are both unavailable when the AI service is down", async () => {
    const down = await startCore();
    try {
      const unavailable = { available: false, unavailable_reason: "not_running" };
      expect(await getOptions(down.url)).toEqual([
        { ai: "local", model: "Local AI", ...unavailable },
        { ai: "online", model: "Online AI", ...unavailable },
      ]);
    } finally {
      await down.app.close();
    }
  });
});
