import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  type AiModel,
  aiModelSchema,
  type AiModelsResponse,
  aiModelsResponseSchema,
  availableModelsSchema,
  localAiResponseSchema,
  problemSchema,
} from "@vie/contracts";
import { InternalCallError, InternalClient, signInternalToken } from "@vie/infrastructure";
import { loadSettings } from "@vie/service-kit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "./app.js";
import { type AiOptions, Database } from "./infrastructure/index.js";
import { Deployments } from "./modules/deployments/index.js";
import { aiSettingsSchema } from "./settings.js";
import {
  createOptions,
  type FakeReply,
  type FakeServer,
  logLines,
  startFakeServer,
  testSettings,
} from "./test-support.js";

const organizationId = "0199a000-0000-7000-8000-000000000001";
const secret = createOptions().INTERNAL_AUTH_SECRET;
const KEY = "gsk_a-key-that-nobody-may-see";
const MODEL = "qwen/qwen3.8-27b";

const migration = new URL(
  "../prisma/migrations/20261228160000_save_two_local_ais/migration.sql",
  import.meta.url,
);

const owner = new Database(testSettings.AI_TEST_MIGRATION_DATABASE_URL);
let platform: FakeServer;
let app: NestExpressApplication;
let url: string;

/** Accepts one key and has three models. */
const answerAsPlatform = ({ path, headers }: FakeServer["requests"][number]): FakeReply => {
  if (path.startsWith("/ollama")) {
    return { body: { data: [{ id: "qwen3-vl:latest" }, { id: "big:120b-cloud" }] } };
  }
  if (headers.authorization !== `Bearer ${KEY}`) {
    return { status: 401, body: { error: { message: `Wrong: ${String(headers.authorization)}` } } };
  }
  return { body: { data: [{ id: "whisper" }, { id: MODEL }, { id: "other/model" }] } };
};

const cleanups: (() => Promise<unknown>)[] = [];
async function start(options?: Partial<AiOptions>): Promise<NestExpressApplication> {
  const started = await createApp(createOptions(options));
  await started.listen(0, "127.0.0.1");
  return started;
}

beforeAll(async () => {
  await owner.client.modelExecution.deleteMany();
  await owner.client.modelDeployment.deleteMany();
  platform = await startFakeServer(answerAsPlatform);
  app = await start({
    platformUrls: {
      groq: `${platform.url}/groq`,
      openai: `${platform.url}/openai`,
      ollama: `${platform.url}/ollama`,
    },
  });
  url = await app.getUrl();
});
afterAll(async () => {
  await app.close();
  await platform.close();
  await owner.onApplicationShutdown();
});
afterEach(async () => {
  platform.reply = answerAsPlatform;
  platform.requests.length = 0;
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
const call = <T>(schema: z.ZodType<T>, method: Method, path: string, body?: unknown, to = url) =>
  new InternalClient({ from: "core", to: "ai", baseUrl: to, secret }).request(schema, path, {
    organizationId,
    requestId: "test-1",
    method,
    body,
  });
const list = (): Promise<AiModelsResponse> => call(aiModelsResponseSchema, "GET", "/ai-models");
const add = (body: object): Promise<AiModel> =>
  call(aiModelSchema, "POST", "/ai-models", { platform: "groq", key: KEY, model: MODEL, ...body });
const activate = (id: string) => call(aiModelSchema, "PUT", "/ai-models/active", { id });
const remove = (id: string) => call(z.undefined(), "DELETE", `/ai-models/${id}`);

/** "Fast". */
async function getLocal(): Promise<AiModel> {
  const [local] = (await list()).items;
  if (local?.platform !== "local") throw new Error("The local AI must be first");
  return local;
}
/** The problem in the answer. Every answer is also searched for the key. */
async function refuse(request: Promise<unknown>) {
  const error: unknown = await request.catch((reason: unknown) => reason);
  if (!(error instanceof InternalCallError) || !error.problem) {
    throw new Error("Expected a problem", { cause: error });
  }
  expect(JSON.stringify(error.problem)).not.toContain(KEY);
  const { status, code, detail, errors } = error.problem;
  return { status, code, detail, errors };
}
const wrongField = (path: string, message: string | RegExp) => ({
  status: 400,
  code: "invalid_request",
  errors: [
    {
      path,
      message: typeof message === "string" ? message : (expect.stringMatching(message) as unknown),
    },
  ],
});

describe("the saved AIs", () => {
  it("start with the two local AIs, and the careful one is active", async () => {
    const { items, platforms } = await list();
    const fast = {
      id: expect.any(String) as string,
      platform: "local",
      platform_name: "Local AI – Fast",
      ai: "local",
      model: "LFM3-VL-2B-Q4",
      model_name: "LFM3-VL 2B Q4",
      note: "Quicker.",
      address: null,
      has_key: false,
      is_active: false,
      available: false,
      unavailable_reason: "not_running",
      needs_loading: false,
    };
    expect(items).toEqual([
      fast,
      {
        ...fast,
        platform_name: "Local AI – Careful",
        model: "LFM3-VL-2B-Q8",
        model_name: "LFM3-VL 2B Q8",
        note: "A little slower. Fewer mistakes about damage.",
        is_active: true,
      },
    ]);
    const ids = platforms.map(({ id }) => id);
    expect(ids).toEqual(["groq", "gemini", "openai", "ollama", "other"]);
  });

  it("can be added, chosen and deleted", async () => {
    const local = await getLocal();
    const groq = await add({});
    expect(groq).toMatchObject({
      platform_name: "Groq",
      model_name: "Qwen 3.8 27B",
      ai: "online",
      has_key: true,
      is_active: false,
      available: true,
    });
    expect((await activate(groq.id)).is_active).toBe(true);
    expect((await list()).items.map(({ id, is_active }) => [id, is_active])).toEqual([
      [local.id, false],
      [expect.any(String), false],
      [groq.id, true],
    ]);
    expect(await refuse(remove(groq.id))).toMatchObject({ status: 409, code: "conflict" });

    await activate(local.id);
    await remove(groq.id);
    expect((await list()).items).toHaveLength(2);
    for (const again of [remove(groq.id), activate(groq.id)]) {
      expect(await refuse(again)).toMatchObject({ status: 404 });
    }
    // The row stays for the calls that belong to it, but nobody can use the key again.
    expect(await owner.client.modelDeployment.findUnique({ where: { id: groq.id } })).toMatchObject(
      { encryptedKey: null },
    );
  });

  it("have exactly one active AI, also when many people choose at the same moment", async () => {
    const added = await Promise.all([add({}), add({}), add({})]);
    await Promise.all([...added, ...added].map(({ id }) => activate(id)));
    expect((await list()).items.filter(({ is_active }) => is_active)).toHaveLength(1);
    await activate((await getLocal()).id);
    await Promise.all(added.map(({ id }) => remove(id)));
  });

  it("can get another model or key, and are checked again", async () => {
    const { id } = await add({});
    const change = (body: object) => call(aiModelSchema, "PATCH", `/ai-models/${id}`, body);
    // With the saved key.
    expect(await change({ model: "other/model" })).toMatchObject({
      model: "other/model",
      model_name: "other/model",
    });
    expect(await refuse(change({ model: "nothing" }))).toMatchObject(
      wrongField("model", /Groq has no model/),
    );
    expect(await refuse(change({ key: "wrong" }))).toMatchObject(
      wrongField("key", /does not accept this key/),
    );
    expect((await call(availableModelsSchema, "GET", `/ai-models/${id}/available`)).models).toEqual(
      ["whisper", MODEL, "other/model"],
    );
    await remove(id);
  });

  it("keep the ID and the choice of the only local AI that VIE had before", async () => {
    const before = await getLocal();
    const { client } = owner;
    const { platform_name, ...saved } = before;
    await client.modelDeployment.deleteMany({
      where: { platform: "local", id: { not: before.id } },
    });
    await client.modelDeployment.update({
      where: { id: before.id },
      data: { modelIdentifier: "LFM3-VL-2B", isActive: true },
    });
    for (const sql of [
      'DROP INDEX "model_deployments_local_models"',
      `CREATE UNIQUE INDEX "model_deployments_one_local"
         ON "model_deployments"("platform") WHERE (platform = 'local')`,
      ...readFileSync(migration, "utf8")
        .split(";")
        .filter((statement) => statement.trim()),
    ]) {
      await client.$executeRawUnsafe(sql);
    }

    const updated = await start();
    cleanups.push(() => updated.close());
    const answer = await call(
      aiModelsResponseSchema,
      "GET",
      "/ai-models",
      undefined,
      await updated.getUrl(),
    );
    expect(platform_name).toBe("Local AI – Fast");
    expect(answer.items).toMatchObject([
      { ...saved, platform_name, is_active: true },
      { platform_name: "Local AI – Careful", is_active: false },
    ]);
  });

  it("never include a changed or deleted local AI", async () => {
    const { id } = await getLocal();
    const change = call(aiModelSchema, "PATCH", `/ai-models/${id}`, { model: "other" });
    expect(await refuse(change)).toMatchObject({ status: 409 });
    expect(await refuse(remove(id))).toMatchObject({ status: 409 });
    expect(await refuse(add({ platform: "local" }))).toMatchObject(
      wrongField("platform", "The local AI is already there."),
    );
  });
});

describe("a new AI is refused, and not saved,", () => {
  it.each<[string, object, string, string | RegExp]>([
    ["with a wrong key", { key: "wrong" }, "key", "Groq does not accept this key. Copy it again."],
    ["without a key", { key: undefined }, "key", "Paste the key."],
    ["with a key that is not a key", { key: "two words" }, "key", /no spaces/],
    ["with an unknown model", { model: "nothing" }, "model", /Groq has no model with this name/],
    ["on an unknown platform", { platform: "none" }, "platform", /does not know this platform/],
    ["without an address", { platform: "other" }, "address", /not an address/],
    [
      "with an address inside this computer",
      { platform: "other", address: "https://redis:6379" },
      "address",
      /public name/,
    ],
    [
      "with a model on the servers of Ollama",
      { platform: "ollama", model: "big:120b-cloud" },
      "model",
      /not on this computer/,
    ],
  ])("%s", async (_name, body, field, message) => {
    expect(await refuse(add(body))).toMatchObject(wrongField(field, message));
    expect((await list()).items).toHaveLength(2);
  });

  it("when the platform does not answer", async () => {
    platform.reply = () => ({ status: 500 });
    expect(await refuse(add({}))).toMatchObject({
      status: 503,
      detail: "Groq did not answer. Try again.",
    });
    expect(await refuse(add({ platform: "ollama", model: "any" }))).toMatchObject({
      status: 503,
      detail: "Ollama is not running on this computer. Start it and try again.",
    });
  });
});

it("Ollama needs no key, and its models run on this computer", async () => {
  const models = await call(availableModelsSchema, "POST", "/ai-models/available", {
    platform: "ollama",
  });
  expect(models).toEqual({ models: ["qwen3-vl:latest"] });
  const { id, ...ollama } = await add({ platform: "ollama", key: undefined, model: "qwen3-vl" });
  expect(ollama).toMatchObject({ ai: "local", has_key: false, available: true });
  await remove(id);
});

describe("a key", () => {
  it("is locked in the database, and stays shut with another secret or address", async () => {
    const { id } = await add({});
    const { encryptedKey } = await owner.client.modelDeployment.findUniqueOrThrow({
      where: { id },
    });
    const text = Buffer.from(encryptedKey ?? []).toString("latin1");
    expect(text.length).toBeGreaterThan(KEY.length);
    expect(text).not.toContain(KEY);

    const other = await start({ AI_KEYS_SECRET: "another-secret-that-is-long-enough-to-use" });
    cleanups.push(() => other.close());
    expect(await other.get(Deployments, { strict: false }).find(id)).toMatchObject({
      hasKey: false,
    });
    const { keys } = app.get(Deployments, { strict: false });
    const place = { platform: "groq", endpoint: null };
    expect(keys.open(encryptedKey ?? new Uint8Array(), place)).toBe(KEY);
    expect(keys.open(encryptedKey ?? new Uint8Array(), { ...place, endpoint: "https://x.y" })).toBe(
      null,
    );
    await remove(id);
  });

  it("is in no answer and no log", async () => {
    const saved = await add({});
    expect(JSON.stringify([saved, await list()])).not.toContain(KEY);
    await remove(saved.id);
    expect(logLines.join("")).not.toContain(KEY);
  });
});

describe("the local AI", () => {
  it("is a problem on the status page when a model could not load, but its card stays", async () => {
    const model = (id: string, status: object) => ({
      id,
      status: { value: "unloaded", ...status },
    });
    const server = await startFakeServer(() => ({
      body: { data: [model("LFM3-VL-2B-Q4", {}), model("LFM3-VL-2B-Q8", { failed: true })] },
    }));
    const other = await start({ LOCAL_AI_URL: server.url });
    cleanups.push(
      () => server.close(),
      () => other.close(),
    );
    const address = await other.getUrl();
    expect(await call(localAiResponseSchema, "GET", "/local-ai", undefined, address)).toEqual({
      used: true,
      available: false,
      unavailable_reason: "not_running",
    });
    const { items } = await call(aiModelsResponseSchema, "GET", "/ai-models", undefined, address);
    const usable = { available: true, unavailable_reason: null, needs_loading: true };
    expect(items).toMatchObject([usable, usable]);
  });

  it("can be checked without a database", async () => {
    const alone = await start({ AI_DATABASE_URL: "postgresql://user:password@127.0.0.1:1/none" });
    cleanups.push(() => alone.close());
    const address = await alone.getUrl();
    const answer = call(localAiResponseSchema, "GET", "/local-ai", undefined, address);
    expect(await answer).toEqual({
      used: true,
      available: false,
      unavailable_reason: "not_running",
    });
    expect((await fetch(`${address}/health/live`)).status).toBe(200);
    expect((await fetch(`${address}/health/ready`)).status).toBe(503);
  });

  it("and the saved AIs are only for other VIE services", async () => {
    const toImage = signInternalToken(secret, { from: "core", to: "image", organizationId });
    for (const headers of [{}, { "x-internal-token": "wrong" }, { "x-internal-token": toImage }]) {
      for (const path of ["ai-models", "local-ai", `ai-models/${randomUUID()}/available`]) {
        const response = await fetch(`${url}/internal/v1/${path}`, { headers });
        expect(response.status).toBe(401);
        expect(problemSchema.parse(await response.json()).code).toBe("unauthorized");
      }
    }
  });
});

describe("without a local AI", () => {
  let server: NestExpressApplication;
  let address: string;
  const ask = <T>(schema: z.ZodType<T>, method: Method, path: string, body?: unknown) =>
    call(schema, method, path, body, address);
  const addHere = (body: object = {}, to = address) =>
    call(
      aiModelSchema,
      "POST",
      "/ai-models",
      { platform: "groq", key: KEY, model: MODEL, ...body },
      to,
    );
  const listHere = () => ask(aiModelsResponseSchema, "GET", "/ai-models");

  beforeEach(async () => {
    await owner.client.modelDeployment.deleteMany();
    const platformUrls = { groq: `${platform.url}/groq`, ollama: `${platform.url}/ollama` };
    server = await start({ LOCAL_AI_URL: undefined, platformUrls });
    address = await server.getUrl();
    cleanups.push(() => server.close());
  });

  it("VIE saves none, and offers only online platforms", async () => {
    const { items, platforms } = await listHere();
    expect(items).toEqual([]);
    expect(platforms.map(({ id }) => id)).toEqual(["groq", "gemini", "openai", "other"]);
    expect(await owner.client.modelDeployment.count()).toBe(0);
    expect(await ask(localAiResponseSchema, "GET", "/local-ai")).toEqual({
      used: false,
      available: false,
      unavailable_reason: null,
    });
    for (const body of [{ platform: "local" }, { platform: "ollama", model: "qwen3-vl" }]) {
      expect(await refuse(addHere(body))).toMatchObject(
        wrongField("platform", "VIE does not know this platform."),
      );
    }
  });

  it("the first AI is active at once, and can get a new key", async () => {
    const first = await addHere();
    expect(first.is_active).toBe(true);
    const second = await addHere({ model: "other/model" });
    expect(second.is_active).toBe(false);

    const path = `/ai-models/${first.id}`;
    expect(await refuse(ask(z.undefined(), "DELETE", path))).toMatchObject({ status: 409 });
    expect(await ask(aiModelSchema, "PATCH", path, { key: KEY })).toEqual(first);
    expect((await listHere()).items).toEqual([first, second]);
  });

  it("only one is active when two people add the first one at the same moment", async () => {
    const added = await Promise.all([addHere(), addHere()]);
    expect(added.filter(({ is_active }) => is_active)).toHaveLength(1);
  });

  it("the local AIs from before are gone, also the active one", async () => {
    const before = await start();
    cleanups.push(() => before.close());
    const saved = await call(
      aiModelsResponseSchema,
      "GET",
      "/ai-models",
      undefined,
      await before.getUrl(),
    );
    const old = saved.items.find(({ is_active }) => is_active);
    expect(old?.platform_name).toBe("Local AI – Careful");

    expect((await listHere()).items).toEqual([]);
    for (const useOld of [
      () => ask(aiModelSchema, "PUT", "/ai-models/active", { id: old?.id }),
      () => ask(aiModelSchema, "PATCH", `/ai-models/${old?.id}`, { model: MODEL }),
      () => ask(z.undefined(), "DELETE", `/ai-models/${old?.id}`),
    ]) {
      expect(await refuse(useOld())).toMatchObject({ status: 404 });
    }
    const groq = await addHere();
    expect(groq.is_active).toBe(true);
    expect((await listHere()).items).toEqual([groq]);
    const queues = await server.get(Deployments, { strict: false }).listQueues();
    expect(queues.map(({ queue }) => queue)).toEqual([groq.id]);
  });

  it("is the only case where a new AI becomes active", async () => {
    const normal = await start({ platformUrls: { groq: `${platform.url}/groq` } });
    cleanups.push(() => normal.close());
    // Nobody has asked for the list yet, so the local AIs are not saved.
    expect((await addHere({}, await normal.getUrl())).is_active).toBe(false);
  });
});

it("the settings need no key and no local AI", () => {
  const { AI_DATABASE_URL, REDIS_URL, IMAGE_URL, LOCAL_AI_URL, INTERNAL_AUTH_SECRET } =
    createOptions();
  const required = {
    AI_DATABASE_URL,
    REDIS_URL,
    IMAGE_URL,
    LOCAL_AI_URL,
    INTERNAL_AUTH_SECRET,
    AI_KEYS_SECRET: "a-secret-that-is-long-enough-to-use",
  };
  expect(aiSettingsSchema.parse(required)).toMatchObject({
    OLLAMA_URL: "http://127.0.0.1:11434",
  });
  const withoutLocalAi = loadSettings(aiSettingsSchema, { ...required, LOCAL_AI_URL: "" });
  expect(withoutLocalAi.LOCAL_AI_URL).toBeUndefined();
});
