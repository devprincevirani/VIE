import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import { text as readText } from "node:stream/consumers";
import { z } from "zod";
import {
  createLocalPrompt,
  createLocalSchema,
  createPrompt,
  createSchema,
} from "./openai-compatible.prompt.js";
import { readObjects } from "./read-objects.js";
import {
  errorTypeOfStatus,
  type ModelAnswer,
  ModelError,
  type ModelRequest,
  type ModelResult,
  type UnavailableReason,
  type VisionModelAdapter,
} from "./vision-model-adapter.js";

const HEALTH_TIMEOUT_MS = 1_000;
const HEALTH_REMEMBERED_MS = 2_000;

const answerSchema = z.object({
  model: z.string().nullish(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
});

const modelsSchema = z.object({ data: z.array(z.object({ id: z.string() })) });

export interface OpenAiCompatibleOptions {
  /** What comes before "/chat/completions". */
  url: string;
  model: string;
  key?: string | null;
  needsKey?: boolean;
  /** "llama.cpp" is the small model that comes with VIE. It needs its own instructions. */
  server?: "llama.cpp" | "other";
  /** The longest answer. Some platforms count all of it toward a limit. */
  maxTokens?: number | undefined;
  /** Fields that only this platform needs. */
  extraFields?: Record<string, unknown> | undefined;
}

/** For servers with the OpenAI format, such as llama.cpp, Ollama, Groq and OpenAI itself. */
export class OpenAiCompatibleAdapter implements VisionModelAdapter {
  #health?: { problem: Promise<UnavailableReason | null>; checkedAt: number };

  constructor(private readonly options: OpenAiCompatibleOptions) {}

  async run({ task, image, signal }: ModelRequest): Promise<ModelResult> {
    const { model, key, needsKey, server, maxTokens = 8_000, extraFields } = this.options;
    if (needsKey && !key) throw new ModelError("invalid_credentials");
    const isSmall = server === "llama.cpp";
    const photo = `data:${image.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`;
    const request = {
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: photo } },
            { type: "text", text: isSmall ? createLocalPrompt(task) : createPrompt(task) },
          ],
        },
      ],
      // The name that every platform understands today. llama.cpp knows only the old one.
      ...(isSmall ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }),
    };
    const schema = isSmall ? createLocalSchema(task) : createSchema(task);
    const rawOutput = await this.#send(
      {
        ...request,
        ...extraFields,
        response_format: {
          type: "json_schema",
          json_schema: { name: "objects", strict: true, schema },
        },
      },
      // Not every model or platform knows these fields. The instructions also ask for this format.
      isSmall ? null : request,
      signal,
    );

    const { data } = answerSchema.safeParse(rawOutput);
    const answer: ModelAnswer = {
      rawOutput,
      revision: data?.model ?? null,
      inputTokens: data?.usage?.prompt_tokens ?? null,
      outputTokens: data?.usage?.completion_tokens ?? null,
    };
    const choice = data?.choices[0];
    if (choice?.finish_reason === "content_filter") {
      throw new ModelError("content_blocked", { answer });
    }
    const objects = readObjects(choice?.message.content ?? "", task, "x-first");
    if (!objects) throw new ModelError("invalid_output", { answer });
    return { ...answer, output: { type: "detect", objects } };
  }

  /** Sends the simple request, if there is one, when the platform refuses the full one. */
  async #send(full: object, simple: object | null, signal: AbortSignal): Promise<unknown> {
    const { url, key } = this.options;
    const address = new URL(`${url}/chat/completions`);
    let answer: HttpAnswer;
    try {
      answer = await post(address, full, key, signal);
      if (simple && [400, 422].includes(answer.status)) {
        answer = await post(address, simple, key, signal);
      }
      if (answer.status === 200) return JSON.parse(answer.text);
    } catch {
      throw new ModelError(signal.aborted ? "timeout" : "provider_unavailable");
    }
    throw new ModelError(errorTypeOfStatus(answer.status), {
      retryAfterMs: readRetryAfter(answer.retryAfter),
    });
  }

  async listModels(signal: AbortSignal): Promise<string[]> {
    let response: Response;
    let text: string;
    try {
      // The key must never follow a redirect to another address.
      response = await this.#get("/models", { redirect: "error", signal });
      text = await response.text();
    } catch {
      throw new ModelError(signal.aborted ? "timeout" : "provider_unavailable");
    }
    if (!response.ok) throw new ModelError(errorTypeOfStatus(response.status));
    const { data } = modelsSchema.safeParse(parseJson(text));
    if (!data) throw new ModelError("invalid_output");
    return data.data.map(({ id }) => id);
  }

  /** Remembered for a moment, because every open page asks. */
  findProblem(): Promise<UnavailableReason | null> {
    const { key, needsKey } = this.options;
    // Without asking the platform, because each question can count toward a limit.
    if (needsKey) return Promise.resolve(key ? null : "no_key");
    const now = performance.now();
    if (!this.#health || now - this.#health.checkedAt > HEALTH_REMEMBERED_MS) {
      this.#health = { problem: this.#checkHealth(), checkedAt: now };
    }
    return this.#health.problem;
  }

  async #checkHealth(): Promise<UnavailableReason | null> {
    try {
      const response = await this.#get(
        this.options.server === "llama.cpp" ? "/../health" : "/models",
        { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) },
      );
      await response.body?.cancel();
      // llama.cpp answers 503 while it loads the model.
      return response.status === 503 ? "starting" : null;
    } catch {
      return "not_running";
    }
  }

  #get(path: string, init: RequestInit): Promise<Response> {
    const { url, key } = this.options;
    return fetch(new URL(url + path), { ...init, headers: withKey(key) });
  }
}

const withKey = (key: string | null | undefined): Record<string, string> =>
  key ? { authorization: `Bearer ${key}` } : {};

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

interface HttpAnswer {
  status: number;
  retryAfter: string | undefined;
  text: string;
}

/** Not fetch, because fetch gives up after 5 minutes without an answer. A slow model needs longer. */
async function post(
  url: URL,
  body: unknown,
  key: string | null | undefined,
  signal: AbortSignal,
): Promise<HttpAnswer> {
  const { request } = url.protocol === "https:" ? https : http;
  const sent = request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...withKey(key) },
    signal,
  });
  // Reading the answer reports the same error. Without this, it would also stop the process.
  sent.on("error", () => undefined);
  sent.end(JSON.stringify(body));
  const [response] = (await once(sent, "response")) as [http.IncomingMessage];
  return {
    status: response.statusCode ?? 0,
    retryAfter: response.headers["retry-after"],
    text: await readText(response),
  };
}

/** The header has seconds or a date. */
function readRetryAfter(header: string | undefined): number | null {
  if (!header) return null;
  const ms = /^\d+$/.test(header) ? Number(header) * 1_000 : Date.parse(header) - Date.now();
  return Number.isNaN(ms) ? null : Math.max(ms, 0);
}
