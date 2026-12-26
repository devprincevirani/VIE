import { readFileSync } from "node:fs";
import type { ModelErrorType } from "@vie/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { type FakeReply, type FakeServer, kitchenTask, startFakeServer } from "../test-support.js";
import { GeminiAdapter, ModelError, OpenAiCompatibleAdapter } from "./index.js";
import type { ModelRequest, ModelResult, VisionModelAdapter } from "./vision-model-adapter.js";

const readExample = (name: string): object =>
  JSON.parse(readFileSync(new URL(`examples/${name}`, import.meta.url), "utf8")) as object;
/** A real answer of LFM3-VL-2B in llama.cpp. */
const localKitchen = readExample("local-kitchen.json");
const geminiKitchen = readExample("gemini-kitchen.json");

const image = { bytes: Buffer.from("photo"), contentType: "image/jpeg", width: 1024, height: 683 };
const photo = image.bytes.toString("base64");

let server: FakeServer;
let local: OpenAiCompatibleAdapter;
let gemini: GeminiAdapter;

beforeAll(async () => {
  server = await startFakeServer(() => ({}));
  local = new OpenAiCompatibleAdapter({ url: server.url, model: "LFM3-VL-2B" });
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

const lastBody = (): unknown => JSON.parse(server.requests.at(-1)?.body ?? "");

const localAnswer = (content: string | null, finish_reason = "stop"): FakeReply => ({
  body: { model: "LFM3-VL-2B", choices: [{ finish_reason, message: { content } }] },
});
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
    expect(result.output.objects).toEqual([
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
    const { output } = await run(local, localAnswer(text, "length"));
    expect(output.objects).toHaveLength(1);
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

  it("says when it can be used", async () => {
    const problemWith = (reply: FakeReply, url = server.url) => {
      server.reply = () => reply;
      return new OpenAiCompatibleAdapter({ url, model: "any" }).findProblem();
    };
    expect(await problemWith({ body: { status: "ok" } })).toBeNull();
    expect(await problemWith({ status: 503 })).toBe("starting");
    expect(await problemWith("hang")).toBe("not_running");
    expect(await problemWith({}, "http://127.0.0.1:1")).toBe("not_running");
  });

  it("asks for its health once, however many pages are open", async () => {
    server.reply = () => ({});
    const adapter = new OpenAiCompatibleAdapter({ url: server.url, model: "any" });
    await Promise.all([adapter.findProblem(), adapter.findProblem()]);
    await adapter.findProblem();
    expect(server.requests).toHaveLength(1);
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
    expect(result.output.objects).toEqual([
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
    const { output } = await run(gemini, geminiAnswer(text, "MAX_TOKENS"));
    expect(output.objects).toHaveLength(1);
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
    const withoutKey = new GeminiAdapter({ apiKey: undefined, model: "any", url: server.url });
    expect((await fail(withoutKey, {})).type).toBe("invalid_credentials");
    expect(await withoutKey.findProblem()).toBe("no_key");
    expect(await gemini.findProblem()).toBeNull();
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
