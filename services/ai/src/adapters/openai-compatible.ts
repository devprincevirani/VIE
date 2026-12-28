import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import { text as readText } from "node:stream/consumers";
import { z } from "zod";
import { prepareTask } from "./prepare-task.js";
import {
  errorTypeOfStatus,
  type ModelAnswer,
  ModelError,
  type ModelRequest,
  type ModelResult,
  type ModelState,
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
/** Only a server with several models says which one is in memory. */
const localModelsSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      status: z.object({ value: z.string(), failed: z.boolean().optional() }).optional(),
    }),
  ),
});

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
  #health?: { state: Promise<ModelState>; checkedAt: number };

  constructor(private readonly options: OpenAiCompatibleOptions) {}

  async run({ task, image, signal }: ModelRequest): Promise<ModelResult> {
    const { model, key, needsKey, server, maxTokens = 8_000, extraFields } = this.options;
    if (needsKey && !key) throw new ModelError("invalid_credentials");
    const isSmall = server === "llama.cpp";
    const { name, prompt, schema, read } = prepareTask(task, isSmall ? "small" : "large");
    const photo = `data:${image.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`;
    const request = {
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: photo } },
            { type: "text", text: prompt },
          ],
        },
      ],
      // The name that every platform understands today. llama.cpp knows only the old one.
      ...(isSmall ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }),
    };
    const rawOutput = await this.#send(
      {
        ...request,
        ...extraFields,
        response_format: {
          type: "json_schema",
          json_schema: { name, strict: true, schema },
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
    const output = read(choice?.message.content ?? "");
    if (!output) throw new ModelError("invalid_output", { answer });
    return { ...answer, output };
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
  findState(): Promise<ModelState> {
    const { key, needsKey } = this.options;
    // Without asking the platform, because each question can count toward a limit.
    if (needsKey) return Promise.resolve(stateOf(key ? null : "no_key"));
    const now = performance.now();
    if (!this.#health || now - this.#health.checkedAt > HEALTH_REMEMBERED_MS) {
      this.#health = { state: this.#checkHealth(), checkedAt: now };
    }
    return this.#health.state;
  }

  async #checkHealth(): Promise<ModelState> {
    try {
      const response = await this.#get("/models", {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      const text = await response.text();
      if (response.status === 503) return stateOf("starting");
      return this.options.server === "llama.cpp" ? this.#readLocalState(text) : stateOf(null);
    } catch {
      return stateOf("not_running");
    }
  }

  /** The server also answers when it has no model in memory, so only its list says more. */
  #readLocalState(text: string): ModelState {
    const { data } = localModelsSchema.safeParse(parseJson(text));
    const model = data?.data.find(({ id }) => id === this.options.model);
    if (!model) return stateOf("not_running");
    const { value, failed } = model.status ?? { value: "loaded" };
    if (failed) return stateOf(null, "failed");
    return stateOf(null, value === "loaded" ? "not_needed" : "needed");
  }

  #get(path: string, init: RequestInit): Promise<Response> {
    const { url, key } = this.options;
    return fetch(new URL(url + path), { ...init, headers: withKey(key) });
  }
}

const stateOf = (
  problem: UnavailableReason | null,
  loading: ModelState["loading"] = "not_needed",
): ModelState => ({ problem, loading });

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
