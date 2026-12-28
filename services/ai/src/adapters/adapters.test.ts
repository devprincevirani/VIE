import { readFileSync } from "node:fs";
import type { ExtractDefinition, FoundObject, ModelErrorType } from "@vie/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { type FakeReply, type FakeServer, kitchenTask, startFakeServer } from "../test-support.js";
import { GeminiAdapter, ModelError, OpenAiCompatibleAdapter } from "./index.js";
import type {
  ModelRequest,
  ModelResult,
  ModelState,
  VisionModelAdapter,
} from "./vision-model-adapter.js";

const readExample = (name: string): object =>
  JSON.parse(readFileSync(new URL(`examples/${name}`, import.meta.url), "utf8")) as object;
/** A real answer of LFM3-VL-2B in llama.cpp. */
const localKitchen = readExample("local-kitchen.json");
const geminiKitchen = readExample("gemini-kitchen.json");

const image = { bytes: Buffer.from("photo"), contentType: "image/jpeg", width: 1024, height: 683 };
const photo = image.bytes.toString("base64");

let server: FakeServer;
let local: OpenAiCompatibleAdapter;
let online: OpenAiCompatibleAdapter;
let gemini: GeminiAdapter;

const createLocal = (url = server.url) =>
  new OpenAiCompatibleAdapter({
    url: `${url}/v1`,
    model: "LFM3-VL-2B",
    server: "llama.cpp",
    extraFields: { chat_template_kwargs: { enable_thinking: false } },
  });

beforeAll(async () => {
  server = await startFakeServer(() => ({}));
  local = createLocal();
  online = new OpenAiCompatibleAdapter({
    url: `${server.url}/openai/v1`,
    model: "qwen",
    key: "secret-key",
    needsKey: true,
    maxTokens: 4_000,
    extraFields: { reasoning_effort: "none" },
  });
  gemini = new GeminiAdapter({ apiKey: "secret-key", model: "gemini-test", url: server.url });
});
afterAll(() => server.close());
beforeEach(() => {
  server.requests.length = 0;
});

function run(
  adapter: VisionModelAdapter,
  reply: FakeReply,
  signal: ModelRequest["signal"] = AbortSignal.timeout(5_000),
): Promise<ModelResult> {
  server.reply = () => reply;
  return adapter.run({ task: kitchenTask, image, signal });
}

async function fail(...args: Parameters<typeof run>): Promise<ModelError> {
  const error: unknown = await run(...args).catch((reason: unknown) => reason);
  if (!(error instanceof ModelError)) throw new Error("Expected a ModelError", { cause: error });
  // The provider's text can contain the key or the photo.
  expect(error.cause).toBeUndefined();
  expect(error.message).toBe(`The model call failed: ${error.type}`);
  return error;
}

function objectsOf({ output }: ModelResult): FoundObject[] {
  if (output.type !== "detect") throw new Error("Expected objects");
  return output.objects;
}

const lastBody = (): unknown => JSON.parse(server.requests.at(-1)?.body ?? "");

const localAnswer = (content: string | null, finish_reason = "stop"): FakeReply => ({
  body: { model: "LFM3-VL-2B", choices: [{ finish_reason, message: { content } }] },
});
/** The list of llama.cpp, which has two models. */
const listed = (value: string, failed?: boolean): FakeReply => ({
  body: {
    data: [
      { id: "another", status: { value: "loaded" } },
      { id: "LFM3-VL-2B", status: { value, failed } },
    ],
  },
});
const notRunning: ModelState = { problem: "not_running", loading: "not_needed" };
const geminiAnswer = (text: string, finishReason = "STOP"): FakeReply => ({
  body: { candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason }] },
});

describe("the local model", () => {
  it("gets the photo before the text, and must follow a JSON Schema", async () => {
    await run(local, { body: localKitchen });
    expect(server.requests[0]).toMatchObject({ method: "POST", path: "/v1/chat/completions" });
    const body = z
      .looseObject({
        messages: z.tuple([
          z.object({ content: z.tuple([z.unknown(), z.object({ text: z.string() })]) }),
        ]),
      })
      .parse(lastBody());
    expect(body).toMatchObject({
      model: "LFM3-VL-2B",
      chat_template_kwargs: { enable_thinking: false },
      response_format: {
        type: "json_schema",
        json_schema: {
          schema: {
            items: {
              properties: {
                label: { enum: ["window", "kitchen_cabinet", "sink"] },
                condition: { enum: ["good", "worn", "damaged"] },
              },
            },
          },
        },
      },
    });
    const [photoPart, { text }] = body.messages[0].content;
    expect(photoPart).toEqual({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${photo}` },
    });
    expect(text).toContain("window, kitchen_cabinet, sink");
  });

  it("gives objects, tokens and the unchanged answer", async () => {
    const result = await run(local, { body: localKitchen });
    expect(result).toMatchObject({ inputTokens: 909, outputTokens: 154, revision: "LFM3-VL-2B" });
    expect(result.rawOutput).toEqual(localKitchen);
    expect(objectsOf(result)).toEqual([
      expect.objectContaining({
        label: "window",
        box: { x: 0, y: 0, width: 0.817, height: 0.279 },
      }),
      expect.objectContaining({
        label: "sink",
        box: { x: 0.064, y: 0.321, width: 0.846, height: 0.398 },
      }),
    ]);
  });

  it("keeps the complete objects of an answer that was cut off", async () => {
    const text = '[{"label": "sink", "bbox_2d": [0, 0, 500, 500]}, {"label": "wind';
    const result = await run(local, localAnswer(text, "length"));
    expect(objectsOf(result)).toHaveLength(1);
  });

  it("reports an answer without JSON, and keeps it", async () => {
    const error = await fail(local, localAnswer("I see a kitchen."));
    expect(error.type).toBe("invalid_output");
    expect(JSON.stringify(error.answer?.rawOutput)).toContain("I see a kitchen.");
    expect((await fail(local, { body: { surprise: true } })).type).toBe("invalid_output");
  });

  it("reports blocked content", async () => {
    expect((await fail(local, localAnswer(null, "content_filter"))).type).toBe("content_blocked");
  });

  it.each<[string, FakeReply, ModelState]>([
    ["is in memory", listed("loaded"), { problem: null, loading: "not_needed" }],
    ["is not in memory", listed("unloaded"), { problem: null, loading: "needed" }],
    ["loads now", listed("loading"), { problem: null, loading: "needed" }],
    ["could not load", listed("unloaded", true), { problem: null, loading: "failed" }],
    ["is unknown to the server", { body: { data: [] } }, notRunning],
    ["has another server", { body: "ok" }, notRunning],
    ["has a server that starts", { status: 503 }, { problem: "starting", loading: "not_needed" }],
    ["has a server that hangs", "hang", notRunning],
  ])("says that it %s", async (_name, reply, state) => {
    server.reply = () => reply;
    expect(await createLocal().findState()).toEqual(state);
    expect(server.requests[0]?.path).toBe("/v1/models");
  });

  it("says that its server does not run", async () => {
    expect(await createLocal("http://127.0.0.1:1").findState()).toEqual(notRunning);
  });

  it("asks for its state once, however many pages are open", async () => {
    server.reply = () => ({});
    const adapter = createLocal();
    await Promise.all([adapter.findState(), adapter.findState()]);
    await adapter.findState();
    expect(server.requests).toHaveLength(1);
  });
});

describe("a platform with the OpenAI format", () => {
  const answer = localAnswer(
    '{"objects": [{"label": "sink", "bbox_2d": [100, 200, 300, 400], "condition": "worn"}]}',
  );

  it("gets the key, the descriptions and a strict schema with an object around it", async () => {
    const result = await run(online, answer);
    expect(objectsOf(result)).toEqual([
      {
        label: "sink",
        box: { x: 0.1, y: 0.2, width: 0.2, height: 0.2 },
        attributes: { condition: "worn" },
        confidence: null,
      },
    ]);
    const [request] = server.requests;
    expect(request?.path).toBe("/openai/v1/chat/completions");
    expect(request?.headers.authorization).toBe("Bearer secret-key");
    expect(request?.body).toContain("A basin for washing.");
    expect(request?.body).not.toContain("secret-key");
    expect(lastBody()).toMatchObject({
      model: "qwen",
      max_completion_tokens: 4_000,
      reasoning_effort: "none",
      response_format: { json_schema: { strict: true, schema: { type: "object" } } },
    });
    // OpenAI and Groq refuse fields that only llama.cpp knows.
    for (const field of ["max_tokens", "top_k", "repeat_penalty", "chat_template_kwargs"]) {
      expect(lastBody()).not.toHaveProperty(field);
    }
  });

  it("gets a simple request when it refuses the full one", async () => {
    server.reply = ({ body }) => (body.includes("response_format") ? { status: 400 } : answer);
    const result = await online.run({
      task: kitchenTask,
      image,
      signal: AbortSignal.timeout(5_000),
    });
    expect(objectsOf(result)).toHaveLength(1);
    expect(server.requests).toHaveLength(2);
    expect(Object.keys(lastBody() as object)).toEqual([
      "model",
      "messages",
      "max_completion_tokens",
    ]);
  });

  it("says that the model cannot do it when it refuses both", async () => {
    expect((await fail(online, { status: 400 })).type).toBe("unsupported_task");
    expect(server.requests).toHaveLength(2);
  });

  it("is never asked without a key", async () => {
    const withoutKey = new OpenAiCompatibleAdapter({
      url: server.url,
      model: "any",
      needsKey: true,
    });
    expect(await withoutKey.findState()).toMatchObject({ problem: "no_key" });
    expect((await fail(withoutKey, answer)).type).toBe("invalid_credentials");
    expect(await online.findState()).toMatchObject({ problem: null });
    expect(server.requests).toHaveLength(0);
  });
});

describe("Gemini", () => {
  it("gets the photo, the labels and a JSON Schema, with the key in a header", async () => {
    await run(gemini, { body: geminiKitchen });
    const [request] = server.requests;
    expect(request?.path).toBe("/v1/models/gemini-test:generateContent");
    expect(request?.headers["x-goog-api-key"]).toBe("secret-key");
    expect(lastBody()).toMatchObject({
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: "image/jpeg", data: photo } },
            { text: expect.stringContaining("- sink: A basin for washing.") as string },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: {
          items: { properties: { label: { enum: ["window", "kitchen_cabinet", "sink"] } } },
        },
        thinkingConfig: { thinkingLevel: "MINIMAL" },
      },
    });
  });

  it("gives objects, all paid tokens and the unchanged answer", async () => {
    const result = await run(gemini, { body: geminiKitchen });
    expect(result).toMatchObject({
      inputTokens: 1_290,
      outputTokens: 100,
      revision: "gemini-3.5-flash-lite",
    });
    expect(result.rawOutput).toEqual(geminiKitchen);
    expect(objectsOf(result)).toEqual([
      {
        label: "window",
        box: { x: 0.12, y: 0.01, width: 0.27, height: 0.47 },
        attributes: { condition: "good" },
        confidence: null,
      },
      {
        label: "kitchen_cabinet",
        box: { x: 0, y: 0.5, width: 1, height: 0.49 },
        attributes: { condition: "worn" },
        confidence: null,
      },
    ]);
  });

  it("keeps the complete objects of an answer that was cut off", async () => {
    const text = '[{"label": "sink", "box_2d": [0, 0, 500, 500]}, {"label": "wind';
    const result = await run(gemini, geminiAnswer(text, "MAX_TOKENS"));
    expect(objectsOf(result)).toHaveLength(1);
  });

  it.each([
    ["the photo", { body: { promptFeedback: { blockReason: "PROHIBITED_CONTENT" } } }],
    ["the answer", geminiAnswer("", "SAFETY")],
  ])("reports that %s was blocked", async (_name, reply) => {
    expect((await fail(gemini, reply)).type).toBe("content_blocked");
  });

  const googleError = (status: number, ...details: object[]): FakeReply => ({
    status,
    body: { error: { code: status, message: "secret-key", status: "ERROR", details } },
  });
  const wait = { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "34.5s" };
  const quota = (quotaId: string) => ({
    "@type": "type.googleapis.com/google.rpc.QuotaFailure",
    violations: [{ quotaId }],
  });

  it("reports how long to wait, and that a daily limit takes longer", async () => {
    const minute = googleError(429, quota("GenerateRequestsPerMinutePerProject"), wait);
    expect(await fail(gemini, minute)).toMatchObject({
      type: "rate_limited",
      retryAfterMs: 34_500,
    });
    const { retryAfterMs } = await fail(
      gemini,
      googleError(429, quota("GenerateRequestsPerDayPerProject"), wait),
    );
    expect(retryAfterMs).toBeGreaterThan(3_600_000);
  });

  it("reports a wrong or missing key", async () => {
    const wrong = googleError(400, { reason: "API_KEY_INVALID" });
    expect((await fail(gemini, wrong)).type).toBe("invalid_credentials");

    server.requests.length = 0;
    const withoutKey = new GeminiAdapter({ apiKey: null, model: "any", url: server.url });
    expect((await fail(withoutKey, {})).type).toBe("invalid_credentials");
    expect(await withoutKey.findState()).toMatchObject({ problem: "no_key" });
    expect(await gemini.findState()).toMatchObject({ problem: null });
    // Knowing whether Gemini can be used never costs a call.
    expect(server.requests).toHaveLength(0);
  });
});

describe.each([
  ["the local model", () => local],
  ["Gemini", () => gemini],
])("an error from %s", (_name, adapter) => {
  it.each<[number, ModelErrorType]>([
    [400, "unsupported_task"],
    [401, "invalid_credentials"],
    [403, "invalid_credentials"],
    [404, "unsupported_task"],
    [429, "rate_limited"],
    [500, "provider_unavailable"],
    [503, "provider_unavailable"],
    [504, "timeout"],
  ])("with status %i is %s, and is not repeated here", async (status, type) => {
    expect((await fail(adapter(), { status, body: "not the usual format" })).type).toBe(type);
    expect(server.requests).toHaveLength(1);
  });

  it.each(["hang", "stop halfway"] as const)("is a timeout after a %s", async (reply) => {
    expect((await fail(adapter(), reply, AbortSignal.timeout(100))).type).toBe("timeout");
  });
});

describe("the list of models", () => {
  const list = (adapter: VisionModelAdapter, reply: FakeReply): Promise<string[]> => {
    server.reply = () => reply;
    return adapter.listModels(AbortSignal.timeout(2_000));
  };

  it("comes from the platform, with the key", async () => {
    const models = { body: { object: "list", data: [{ id: "qwen", active: true }, { id: "b" }] } };
    expect(await list(online, models)).toEqual(["qwen", "b"]);
    expect(server.requests[0]).toMatchObject({
      method: "GET",
      path: "/openai/v1/models",
      headers: { authorization: "Bearer secret-key" },
    });
  });

  it("of Gemini has only models that answer questions", async () => {
    const models = [
      { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
      { name: "models/embedding", supportedGenerationMethods: ["embedContent"] },
    ];
    expect(await list(gemini, { body: { models } })).toEqual(["gemini-3.5-flash-lite"]);
  });

  it.each<[string, FakeReply, ModelErrorType]>([
    ["a wrong key", { status: 401 }, "invalid_credentials"],
    ["a redirect", { status: 302, headers: { location: "/other" } }, "provider_unavailable"],
    ["another kind of answer", { body: "Welcome" }, "invalid_output"],
    ["no answer", "hang", "timeout"],
  ])("reports %s", async (_name, reply, type) => {
    await expect(list(online, reply)).rejects.toMatchObject({ type });
    expect(server.requests).toHaveLength(1);
  });
});

describe("a person's own template", () => {
  const text = { kind: "text", hint: "" } as const;
  const template: ExtractDefinition = {
    type: "extract",
    instructions: "Tell me what is broken on this car.",
    answer: {
      kind: "group",
      hint: "",
      fields: [
        { name: "Vehicle type", shape: { kind: "choice", hint: "", choices: ["car", "van"] } },
        { name: "color", shape: text },
        {
          name: "damages",
          shape: {
            kind: "list",
            hint: "",
            item: {
              kind: "group",
              hint: "",
              fields: [
                { name: "part", shape: { kind: "text", hint: "Such as a door" } },
                { name: "box", shape: { kind: "box", hint: "" } },
              ],
            },
          },
        },
      ],
    },
  };
  const answerWith = (box: number[]) =>
    JSON.stringify({ "Vehicle type": "van", color: null, damages: [{ part: "door", box }] });
  const output = {
    type: "extract",
    data: {
      "Vehicle type": "van",
      color: null,
      damages: [{ part: "door", box: { x: 0.1, y: 0.2, width: 0.2, height: 0.4 } }],
    },
  };
  const runTemplate = (
    adapter: VisionModelAdapter,
    reply: FakeReply,
    task: ExtractDefinition = template,
  ): Promise<ModelResult> => {
    server.reply = () => reply;
    return adapter.run({ task, image, signal: AbortSignal.timeout(5_000) });
  };
  const messageWith = (...words: string[]): object => ({
    content: [
      { type: "image_url" },
      { type: "text", text: expect.stringMatching(words.join("[^]*")) as string },
    ],
  });
  const names = ["Vehicle type", "color", "damages"];

  it("goes to the local model in few words, with a schema that stops it in time", async () => {
    const reply = localAnswer(answerWith([100, 200, 300, 600]));
    expect((await runTemplate(local, reply)).output).toEqual(output);
    expect(lastBody()).toMatchObject({
      messages: [messageWith("^Tell me what is broken", "part: Such as a door", "xmin, ymin")],
      response_format: {
        json_schema: {
          name: "answer",
          schema: { required: names, properties: { damages: { type: "array", maxItems: 30 } } },
        },
      },
    });
  });

  it("goes to an online platform with a strict schema", async () => {
    const reply = localAnswer(answerWith([100, 200, 300, 600]));
    expect((await runTemplate(online, reply)).output).toEqual(output);
    expect(lastBody()).toMatchObject({
      messages: [messageWith("^Tell me what is broken", '"part": text. Such as', "xmin, ymin")],
      response_format: {
        json_schema: {
          name: "answer",
          strict: true,
          schema: {
            type: "object",
            required: names,
            additionalProperties: false,
            properties: { color: { type: ["string", "null"] } },
          },
        },
      },
    });
  });

  it("goes to Gemini, which gives y first", async () => {
    const reply = geminiAnswer(answerWith([200, 100, 600, 300]));
    expect((await runTemplate(gemini, reply)).output).toEqual(output);
    expect(lastBody()).toMatchObject({
      contents: [
        {
          parts: [
            { inlineData: { data: photo } },
            { text: expect.stringMatching(/^Tell me what is broken[^]*ymin, xmin/) as string },
          ],
        },
      ],
      generationConfig: { responseJsonSchema: { type: "object", required: names } },
    });
  });

  it("can ask for a list, which comes back without the object around it", async () => {
    const task: ExtractDefinition = { ...template, answer: { kind: "list", hint: "", item: text } };
    for (const [adapter, reply] of [
      [local, localAnswer('{"items": ["door", "wheel"]}')],
      [online, localAnswer('{"items": ["door", "wheel"]}')],
      [gemini, geminiAnswer('{"items": ["door", "wheel"]}')],
    ] as const) {
      const result = await runTemplate(adapter, reply, task);
      expect(result.output).toEqual({ type: "extract", data: ["door", "wheel"] });
    }
  });

  it("reports an answer that has nothing of it", async () => {
    for (const [adapter, reply] of [
      [local, localAnswer("I see a car.")],
      [online, localAnswer('{"weather": "sunny"}')],
      [gemini, geminiAnswer("I see a car.")],
    ] as const) {
      await expect(runTemplate(adapter, reply)).rejects.toMatchObject({ type: "invalid_output" });
    }
  });
});

it("reads the wait that an OpenAI-compatible server asks for", async () => {
  const waitFor = async (value: string) =>
    (await fail(local, { status: 429, headers: { "retry-after": value } })).retryAfterMs;
  expect(await waitFor("7")).toBe(7_000);
  expect(await waitFor("soon")).toBeNull();
  const date = await waitFor(new Date(Date.now() + 60_000).toUTCString());
  expect(date).toBeGreaterThan(50_000);
  expect(date).toBeLessThanOrEqual(60_000);
});

it("reports a server that is not there", async () => {
  const url = "http://127.0.0.1:1";
  const missing = [
    new OpenAiCompatibleAdapter({ url, model: "any" }),
    new GeminiAdapter({ apiKey: "secret-key", model: "any", url }),
  ];
  for (const adapter of missing)
    expect((await fail(adapter, {})).type).toBe("provider_unavailable");
});
