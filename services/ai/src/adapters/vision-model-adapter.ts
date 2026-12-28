import type { AiModel, ModelErrorType, TaskDefinition, TaskOutput } from "@vie/contracts";

export interface ModelImage {
  bytes: Uint8Array;
  contentType: string;
  width: number;
  height: number;
}

export interface ModelRequest {
  task: TaskDefinition;
  image: ModelImage;
  /** Aborted when the time is over or this process stops. */
  signal: AbortSignal;
}

/** What the provider sent back, whether or not it was usable. */
export interface ModelAnswer {
  /** Unchanged. */
  rawOutput: unknown;
  revision: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface ModelResult extends ModelAnswer {
  output: TaskOutput;
}

export type UnavailableReason = NonNullable<AiModel["unavailable_reason"]>;

export interface ModelState {
  /** Why the model cannot be used now, or null when it can. */
  problem: UnavailableReason | null;
  /**
   * Only one model of this computer fits in its memory, so another one must load first. "failed" is
   * for a model that could not load the last time. The next photo tries it again.
   */
  loading: "not_needed" | "needed" | "failed";
}

export interface VisionModelAdapter {
  /** Throws only ModelError. */
  run(request: ModelRequest): Promise<ModelResult>;
  /** Never costs money. */
  findState(): Promise<ModelState>;
  /** The names of all models on the platform. Shows that the key works, and never costs money. */
  listModels(signal: AbortSignal): Promise<string[]>;
}

/** Has no cause, because a provider's own error text can contain the key or the photo. */
export class ModelError extends Error {
  override readonly name = "ModelError";
  readonly retryAfterMs: number | null;
  /** Private, because the logger writes every public field of an error. */
  readonly #answer: ModelAnswer | null;

  constructor(
    readonly type: ModelErrorType,
    { retryAfterMs, answer }: { retryAfterMs?: number | null; answer?: ModelAnswer } = {},
  ) {
    super(`The model call failed: ${type}`);
    this.retryAfterMs = retryAfterMs ?? null;
    this.#answer = answer ?? null;
  }

  /** Set when the model answered, because that answer also costs money. */
  get answer(): ModelAnswer | null {
    return this.#answer;
  }
}

export function errorTypeOfStatus(status: number): ModelErrorType {
  if (status === 401 || status === 403) return "invalid_credentials";
  if (status === 408 || status === 504) return "timeout";
  // 402 means that the money on the account is used up.
  if (status === 402 || status === 429) return "rate_limited";
  if (status >= 500) return "provider_unavailable";
  // The provider understood the request, but this model cannot do it.
  return "unsupported_task";
}
