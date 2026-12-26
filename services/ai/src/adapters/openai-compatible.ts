import { once } from "node:events";
import http from "node:http";
import https from "node:https";
import { text as readText } from "node:stream/consumers";
import { z } from "zod";
import { createLocalPrompt, createLocalSchema } from "./openai-compatible.prompt.js";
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

/** For servers with the OpenAI format, such as llama.cpp and Ollama. */
export class OpenAiCompatibleAdapter implements VisionModelAdapter {
  #health?: { problem: Promise<UnavailableReason | null>; checkedAt: number };

  constructor(private readonly options: { url: string; model: string }) {}

  async run({ task, image, signal }: ModelRequest): Promise<ModelResult> {
    const photo = `data:${image.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`;
    const rawOutput = await this.#send(
      {
        model: this.options.model,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: photo } },
              { type: "text", text: createLocalPrompt(task) },
            ],
          },
        ],
        temperature: 0.1,
        top_k: 50,
        repeat_penalty: 1.1,
        // On a normal computer this already takes more than 3 minutes.
        max_tokens: 1_500,
        chat_template_kwargs: { enable_thinking: false },
        response_format: {
          type: "json_schema",
          json_schema: { name: "objects", strict: true, schema: createLocalSchema(task) },
        },
      },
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

  async #send(body: unknown, signal: AbortSignal): Promise<unknown> {
    let answer: HttpAnswer;
    try {
      answer = await post(new URL("/v1/chat/completions", this.options.url), body, signal);
      if (answer.status === 200) return JSON.parse(answer.text);
    } catch {
      throw new ModelError(signal.aborted ? "timeout" : "provider_unavailable");
    }
    throw new ModelError(errorTypeOfStatus(answer.status), {
      retryAfterMs: readRetryAfter(answer.retryAfter),
    });
  }

  /** Remembered for a moment, because every open page asks. */
  findProblem(): Promise<UnavailableReason | null> {
    const now = performance.now();
    if (!this.#health || now - this.#health.checkedAt > HEALTH_REMEMBERED_MS) {
      this.#health = { problem: this.#checkHealth(), checkedAt: now };
    }
    return this.#health.problem;
  }

  async #checkHealth(): Promise<UnavailableReason | null> {
    try {
      const response = await fetch(new URL("/health", this.options.url), {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      await response.body?.cancel();
      // llama.cpp answers 503 while it loads the model. Ollama has no /health, so 404 also means
      // that the server runs.
      return response.status === 503 ? "starting" : null;
    } catch {
      return "not_running";
    }
  }
}

interface HttpAnswer {
  status: number;
  retryAfter: string | undefined;
  text: string;
}

/** Not fetch, because fetch gives up after 5 minutes without an answer. A slow model needs longer. */
async function post(url: URL, body: unknown, signal: AbortSignal): Promise<HttpAnswer> {
  const { request } = url.protocol === "https:" ? https : http;
  const sent = request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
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
