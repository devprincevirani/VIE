import {
  ApiError,
  FinishReason,
  type GenerateContentResponse,
  GoogleGenAI,
  ThinkingLevel,
} from "@google/genai";
import { z } from "zod";
import { createGeminiPrompt, createGeminiSchema } from "./gemini.prompt.js";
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

const DAY_MS = 24 * 3_600_000;

const BLOCKED = new Set<FinishReason | undefined>([
  FinishReason.SAFETY,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.RECITATION,
  FinishReason.IMAGE_SAFETY,
]);

/** The library puts Google's whole answer, as JSON text, in the message of its error. */
const errorSchema = z.object({
  error: z.object({
    details: z.array(
      z.object({
        reason: z.string().optional(),
        /** Such as "34s". */
        retryDelay: z.string().optional(),
        violations: z.array(z.object({ quotaId: z.string().optional() })).optional(),
      }),
    ),
  }),
});

export interface GeminiOptions {
  apiKey: string | null;
  model: string;
  /** Tests use their own server. */
  url?: string | undefined;
}

export class GeminiAdapter implements VisionModelAdapter {
  readonly #client: GoogleGenAI | null;
  readonly #model: string;

  constructor({ apiKey, model, url }: GeminiOptions) {
    this.#model = model;
    // Without a key of its own, the library would look for one in other settings. It never repeats a
    // call by itself, because retryOptions is left out.
    this.#client = apiKey
      ? new GoogleGenAI({ apiKey, vertexai: false, ...(url && { httpOptions: { baseUrl: url } }) })
      : null;
  }

  async run({ task, image, signal }: ModelRequest): Promise<ModelResult> {
    if (!this.#client) throw new ModelError("invalid_credentials");
    let response: GenerateContentResponse;
    try {
      response = await this.#client.models.generateContent({
        model: this.#model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: image.contentType,
                  data: Buffer.from(image.bytes).toString("base64"),
                },
              },
              { text: createGeminiPrompt(task) },
            ],
          },
        ],
        config: {
          abortSignal: signal,
          maxOutputTokens: 8_192,
          responseMimeType: "application/json",
          responseJsonSchema: createGeminiSchema(task),
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
    } catch (error) {
      if (signal.aborted) throw new ModelError("timeout");
      throw error instanceof ApiError
        ? toModelError(error)
        : new ModelError("provider_unavailable");
    }

    const { candidates, usageMetadata: usage, promptFeedback, modelVersion } = response;
    const answer: ModelAnswer = {
      // Everything except the headers, which are about the connection.
      rawOutput: Object.fromEntries(
        Object.entries(response).filter(([name]) => name !== "sdkHttpResponse"),
      ),
      revision: modelVersion ?? null,
      inputTokens: usage?.promptTokenCount ?? null,
      // Google also charges for thinking.
      outputTokens: usage
        ? (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)
        : null,
    };
    if (promptFeedback?.blockReason || BLOCKED.has(candidates?.[0]?.finishReason)) {
      throw new ModelError("content_blocked", { answer });
    }
    const objects = readObjects(response.text ?? "", task, "y-first");
    if (!objects) throw new ModelError("invalid_output", { answer });
    return { ...answer, output: { type: "detect", objects } };
  }

  async listModels(signal: AbortSignal): Promise<string[]> {
    if (!this.#client) throw new ModelError("invalid_credentials");
    try {
      const names: string[] = [];
      const pages = await this.#client.models.list({
        config: { pageSize: 1_000, abortSignal: signal },
      });
      for await (const { name, supportedActions } of pages) {
        if (name && supportedActions?.includes("generateContent")) {
          names.push(name.replace(/^models\//, ""));
        }
      }
      return names;
    } catch (error) {
      if (signal.aborted) throw new ModelError("timeout");
      throw error instanceof ApiError
        ? toModelError(error)
        : new ModelError("provider_unavailable");
    }
  }

  /** Does not ask Google, because each call counts toward the limit. */
  findProblem(): Promise<UnavailableReason | null> {
    return Promise.resolve(this.#client ? null : "no_key");
  }
}

function toModelError({ status, message }: ApiError): ModelError {
  const details = readDetails(message);
  if (details.some(({ reason }) => reason === "API_KEY_INVALID")) {
    // Google answers 400 to a wrong key, not 401.
    return new ModelError("invalid_credentials");
  }
  // Google names a short wait even when the limit for the whole day is reached.
  const isDailyLimit = details.some(({ violations }) =>
    violations?.some(({ quotaId }) => quotaId?.includes("PerDay")),
  );
  const seconds = Number.parseFloat(details.find((detail) => detail.retryDelay)?.retryDelay ?? "");
  return new ModelError(errorTypeOfStatus(status), {
    retryAfterMs: isDailyLimit ? DAY_MS : Number.isNaN(seconds) ? null : Math.ceil(seconds * 1_000),
  });
}

function readDetails(message: string): z.infer<typeof errorSchema>["error"]["details"] {
  try {
    return errorSchema.safeParse(JSON.parse(message)).data?.error.details ?? [];
  } catch {
    return [];
  }
}
