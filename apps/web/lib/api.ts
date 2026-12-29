import { problemSchema, type ProblemCode } from "@vie/contracts";
import { askForJson, type JsonAnswer, TimeLimitError } from "./ask-for-json";

const TIME_LIMIT_MS = 15_000;
/** For requests in which VIE asks another company first. */
export const LONG_TIME_LIMIT_MS = 30_000;

/** Any schema from @vie/contracts. */
export interface Schema<T> {
  safeParse: (value: unknown) => { success: true; data: T } | { success: false };
}

/** Why a request failed. The message is written for the person who uses the page. */
export class ApiError extends Error {
  override name = "ApiError";

  constructor(
    message: string,
    /** The code that Core gave, or what went wrong before Core could answer. */
    readonly code: ProblemCode | "no_answer" | "unreachable" | "invalid_answer",
    readonly requestId: string | null = null,
    /** What is wrong with each field of a form. */
    readonly errors: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

/** For an address that answers with only a status. */
export const NO_ANSWER: Schema<undefined> = {
  safeParse: () => ({ success: true, data: undefined }),
};

const refusals = new EventTarget();
const REFUSED = "refused";

/** Runs when Core wants a login first, on any page. Returns how to stop listening. */
export function onLoginNeeded(listener: () => void): () => void {
  refusals.addEventListener(REFUSED, listener);
  return () => {
    refusals.removeEventListener(REFUSED, listener);
  };
}

/** Throws ApiError when it fails, or the signal's reason when the signal stopped it. */
export function getJson<T>(
  path: string,
  schema: Schema<T>,
  signal?: AbortSignal,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<T> {
  return request(schema, signal, () => askForJson(path, { timeLimitMs, signal }));
}

/** Sends a POST request, or another method. Leave out the body when the address says everything. */
export function sendJson<T>(
  path: string,
  schema: Schema<T>,
  options: {
    method?: "POST" | "PUT" | "PATCH";
    body?: unknown;
    signal?: AbortSignal | undefined;
    timeLimitMs?: number;
  } = {},
): Promise<T> {
  const { method = "POST", body, signal, timeLimitMs = TIME_LIMIT_MS } = options;
  return request(schema, signal, () => askForJson(path, { timeLimitMs, signal, method, body }));
}

/** Deletes what is at this address. Something that is already gone counts as deleted. */
export async function deleteAt(path: string): Promise<void> {
  try {
    await request(NO_ANSWER, undefined, () =>
      askForJson(path, { timeLimitMs: TIME_LIMIT_MS, method: "DELETE" }),
    );
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "not_found")) throw error;
  }
}

async function request<T>(
  schema: Schema<T>,
  signal: AbortSignal | undefined,
  ask: () => Promise<JsonAnswer>,
): Promise<T> {
  let answer: JsonAnswer;
  try {
    answer = await ask();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw error instanceof TimeLimitError
      ? new ApiError("VIE did not answer in time. Try again.", "no_answer")
      : unreachable();
  }

  if (answer.ok) {
    const result = schema.safeParse(answer.body);
    if (result.success) return result.data;
    throw new ApiError("VIE gave an answer that this page cannot read.", "invalid_answer");
  }
  const problem = problemSchema.safeParse(answer.body);
  // Without a problem report, the error comes from the web app, which could not reach Core.
  if (!problem.success) throw unreachable();
  const { detail, code, request_id, errors } = problem.data;
  if (code === "unauthorized") refusals.dispatchEvent(new Event(REFUSED));
  // Core's text for this sends people to support, for example when PostgreSQL is down.
  const text =
    code === "internal_error"
      ? "Something in VIE does not work. Open Status to see what to do."
      : detail;
  throw new ApiError(text, code, request_id, errors);
}

/** Nothing answered: the web app, Core or the network is down. */
export function unreachable(): ApiError {
  return new ApiError("VIE cannot be reached. Open Status to see what to do.", "unreachable");
}
