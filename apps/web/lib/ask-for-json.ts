export class TimeLimitError extends Error {
  override name = "TimeLimitError";
}

export interface JsonAnswer {
  /** True for an HTTP status from 200 to 299. */
  ok: boolean;
  /** Not checked yet. undefined when the answer was not JSON. */
  body: unknown;
}

/**
 * Asks for JSON and stops after a time limit, which also covers reading the answer.
 * Throws TimeLimitError when the time is up, and the browser's own error when nothing answered.
 */
export async function askForJson(
  path: string,
  options: {
    timeLimitMs: number;
    signal?: AbortSignal | undefined;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
  },
): Promise<JsonAnswer> {
  const request = new AbortController();
  const cancel = () => {
    request.abort(options.signal?.reason);
  };
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => {
    request.abort(new TimeLimitError(`No answer within ${options.timeLimitMs} ms.`));
  }, options.timeLimitMs);

  try {
    const hasBody = options.body !== undefined;
    const response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(hasBody && { "content-type": "application/json" }),
      },
      ...(hasBody && { body: JSON.stringify(options.body) }),
      cache: "no-store",
      signal: request.signal,
    });
    return { ok: response.ok, body: parseJson(await response.text()) };
  } catch (error) {
    // Some browsers replace the reason of an abort with their own error.
    if (request.signal.aborted) throw request.signal.reason;
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
